import express from 'express';
import multer from 'multer';
import { AI_MODELS, SERVER_CONFIG } from './config.ts';
import { requireAuth, type AuthenticatedRequest } from './auth.ts';
import {
  assertWorkspaceAccess,
  bootstrapUserAndWorkspacesRest,
  commitBatchOpsRest,
  createWorkspaceRest,
  deleteConversationRest,
  deleteDocumentArtifactsRest,
  fetchWorkspaceActivities,
  fetchWorkspaceContradictions,
  fetchWorkspaceConversations,
  fetchWorkspaceDecisions,
  fetchWorkspaceDiscoveries,
  fetchWorkspaceDocuments,
  fetchWorkspaceGraphEdges,
  fetchWorkspaceGraphNodes,
  fetchWorkspaceKnowledgeUnits,
  isValidFirestoreId,
  saveConversationRest,
  setDefaultWorkspaceRest,
  type RestBatchOp,
} from './firestoreRest.ts';
import {
  chunkPages,
  findBestPageNumber,
  parsePdfBuffer,
  parsePlainText,
  type ParsedPage,
} from './parser.ts';
import {
  augmentUnitsWithStoredDecisionsAndPages,
  buildLocalQueryAnalysis,
  canSkipLlmQueryAnalysis,
  deduplicateRankedUnits,
  detectRequestedFacets,
  detectScopeMismatch,
  extractMentionedProjects,
  findUncoveredProjectFacets,
  retrieveBalancedEvidence,
  scoreKnowledgeUnits,
  type SubQueryInput,
} from './retrieval.ts';
import {
  analyzeAndDecomposeQuery,
  answerWithEvidence,
  assessHistoricalConnection,
  classifyGeminiError,
  computeContentHash,
  cosineSimilarity,
  detectDecisionContradictions,
  extractDocumentIntelligence,
  formatGeminiQuotaUserMessage,
  GeminiQuotaError,
  generateEmbedding,
  generateOnboardingSummary,
  getGeminiStatusSnapshot,
  getQuotaHealthSnapshot,
  isGeminiConfigured,
  normalizeExtractedIntelligence,
  redactSensitiveText,
  testGeminiConnection,
  tryGenerateEmbeddings,
  type AnalyzedQuery,
  type HistoricalCandidate,
  type KnowledgeBaseInventory,
} from './intelligence.ts';
import {
  getAdaptionStatus,
  isAdaptionConfigured,
  isAdaptionEnabled,
  reviewDiscoveryWithAdaption,
  testAdaptionConnection,
} from './adaption.ts';
import { fetchUserProfileRest, updateUserProfileRest } from './firestoreRest.ts';
import type { KnowledgeUnit } from '../src/types/echo.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SERVER_CONFIG.maxUploadBytes },
});

const ASK_CACHE_TTL_MS = 90_000;
const MAX_ASK_CACHE_ENTRIES = 80;
const askResponseCache = new Map<string, { expiresAt: number; payload: unknown }>();
const inFlightAskRequests = new Map<string, Promise<unknown>>();

function setAskCacheEntry(key: string, payload: unknown) {
  if (askResponseCache.size >= MAX_ASK_CACHE_ENTRIES) {
    const oldestKey = askResponseCache.keys().next().value;
    if (oldestKey) askResponseCache.delete(oldestKey);
  }
  askResponseCache.set(key, { expiresAt: Date.now() + ASK_CACHE_TTL_MS, payload });
}

function logServerError(scope: string, err: unknown, context?: Record<string, string | number | boolean | undefined>) {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown server error');
  const safeMessage = redactSensitiveText(rawMessage);
  const safeContext = context
    ? Object.fromEntries(
        Object.entries(context)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, typeof v === 'string' ? redactSensitiveText(v) : v]),
      )
    : undefined;
  console.error(`[server:${scope}] ${safeMessage}`, safeContext || '');
}

function handleRouteError(res: express.Response, err: unknown, routeScope = 'route') {
  if (err instanceof GeminiQuotaError) {
    logServerError(`${routeScope}:quota`, err, { quotaKind: err.quotaKind });
    if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }
    res.status(429).json({
      error: err.message,
      code: err.code,
      quotaKind: err.quotaKind,
      retryAfterSeconds: err.retryAfterSeconds,
      attemptedModels: err.attemptedModels,
    });
    return;
  }

  const classified = classifyGeminiError(err);
  if (classified.isQuotaOrRateLimit) {
    const quotaKind = classified.quotaKind === 'daily_quota' ? 'daily_quota' : 'rate_limit';
    logServerError(`${routeScope}:quota`, err, { quotaKind });
    if (classified.retryAfterSeconds && classified.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(classified.retryAfterSeconds));
    }
    res.status(429).json({
      error: formatGeminiQuotaUserMessage({
        quotaKind,
        retryAfterSeconds: classified.retryAfterSeconds,
        attemptedModels: [],
      }),
      code: quotaKind === 'daily_quota' ? 'GEMINI_DAILY_QUOTA_EXCEEDED' : 'GEMINI_RATE_LIMITED',
      quotaKind,
      retryAfterSeconds: classified.retryAfterSeconds,
      attemptedModels: [],
    });
    return;
  }

  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const rawMsg = err instanceof Error ? err.message : 'Unexpected server error.';
  const message = redactSensitiveText(rawMsg);
  logServerError(routeScope, err, { status });
  res.status(status).json({ error: message });
}

function lexicalOverlapScore(query: string, content: string): number {
  const tokens = query
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return 0;
  const lower = content.toLowerCase();
  let matches = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) matches++;
  }
  return matches / tokens.length;
}

async function runEchoRadarComparison(params: {
  workspaceId: string;
  idToken: string;
  sourceDocumentId: string;
  sourceTitle: string;
  sourceProjectName: string;
  sourceProblems: string[];
  sourceText: string;
  sourceVectors: number[][];
}) {
  const [historicalUnits, historicalDocs, existingDiscoveries] = await Promise.all([
    fetchWorkspaceKnowledgeUnits(params.workspaceId, params.idToken),
    fetchWorkspaceDocuments(params.workspaceId, params.idToken),
    fetchWorkspaceDiscoveries(params.workspaceId, params.idToken),
  ]);

  const existingPairKeys = new Set(
    existingDiscoveries.map((d) => `${d.sourceDocumentId}::${d.historicalDocumentId}`),
  );

  // Strictly exclude the newly uploaded document from its own historical matches
  const priorUnits = historicalUnits.filter(
    (u) =>
      u.documentId !== params.sourceDocumentId &&
      Array.isArray(u.embedding) &&
      u.embedding.length > 0,
  );
  const priorDocMap = new Map(
    historicalDocs.filter((d) => d.id !== params.sourceDocumentId).map((d) => [d.id, d]),
  );

  if (priorUnits.length === 0 || params.sourceVectors.length === 0) {
    return [];
  }

  const docBestChunks = new Map<
    string,
    {
      maxScore: number;
      chunks: Array<{ content: string; pageNumber: number; unitType: string; score: number }>;
    }
  >();

  for (const unit of priorUnits) {
    let bestSim = 0;
    for (const vec of params.sourceVectors) {
      if (vec.length === unit.embedding.length && vec.length > 0) {
        const sim = cosineSimilarity(vec, unit.embedding);
        if (sim > bestSim) bestSim = sim;
      }
    }

    if (bestSim < 0.52) continue;

    const entry = docBestChunks.get(unit.documentId) || { maxScore: 0, chunks: [] };
    entry.maxScore = Math.max(entry.maxScore, bestSim);
    entry.chunks.push({
      content: unit.content,
      pageNumber: unit.pageNumber || 1,
      unitType: unit.unitType,
      score: bestSim,
    });
    docBestChunks.set(unit.documentId, entry);
  }

  const topCandidates: HistoricalCandidate[] = [...docBestChunks.entries()]
    .filter(([docId]) => !existingPairKeys.has(`${params.sourceDocumentId}::${docId}`))
    .sort((a, b) => b[1].maxScore - a[1].maxScore)
    .slice(0, 2)
    .map(([docId, info]) => {
      const docMeta = priorDocMap.get(docId);
      const sortedChunks = info.chunks.sort((a, b) => b.score - a.score).slice(0, 5);
      return {
        documentId: docId,
        documentTitle: docMeta?.title || 'Historical Document',
        projectName: docMeta?.projectName || 'Unknown',
        contentDate: docMeta?.contentDate || '',
        similarityScore: info.maxScore,
        matchedChunks: sortedChunks.map((c) => ({
          content: c.content,
          pageNumber: c.pageNumber,
          unitType: c.unitType,
        })),
      };
    });

  const discoveries = [];
  for (const candidate of topCandidates) {
    let assessment = null;
    let adaptionReviewed = false;
    let adaptionStatus: 'reviewed' | 'not_configured' | 'disabled' | 'unavailable' | 'error' =
      'not_configured';
    let adaptionModel: string | undefined;
    let adaptionError: string | undefined;

    if (isAdaptionEnabled() && isAdaptionConfigured()) {
      const outcome = await reviewDiscoveryWithAdaption({
        sourceTitle: params.sourceTitle,
        sourceProjectName: params.sourceProjectName,
        sourceProblems: params.sourceProblems,
        sourceText: params.sourceText,
        candidate,
      });
      adaptionStatus = outcome.status;
      adaptionModel = outcome.modelUsed;
      adaptionError = outcome.error;

      if (outcome.status === 'reviewed') {
        adaptionReviewed = true;
        assessment = outcome.assessment;
      } else {
        // Fallback to Gemini relevance review only when Adaption AI is unavailable or errored,
        // and explicitly mark adaptionReviewed = false so the UI never overclaims.
        assessment = await assessHistoricalConnection({
          sourceTitle: params.sourceTitle,
          sourceProjectName: params.sourceProjectName,
          sourceProblems: params.sourceProblems,
          sourceText: params.sourceText,
          candidate,
        });
      }
    } else {
      adaptionStatus = isAdaptionEnabled() ? 'not_configured' : 'disabled';
      assessment = await assessHistoricalConnection({
        sourceTitle: params.sourceTitle,
        sourceProjectName: params.sourceProjectName,
        sourceProblems: params.sourceProblems,
        sourceText: params.sourceText,
        candidate,
      });
    }

    if (assessment) {
      discoveries.push({
        historicalDocumentId: candidate.documentId,
        historicalDocumentTitle: candidate.documentTitle,
        historicalProjectName: candidate.projectName,
        similarityScore: Number(Math.max(0, Math.min(1, candidate.similarityScore)).toFixed(4)),
        ...assessment,
        aiProviders: {
          geminiRetrieved: true,
          adaptionReviewed,
          adaptionStatus,
          ...(adaptionModel ? { adaptionModel } : {}),
          ...(adaptionError ? { adaptionError } : {}),
        },
      });
    }
  }

  return discoveries;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    const adaption = getAdaptionStatus();
    res.json({
      status: 'ok',
      service: 'echo-nexus',
      geminiConfigured: isGeminiConfigured(),
      adaptionConfigured: adaption.configured,
      adaptionEnabled: adaption.enabled,
      adaptionAvailable: adaption.available,
      models: {
        generation: AI_MODELS.generation,
        reasoning: AI_MODELS.reasoning,
        fallbackChain: AI_MODELS.fallbackChain,
        embedding: AI_MODELS.embedding,
        embeddingDimensions: AI_MODELS.embeddingDimensions,
        maxInlineRetryWaitMs: AI_MODELS.maxInlineRetryWaitMs,
        adaption: adaption.resolvedModel || adaption.configuredModel || null,
      },
      quotaStatus: getQuotaHealthSnapshot(),
      timestamp: new Date().toISOString(),
    });
  });

  // Lightweight session fallback endpoints for environments where Firebase Email/Password or OAuth popups are disabled
  router.post('/auth/login', (req, res) => {
    const body = (req.body || {}) as { email?: string; provider?: string };
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const provider = body.provider === 'google' ? 'google' : 'password';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }
    const inferredName = cleanEmail
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 80);

    res.json({
      ok: true,
      mode: 'local-session',
      user: {
        uid: `local_${Buffer.from(cleanEmail).toString('hex').slice(0, 20)}`,
        email: cleanEmail,
        displayName: inferredName || 'Workspace Member',
        emailVerified: true,
        provider,
      },
    });
  });

  router.post('/auth/signup', (req, res) => {
    const body = (req.body || {}) as { fullName?: string; email?: string };
    const cleanName = String(body.fullName || '').trim().slice(0, 120);
    const cleanEmail = String(body.email || '').trim().toLowerCase();

    if (!cleanName) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }

    res.json({
      ok: true,
      mode: 'local-session',
      user: {
        uid: `local_${Buffer.from(cleanEmail).toString('hex').slice(0, 20)}`,
        email: cleanEmail,
        displayName: cleanName,
        emailVerified: true,
        provider: 'password',
      },
    });
  });

  // AI provider status & live connection tests (authenticated, never exposes raw keys)
  router.get('/ai/status', requireAuth, (_req: AuthenticatedRequest, res) => {
    res.json({
      gemini: getGeminiStatusSnapshot(),
      adaption: getAdaptionStatus(),
      checkedAt: new Date().toISOString(),
    });
  });

  router.post('/ai/test-connection', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as { provider?: 'all' | 'gemini' | 'adaption' };
      const target = body.provider || 'all';
      const [geminiResult, adaptionResult] = await Promise.all([
        target === 'adaption' ? Promise.resolve(null) : testGeminiConnection(),
        target === 'gemini' ? Promise.resolve(null) : testAdaptionConnection(),
      ]);
      res.json({
        gemini: geminiResult,
        adaption: adaptionResult,
        status: {
          gemini: getGeminiStatusSnapshot(),
          adaption: getAdaptionStatus(),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 1. Dashboard summary endpoint
  router.get('/dashboard', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.query.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId query parameter.' });
        return;
      }

      await assertWorkspaceAccess(workspaceId, auth.idToken);

      const [documents, units, decisions, discoveries, edges, activities] = await Promise.all([
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
        fetchWorkspaceKnowledgeUnits(workspaceId, auth.idToken),
        fetchWorkspaceDecisions(workspaceId, auth.idToken),
        fetchWorkspaceDiscoveries(workspaceId, auth.idToken),
        fetchWorkspaceGraphEdges(workspaceId, auth.idToken),
        fetchWorkspaceActivities(workspaceId, auth.idToken),
      ]);

      res.json({
        counts: {
          documents: documents.length,
          knowledgeUnits: units.length,
          decisions: decisions.length,
          connections: edges.length,
          discoveries: discoveries.length,
        },
        recentDocuments: documents.slice(0, 6),
        radarAlerts: discoveries.slice(0, 5),
        recentActivities: activities.slice(0, 8),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 2. Unified document upload / parse / Gemini extraction / embeddings / Echo Radar + Guardian
  router.post(
    '/documents/upload',
    requireAuth,
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.authContext!;

        // File-only parse mode when client uploads PDF/TXT/MD into form fields
        if (req.file && !req.body?.workspaceId) {
          const file = req.file;
          const ext = file.originalname.split('.').pop()?.toLowerCase() || '';
          if (!['pdf', 'txt', 'md', 'markdown'].includes(ext)) {
            res.status(400).json({ error: 'Unsupported file type. Upload PDF, TXT, or MD.' });
            return;
          }
          const parsed =
            ext === 'pdf'
              ? await parsePdfBuffer(file.buffer)
              : parsePlainText(file.buffer.toString('utf-8'));
          res.json({
            ...parsed,
            sourceType: ext === 'pdf' ? 'pdf' : ext === 'md' || ext === 'markdown' ? 'md' : 'txt',
            sourceName: file.originalname.slice(0, 200),
          });
          return;
        }

        const body = (req.body || {}) as {
          workspaceId?: string;
          documentId?: string;
          sourceId?: string;
          contentHash?: string;
          allowDuplicate?: boolean;
          title?: string;
          projectName?: string;
          documentType?: string;
          contentDate?: string;
          extractedText?: string;
          pages?: ParsedPage[];
          skipRadar?: boolean;
        };

        const workspaceId = String(body.workspaceId || '').trim();
        const documentId = String(body.documentId || '').trim();
        const title = String(body.title || '').trim();
        const projectName = String(body.projectName || '').trim();
        const documentType = String(body.documentType || 'other').trim();
        const contentDate = String(body.contentDate || '').trim();
        const sourceId = String(body.sourceId || '').trim();

        let extractedText = String(body.extractedText || '').trim();
        let pages: ParsedPage[] = Array.isArray(body.pages)
          ? body.pages
              .slice(0, 120)
              .map((p) => ({
                pageNumber: Math.max(1, Math.round(Number(p.pageNumber) || 1)),
                text: String(p.text || '').trim(),
              }))
              .filter((p) => p.text.length > 0)
          : [];

        if (req.file) {
          const ext = req.file.originalname.split('.').pop()?.toLowerCase() || '';
          if (!['pdf', 'txt', 'md', 'markdown'].includes(ext)) {
            res.status(400).json({ error: 'Unsupported file type. Upload PDF, TXT, or MD.' });
            return;
          }
          const parsed =
            ext === 'pdf'
              ? await parsePdfBuffer(req.file.buffer)
              : parsePlainText(req.file.buffer.toString('utf-8'));
          extractedText = parsed.extractedText;
          pages = parsed.pages;
        }

        if (!isValidFirestoreId(workspaceId) || !isValidFirestoreId(documentId)) {
          res.status(400).json({ error: 'Invalid workspaceId or documentId.' });
          return;
        }
        if (!title || !projectName || !extractedText) {
          res.status(400).json({ error: 'title, projectName, and extractedText are required.' });
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(contentDate)) {
          res.status(400).json({ error: 'contentDate must be YYYY-MM-DD.' });
          return;
        }

        await assertWorkspaceAccess(workspaceId, auth.idToken);

        const contentHash = body.contentHash || computeContentHash(extractedText);

        // Duplicate detection against existing workspace documents (excluding the document being created/retried)
        if (!body.allowDuplicate) {
          const existingDocs = await fetchWorkspaceDocuments(workspaceId, auth.idToken);
          const duplicate = existingDocs.find(
            (d) =>
              d.id !== documentId &&
              (d.processingStatus === 'completed' || d.processingStatus === 'awaiting_ai') &&
              ((d.contentHash && d.contentHash === contentHash) ||
                (sourceId && d.sourceId && d.sourceId === sourceId && d.title === title)),
          );
          if (duplicate) {
            res.status(409).json({
              error: `Duplicate content detected: "${duplicate.title}" (${duplicate.projectName}, ${duplicate.contentDate}) already exists in Echo Vault.`,
              duplicateDocumentId: duplicate.id,
            });
            return;
          }
        }

        // 1. Deterministic parsing & overlapping chunking (never blocked by AI or Radar)
        if (pages.length === 0) {
          pages = parsePlainText(extractedText).pages;
        }
        const chunks = chunkPages(pages);
        if (chunks.length === 0) {
          res.status(422).json({ error: 'Could not split document into searchable text chunks.' });
          return;
        }

        // 2. Decoupled AI extraction: failure/429 does NOT block document storage or chunk indexing
        let analysis = normalizeExtractedIntelligence(null, {
          title,
          projectName,
          documentType,
          contentDate,
        });
        let aiAnalysisStatus: 'completed' | 'pending' | 'failed' = 'completed';
        let aiAnalysisError: string | null = null;
        const warnings: string[] = [];

        try {
          const extracted = await extractDocumentIntelligence({
            title,
            projectName,
            documentType,
            contentDate,
            extractedText,
          });
          analysis = normalizeExtractedIntelligence(extracted, {
            title,
            projectName,
            documentType,
            contentDate,
          });
        } catch (aiErr) {
          logServerError('upload:extractDocumentIntelligence', aiErr, {
            workspaceId,
            documentId,
            projectName,
          });
          const classified = classifyGeminiError(aiErr);
          if (aiErr instanceof GeminiQuotaError) {
            aiAnalysisStatus = 'pending';
            aiAnalysisError = redactSensitiveText(aiErr.message);
          } else if (classified.isQuotaOrRateLimit) {
            aiAnalysisStatus = 'pending';
            aiAnalysisError = formatGeminiQuotaUserMessage({
              quotaKind: classified.quotaKind === 'daily_quota' ? 'daily_quota' : 'rate_limit',
              retryAfterSeconds: classified.retryAfterSeconds,
              attemptedModels: [],
            });
          } else {
            aiAnalysisStatus = 'failed';
            const cleanDetail = redactSensitiveText(
              aiErr instanceof Error ? aiErr.message : 'Unknown extraction error',
            );
            aiAnalysisError = `AI analysis could not complete (${cleanDetail}). Document text and page chunks are saved and indexed.`;
          }
          warnings.push(aiAnalysisError);
        }

        const safeDecisions = Array.isArray(analysis.decisions) ? analysis.decisions : [];
        const safeProblems = Array.isArray(analysis.problems) ? analysis.problems : [];
        const safeSolutions = Array.isArray(analysis.solutions) ? analysis.solutions : [];

        const rawUnits: Array<{
          unitType: KnowledgeUnit['unitType'];
          content: string;
          pageNumber: number;
        }> = [
          ...chunks.map((c) => ({
            unitType: 'chunk' as const,
            content: c.content,
            pageNumber: c.pageNumber,
          })),
          ...safeDecisions.map((d) => ({
            unitType: 'decision' as const,
            content: [
              `[${projectName} Decision ${d.decisionDate}] ${d.title}`,
              d.reasoning ? `Reasoning: ${d.reasoning}` : '',
              d.excerpt ? `Excerpt: ${d.excerpt}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            pageNumber: findBestPageNumber(d.excerpt || d.title, pages, `${d.title} ${d.reasoning}`),
          })),
          ...safeProblems.map((p) => ({
            unitType: 'problem' as const,
            content: `[${projectName} Problem] ${p}`,
            pageNumber: findBestPageNumber(p, pages),
          })),
          ...safeSolutions.map((s) => ({
            unitType: 'solution' as const,
            content: `[${projectName} Solution] ${s}`,
            pageNumber: findBestPageNumber(s, pages),
          })),
        ]
          .filter((u) => u.content.trim().length > 0)
          .slice(0, 240);

        const embeddingState: {
          failure: {
            message: string;
            isQuotaOrRateLimit: boolean;
            missingApiKey: boolean;
          } | null;
        } = { failure: null };
        const vectors = await tryGenerateEmbeddings(
          rawUnits.map((u) => u.content),
          {
            onFailure: (details) => {
              if (!embeddingState.failure) {
                embeddingState.failure = details;
              }
            },
          },
        );
        if (
          embeddingState.failure &&
          !embeddingState.failure.isQuotaOrRateLimit &&
          aiAnalysisStatus === 'completed'
        ) {
          logServerError('upload:embeddings', new Error(embeddingState.failure.message), {
            workspaceId,
            documentId,
          });
          warnings.push(
            `Semantic embedding generation was skipped (${redactSensitiveText(embeddingState.failure.message)}). Document was indexed for keyword and phrase search.`,
          );
        }

        const knowledgeUnits = rawUnits.map((u, idx) => ({
          unitType: u.unitType,
          content: u.content.slice(0, 7800),
          pageNumber: Math.max(1, Math.round(u.pageNumber || 1)),
          embedding: Array.isArray(vectors[idx]) ? vectors[idx] : [],
        }));
        const hasSemanticVectors = knowledgeUnits.some((u) => u.embedding.length > 0);
        const indexingStatus: 'indexed_semantic' | 'indexed_local' = hasSemanticVectors
          ? 'indexed_semantic'
          : 'indexed_local';

        // 3. Decoupled Echo Radar & Echo Guardian analysis
        let discoveries: Awaited<ReturnType<typeof runEchoRadarComparison>> = [];
        let radarStatus:
          | 'completed'
          | 'skipped_quota'
          | 'skipped_no_problems'
          | 'awaiting_ai'
          | 'skipped'
          | 'failed' = 'skipped';

        if (body.skipRadar) {
          radarStatus = 'skipped';
        } else if (aiAnalysisStatus !== 'completed') {
          radarStatus = 'awaiting_ai';
        } else if (safeProblems.length === 0) {
          radarStatus = 'skipped_no_problems';
        } else {
          const problemVectors = knowledgeUnits
            .filter((u) => u.unitType === 'problem' && u.embedding.length > 0)
            .map((u) => u.embedding);
          const fallbackChunkVectors = knowledgeUnits
            .filter((u) => u.embedding.length > 0)
            .slice(0, 2)
            .map((u) => u.embedding);
          const queryVectors = problemVectors.length > 0 ? problemVectors : fallbackChunkVectors;

          if (queryVectors.length === 0) {
            radarStatus = 'skipped_quota';
            warnings.push(
              'Echo Radar cross-project comparison was skipped because semantic embeddings are currently unavailable. Document indexing succeeded.',
            );
          } else {
            try {
              discoveries = (
                await runEchoRadarComparison({
                  workspaceId,
                  idToken: auth.idToken,
                  sourceDocumentId: documentId,
                  sourceTitle: title,
                  sourceProjectName: projectName,
                  sourceProblems: safeProblems,
                  sourceText: extractedText,
                  sourceVectors: queryVectors,
                })
              ).map((d) => ({
                ...d,
                currentProblem: d.currentProblem || safeProblems[0] || title,
                historicalProblem: d.historicalProblem || `Historical precedent in ${d.historicalProjectName}`,
                documentedSolution: d.documentedSolution || d.supportingExcerpt || 'See linked historical document.',
                relevanceExplanation: d.relevanceExplanation || 'Semantic and historical incident overlap detected.',
                recommendedInvestigation: d.recommendedInvestigation || `Review "${d.historicalDocumentTitle}".`,
                supportingExcerpt: d.supportingExcerpt || d.documentedSolution || d.historicalProblem || title,
                historicalPageNumber: Math.max(1, Math.round(d.historicalPageNumber || 1)),
              }));
              radarStatus = 'completed';
            } catch (radarErr) {
              logServerError('upload:echoRadar', radarErr, { workspaceId, documentId });
              if (classifyGeminiError(radarErr).isQuotaOrRateLimit) {
                radarStatus = 'skipped_quota';
                warnings.push(
                  'Echo Radar scan was deferred due to Gemini API quota limits. Document storage and indexing succeeded.',
                );
              } else {
                radarStatus = 'failed';
                const cleanMsg = redactSensitiveText(
                  radarErr instanceof Error ? radarErr.message : 'Unknown error',
                );
                warnings.push(
                  `Echo Radar scan failed (${cleanMsg}). Document storage and indexing succeeded.`,
                );
              }
            }
          }
        }

        // Echo Guardian: check newly extracted decisions against prior workspace decisions (even for ADRs/Policies with 0 problems)
        let contradictions: Awaited<ReturnType<typeof detectDecisionContradictions>> = [];
        if (
        safeDecisions.length > 0 &&
        aiAnalysisStatus === 'completed'
        ) {
          try {
            const existingDecisions = (
              await fetchWorkspaceDecisions(workspaceId, auth.idToken)
            ).filter((d) => d.documentId !== documentId);

            if (existingDecisions.length > 0) {
              contradictions = await detectDecisionContradictions({
                newProjectName: projectName,
                newDecisions: safeDecisions,
                existingDecisions,
              });
            }
          } catch (guardianErr) {
            logServerError('upload:echoGuardian', guardianErr, { workspaceId, documentId });
            if (classifyGeminiError(guardianErr).isQuotaOrRateLimit) {
              if (radarStatus === 'skipped_no_problems') radarStatus = 'skipped_quota';
              warnings.push(
                'Echo Guardian decision-consistency check was deferred due to Gemini API quota limits.',
              );
            } else {
              const cleanMsg = redactSensitiveText(
                guardianErr instanceof Error ? guardianErr.message : 'Unknown error',
              );
              warnings.push(
                `Echo Guardian check failed (${cleanMsg}). Document storage and indexing succeeded.`,
              );
            }
          }
        }

        const pageCount = Math.max(1, pages.length, ...pages.map((p) => p.pageNumber));
        const responsePayload = {
          analysis,
          knowledgeUnits,
          discoveries,
          contradictions,
          contentHash,
          pageCount,
          indexingStatus,
          aiAnalysisStatus,
          radarStatus,
          ...(aiAnalysisError ? { aiAnalysisError } : {}),
          warnings,
          radarSkippedDueToQuota: radarStatus === 'skipped_quota',
        };

        res.json(responsePayload);
      } catch (err) {
        handleRouteError(res, err, 'documents/upload');
      }
    },
  );

  // 3. Echo Ask RAG endpoint
  router.post('/ask', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = req.body as {
        workspaceId?: string;
        question?: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        projectFilter?: string;
      };

      const workspaceId = String(body.workspaceId || '').trim();
      const question = String(body.question || '').trim();
      const projectFilter = String(body.projectFilter || 'ALL').trim() || 'ALL';
      const history = Array.isArray(body.history) ? body.history.slice(-6) : [];

      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId.' });
        return;
      }
      if (!question || question.length > 2000) {
        res.status(400).json({ error: 'Question must be between 1 and 2000 characters.' });
        return;
      }

      await assertWorkspaceAccess(workspaceId, auth.idToken);

      const [storedUnits, storedDocuments, storedDecisions] = await Promise.all([
        fetchWorkspaceKnowledgeUnits(workspaceId, auth.idToken),
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
        fetchWorkspaceDecisions(workspaceId, auth.idToken),
      ]);

      const allUnits = augmentUnitsWithStoredDecisionsAndPages({
        units: storedUnits,
        documents: storedDocuments,
        decisions: storedDecisions,
      });

      const availableProjects = Array.from(
        new Set([
          ...storedDocuments.map((d) => d.projectName).filter(Boolean),
          ...allUnits.map((u) => u.projectName).filter(Boolean),
        ]),
      ).sort();

      if (allUnits.length === 0) {
        res.json({
          answer:
            "I couldn't find enough information in your organization's documents to answer this question. Try uploading documents first.",
          hasSufficientEvidence: false,
          evidenceStatus: 'insufficient',
          sourceIds: [],
          evidenceReferences: [],
          citations: [],
        });
        return;
      }

      // Fingerprint current KB snapshot so uploads/edits/deletes immediately invalidate stale cache
      const kbSnapshotSig = computeContentHash(
        [
          ...storedDocuments
            .map((d) => `${d.id}:${d.contentHash || ''}:${d.processingStatus || ''}:${d.updatedAt || ''}`)
            .sort(),
          `u:${storedUnits.length}`,
          `d:${storedDecisions.length}`,
        ].join('|'),
      );
      const historySig = computeContentHash(
        history.map((m) => `${m.role}:${m.content}`).join('\n'),
      );
      const askCacheKey = `${workspaceId}::${projectFilter}::${question.toLowerCase()}::${historySig}::${kbSnapshotSig}`;

      const cachedEntry = askResponseCache.get(askCacheKey);
      if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
        res.json(cachedEntry.payload);
        return;
      }

      const existingInFlight = inFlightAskRequests.get(askCacheKey);
      if (existingInFlight) {
        const sharedPayload = await existingInFlight;
        res.json(sharedPayload);
        return;
      }

      const executeAskPipeline = async () => {
        let analyzed: AnalyzedQuery;
        if (canSkipLlmQueryAnalysis(question, history)) {
          analyzed = buildLocalQueryAnalysis({
            question,
            history,
            availableProjects,
          });
        } else {
          try {
            analyzed = await analyzeAndDecomposeQuery({
              question,
              history,
              availableProjects,
            });
          } catch (analysisErr) {
            if (classifyGeminiError(analysisErr).isQuotaOrRateLimit) {
              analyzed = buildLocalQueryAnalysis({
                question,
                history,
                availableProjects,
              });
            } else {
              throw analysisErr;
            }
          }
        }

        const historyText = history.map((m) => m.content).join('\n');
        const deterministicProjects = extractMentionedProjects(
          `${question}\n${analyzed.standaloneQuery}`,
          availableProjects,
          historyText,
        );

        // Canonicalize LLM-detected projects against workspace projects & detect non-existent project mentions
        const availableLowerMap = new Map(availableProjects.map((p) => [p.toLowerCase(), p]));
        const mentionedPoolProjects = new Set<string>(deterministicProjects);
        const emptyKnowledgeBaseProjects: string[] = [];

        for (const p of analyzed.mentionedProjects) {
          const canonical = availableLowerMap.get(p.toLowerCase());
          if (canonical) {
            mentionedPoolProjects.add(canonical);
          } else if (p.length >= 2) {
            emptyKnowledgeBaseProjects.push(p);
          }
        }
        const activeMentionedProjects = Array.from(mentionedPoolProjects);

        const requestedFacets = Array.from(
          new Set([
            ...detectRequestedFacets(`${question} ${analyzed.standaloneQuery}`),
            ...analyzed.requestedFacets,
          ]),
        );

        const subQueriesRaw = analyzed.subQueries
          .map((sq) => ({
            ...sq,
            targetProject: sq.targetProject
              ? availableLowerMap.get(sq.targetProject.toLowerCase()) || sq.targetProject
              : undefined,
          }))
          .slice(0, 5);

        // Keep embedding API usage minimal: 1 query for single-project, up to 3 total for comparisons;
        // gracefully degrade to empty vectors if embedding quota is exhausted.
        const maxEmbedQueries = activeMentionedProjects.length >= 2 ? 3 : 1;
        const textsToEmbed = [
          analyzed.standaloneQuery,
          ...subQueriesRaw.map((sq) => sq.query),
        ];
        const uniqueEmbedTexts = Array.from(new Set(textsToEmbed)).slice(0, maxEmbedQueries);
        const embeddedVectors = await tryGenerateEmbeddings(uniqueEmbedTexts);
        const vectorByText = new Map<string, number[]>(
          uniqueEmbedTexts.map((t, i) => [t, embeddedVectors[i] || []]),
        );

        const mainQueryVector = vectorByText.get(analyzed.standaloneQuery) || [];
        const subQueriesWithVectors: SubQueryInput[] = subQueriesRaw.map((sq) => ({
          query: sq.query,
          queryVector: vectorByText.get(sq.query) || mainQueryVector,
          targetProject: sq.targetProject,
          facets: sq.facets,
        }));

        const queryVariants = Array.from(
          new Set([question, analyzed.standaloneQuery, analyzed.expandedTermsQuery]),
        );

        const allRanked = scoreKnowledgeUnits({
          queryVariants,
          queryVector: mainQueryVector,
          units: allUnits,
          requestedFacets,
        });

        const isAllScope = !projectFilter || projectFilter === 'ALL';
        const scopedUnits = isAllScope
          ? allUnits
          : allUnits.filter((u) => u.projectName.toLowerCase() === projectFilter.toLowerCase());
        const scopedRanked = isAllScope
          ? allRanked
          : allRanked.filter((u) => u.projectName.toLowerCase() === projectFilter.toLowerCase());

        // Check for scope mismatch before answering or reporting insufficient evidence
        const scopeMismatch = detectScopeMismatch({
          question: analyzed.standaloneQuery || question,
          projectFilter,
          availableProjects,
          scopedRanked,
          allRanked,
        });

        if (scopeMismatch) {
          const offerTarget =
            scopeMismatch.suggestedScopes[0] === 'ALL'
              ? '**All Projects**'
              : scopeMismatch.detectedProject
                ? `**${scopeMismatch.detectedProject}** or **All Projects**`
                : '**All Projects**';
          return {
            answer: `${scopeMismatch.reason} Would you like me to search ${offerTarget} instead?`,
            hasSufficientEvidence: false,
            evidenceStatus: 'insufficient' as const,
            scopeMismatch,
            sourceIds: [],
            evidenceReferences: [],
            citations: [],
          };
        }

        // Pass 1: Independent per-project & facet-balanced retrieval with dynamic limits
        let candidateEvidence = retrieveBalancedEvidence({
          units: scopedUnits,
          globalRanked: scopedRanked,
          mentionedProjects: isAllScope
            ? activeMentionedProjects
            : activeMentionedProjects.filter((p) => p.toLowerCase() === projectFilter.toLowerCase()),
          requestedFacets,
          subQueries: subQueriesWithVectors,
          fallbackQueryVector: mainQueryVector,
          projectFilter,
        });

        // Pre-generation structural coverage check: pull any missing project/facet units immediately
        const effectiveMentionedForScope = isAllScope
          ? activeMentionedProjects
          : activeMentionedProjects.filter((p) => p.toLowerCase() === projectFilter.toLowerCase());
        const structuralGaps = findUncoveredProjectFacets({
          selectedUnits: candidateEvidence,
          allScopedUnits: scopedUnits,
          mentionedProjects: effectiveMentionedForScope,
          requestedFacets,
        });

        if (structuralGaps.length > 0 && candidateEvidence.length < 28) {
          const gapSubQueries: SubQueryInput[] = structuralGaps.map((g) => ({
            query: `${g.projectName} ${g.missingFacets.map((f) => f.replace('_', ' ')).join(' ')} solution decision rationale outcome`,
            targetProject: g.projectName,
            facets: g.missingFacets,
            queryVector: mainQueryVector,
          }));
          const extraStructural = retrieveBalancedEvidence({
            units: scopedUnits,
            globalRanked: scopedRanked,
            mentionedProjects: structuralGaps.map((g) => g.projectName),
            requestedFacets: Array.from(
              new Set(structuralGaps.flatMap((g) => g.missingFacets)),
            ),
            subQueries: gapSubQueries,
            fallbackQueryVector: mainQueryVector,
            projectFilter,
            excludeUnitIds: new Set(candidateEvidence.map((u) => u.id)),
            maxUnitsOverride: Math.max(4, 28 - candidateEvidence.length),
          });
          if (extraStructural.length > 0) {
            candidateEvidence = [...candidateEvidence, ...extraStructural].slice(0, 28);
          }
        }

        // Build workspace knowledge base inventory metadata so missing-excerpt vs missing-KB is transparent
        const completedDocs = storedDocuments.filter(
          (d) =>
            (!d.processingStatus ||
              d.processingStatus === 'completed' ||
              d.processingStatus === 'awaiting_ai') &&
            (isAllScope || d.projectName.toLowerCase() === projectFilter.toLowerCase()),
        );
        const docsByProject = new Map<string, string[]>();
        for (const docItem of completedDocs) {
          const list = docsByProject.get(docItem.projectName) || [];
          list.push(docItem.title);
          docsByProject.set(docItem.projectName, list);
        }

        const kbInventory: KnowledgeBaseInventory = {
          totalDocuments: completedDocs.length,
          totalKnowledgeUnits: scopedUnits.length,
          projectsSummary: Array.from(docsByProject.entries()).map(([projectName, titles]) => ({
            projectName,
            documentCount: titles.length,
            documentTitles: titles,
          })),
          performedAdditionalRetrieval: candidateEvidence.length >= scopedUnits.length,
          emptyKnowledgeBaseProjects: Array.from(new Set(emptyKnowledgeBaseProjects)),
        };

        let result = await answerWithEvidence({
          question,
          history,
          evidenceUnits: candidateEvidence,
          knowledgeBaseInventory: kbInventory,
        });

        // Pass 2: Perform additional targeted retrieval BEFORE declaring information missing
        if (
          (result.evidenceStatus === 'partial' || result.evidenceStatus === 'insufficient') &&
          scopedUnits.length > candidateEvidence.length
        ) {
          const alreadyIds = new Set(candidateEvidence.map((u) => u.id));
          const remainingUnits = scopedUnits.filter((u) => !alreadyIds.has(u.id));
          const gapQueryText = [
            result.missingInformation || '',
            ...effectiveMentionedForScope,
            ...analyzed.mentionedTopics,
            ...requestedFacets.map((f) => f.replace('_', ' ')),
          ]
            .filter(Boolean)
            .join(' ')
            .trim()
            .slice(0, 400);

          const gapVecs =
            gapQueryText.length >= 4 ? await tryGenerateEmbeddings([gapQueryText]) : [];
          const gapVector = gapVecs[0]?.length ? gapVecs[0] : mainQueryVector;

          const gapRanked = scoreKnowledgeUnits({
            queryVariants: [gapQueryText || analyzed.standaloneQuery, analyzed.expandedTermsQuery],
            queryVector: gapVector,
            units: remainingUnits,
            requestedFacets,
          });

          const pass2SubQueries: SubQueryInput[] = effectiveMentionedForScope.map((proj) => ({
            query: `${proj} ${result.missingInformation || ''} ${requestedFacets.map((f) => f.replace('_', ' ')).join(' ')}`,
            queryVector: gapVector,
            targetProject: proj,
            facets: requestedFacets,
          }));

          let recoveryUnits = retrieveBalancedEvidence({
            units: remainingUnits,
            globalRanked: gapRanked,
            mentionedProjects: effectiveMentionedForScope,
            requestedFacets,
            subQueries: pass2SubQueries,
            fallbackQueryVector: gapVector,
            projectFilter,
            maxUnitsOverride: Math.min(10, Math.max(4, 28 - candidateEvidence.length)),
          });

          // If permissive balanced pass found nothing, still include top permissive matches from remaining pool
          if (recoveryUnits.length === 0) {
            recoveryUnits = deduplicateRankedUnits(gapRanked, { permissiveThreshold: true }).slice(
              0,
              Math.max(4, 28 - candidateEvidence.length),
            );
          }

          if (recoveryUnits.length > 0) {
            const expandedEvidence = [...candidateEvidence, ...recoveryUnits].slice(0, 28);
            try {
              const secondPassResult = await answerWithEvidence({
                question,
                history,
                evidenceUnits: expandedEvidence,
                knowledgeBaseInventory: {
                  ...kbInventory,
                  performedAdditionalRetrieval: true,
                },
              });

              const statusRank = { insufficient: 0, partial: 1, sufficient: 2 } as const;
              if (
                statusRank[secondPassResult.evidenceStatus] > statusRank[result.evidenceStatus] ||
                (statusRank[secondPassResult.evidenceStatus] === statusRank[result.evidenceStatus] &&
                  secondPassResult.citations.length >= result.citations.length)
              ) {
                result = secondPassResult;
              }
            } catch (pass2Err) {
              // If Pass 2 hits quota limits, preserve the valid Pass 1 grounded answer rather than failing
              if (!classifyGeminiError(pass2Err).isQuotaOrRateLimit) {
                throw pass2Err;
              }
            }
          }
        }

        return result;
      };

      const pipelinePromise = executeAskPipeline();
      inFlightAskRequests.set(askCacheKey, pipelinePromise);
      try {
        const finalResult = await pipelinePromise;
        setAskCacheEntry(askCacheKey, finalResult);
        res.json(finalResult);
      } finally {
        inFlightAskRequests.delete(askCacheKey);
      }
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 4. Echo Radar endpoints (GET list & POST scan)
  router.get('/radar', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.query.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId query parameter.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const discoveries = await fetchWorkspaceDiscoveries(workspaceId, auth.idToken);
      res.json({ discoveries });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/radar', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const { workspaceId, documentId } = req.body as {
        workspaceId?: string;
        documentId?: string;
      };

      if (!isValidFirestoreId(workspaceId) || !isValidFirestoreId(documentId)) {
        res.status(400).json({ error: 'Invalid workspaceId or documentId.' });
        return;
      }

      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [docs, units] = await Promise.all([
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
        fetchWorkspaceKnowledgeUnits(workspaceId, auth.idToken),
      ]);

      const sourceDoc = docs.find((d) => d.id === documentId);
      if (!sourceDoc) {
        res.status(404).json({ error: 'Source document not found in workspace.' });
        return;
      }

      const sourceUnits = units.filter((u) => u.documentId === documentId);
      const problemVectors = sourceUnits
        .filter((u) => u.unitType === 'problem' && u.embedding?.length)
        .map((u) => u.embedding);
      const storedChunkVectors = sourceUnits
        .filter((u) => Array.isArray(u.embedding) && u.embedding.length > 0)
        .slice(0, 2)
        .map((u) => u.embedding);
      const queryVectors =
        problemVectors.length > 0
          ? problemVectors
          : storedChunkVectors.length > 0
            ? storedChunkVectors
            : [await generateEmbedding(`${sourceDoc.title} ${sourceDoc.extractedText.slice(0, 1200)}`)];

      const discoveries = await runEchoRadarComparison({
        workspaceId,
        idToken: auth.idToken,
        sourceDocumentId: documentId,
        sourceTitle: sourceDoc.title,
        sourceProjectName: sourceDoc.projectName,
        sourceProblems: sourceDoc.problems || [],
        sourceText: sourceDoc.extractedText || '',
        sourceVectors: queryVectors,
      });

      res.json({ discoveries });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 5. Echo Timeline decisions & Echo Guardian contradictions endpoint
  router.get('/decisions', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.query.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId query parameter.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [decisions, contradictions] = await Promise.all([
        fetchWorkspaceDecisions(workspaceId, auth.idToken),
        fetchWorkspaceContradictions(workspaceId, auth.idToken),
      ]);
      res.json({ decisions, contradictions });
    } catch (err) {
      handleRouteError(res, err);
    }
  });
  // Echo Guardian - Rescan existing decisions and persist new conflicts
  router.post('/guardian/rescan', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.body?.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [decisions, existingConflicts, documents] = await Promise.all([
        fetchWorkspaceDecisions(workspaceId, auth.idToken),
        fetchWorkspaceContradictions(workspaceId, auth.idToken),
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
      ]);
      const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
      const existingPairs = new Set(existingConflicts.map(c => pairKey(c.decisionAId, c.decisionBId)));
      const detected = new Map<string, {
        decisionA: (typeof decisions)[number];
        decisionB: (typeof decisions)[number];
        explanation: string;
      }>();
      const projects = [...new Set(decisions.map(d => d.projectName.trim().toLowerCase()))];
      for (const project of projects) {
        const records = decisions.filter(d => d.projectName.trim().toLowerCase() === project)
          .sort((a, b) => a.decisionDate.localeCompare(b.decisionDate) || a.id.localeCompare(b.id));
        const documentIds = [...new Set(records.map(d => d.documentId))];
        for (let j = 1; j < documentIds.length; j++) {
          const current = records.filter(d => d.documentId === documentIds[j]);
          const earlierIds = new Set(documentIds.slice(0, j));
          const existing = records.filter(d => earlierIds.has(d.documentId));
          for (let i = 0; i < existing.length; i += 25) {
            const batch = existing.slice(i, i + 25);
            const results = await detectDecisionContradictions({
              newProjectName: current[0].projectName,
              newDecisions: current.map(d => ({ ...d, reasoning: `${d.reasoning.slice(0, 250)} | Source: ${d.documentTitle.slice(0, 120)} | Evidence: ${(d.excerpt || '').slice(0, 200)}` })),
              existingDecisions: batch,
            });
            for (const result of results) {
              const a = current[result.newDecisionIndex];
              const b = batch.find(d => d.id === result.existingDecisionId);
              if (!a || !b || a.id === b.id || !result.explanation?.trim()) continue;
              const key = pairKey(a.id, b.id);
              detected.set(key, { decisionA: a, decisionB: b, explanation: result.explanation });
            }
          }
        }
      }
      const ops: RestBatchOp[] = [];
      for (const [key, item] of detected) {
        if (existingPairs.has(key)) continue;
        const a = item.decisionA;
        const b = item.decisionB;
        ops.push({
          type: 'set',
          collectionPath: 'contradictions',
          docId: `guardian_${computeContentHash(key)}`,
          data: {
            workspaceId, ownerId: auth.uid,
            decisionAId: a.id, decisionATitle: a.title,
            decisionADate: a.decisionDate, decisionAProject: a.projectName,
            decisionADocumentId: a.documentId, decisionADocumentTitle: a.documentTitle,
            decisionBId: b.id, decisionBTitle: b.title,
            decisionBDate: b.decisionDate, decisionBProject: b.projectName,
            decisionBDocumentId: b.documentId, decisionBDocumentTitle: b.documentTitle,
            explanation: item.explanation, status: 'open',
          },
          serverTimestampFields: ['createdAt'],
          existsPrecondition: false,
        });
      }
      if (ops.length) await commitBatchOpsRest({ workspaceId, idToken: auth.idToken, ops });
      const covered = new Set(decisions.map(d => d.documentId));
      res.json({
        success: true,
        scannedDecisions: decisions.length,
        detectedConflicts: detected.size,
        savedConflicts: ops.length,
        conflicts: [...detected.values()],
        documentsWithoutDecisions: documents.filter(d => !covered.has(d.id)).map(d => ({ id: d.id, title: d.title })),
      });
    } catch (err) {
      handleRouteError(res, err, 'guardian/rescan');
    }
  });

  // 6. Echo Nexus graph connections endpoint
  router.get('/connections', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.query.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId query parameter.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [nodes, edges] = await Promise.all([
        fetchWorkspaceGraphNodes(workspaceId, auth.idToken),
        fetchWorkspaceGraphEdges(workspaceId, auth.idToken),
      ]);
      res.json({ nodes, edges });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 7. Authenticated Firestore REST fallbacks (used automatically if browser Firestore WebChannel is offline)
  router.post('/workspace/bootstrap', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as { displayName?: string };
      const result = await bootstrapUserAndWorkspacesRest({
        uid: auth.uid,
        email: auth.email,
        displayName: String(body.displayName || auth.email || 'Workspace Member'),
        idToken: auth.idToken,
      });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/workspace/default', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as { workspaceId?: string };
      const workspaceId = String(body.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      await setDefaultWorkspaceRest({
        uid: auth.uid,
        workspaceId,
        idToken: auth.idToken,
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/workspaces', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as {
        workspaceId?: string;
        name?: string;
        isDemo?: boolean;
        displayName?: string;
      };
      const workspaceId = String(body.workspaceId || '').trim();
      const name = String(body.name || '').trim();
      if (!isValidFirestoreId(workspaceId) || !name) {
        res.status(400).json({ error: 'Valid workspaceId and name are required.' });
        return;
      }
      const created = await createWorkspaceRest({
        uid: auth.uid,
        displayName: String(body.displayName || auth.email || 'Owner'),
        workspaceId,
        name,
        isDemo: Boolean(body.isDemo),
        idToken: auth.idToken,
      });
      res.json({ workspace: created });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/workspace/collections', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const workspaceId = String(req.query.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId query parameter.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [documents, conversations] = await Promise.all([
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
        fetchWorkspaceConversations(workspaceId, auth.idToken),
      ]);
      res.json({ documents, conversations });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/conversations/save', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as {
        workspaceId?: string;
        conversationId?: string;
        isUpdate?: boolean;
        title?: string;
        projectFilter?: string;
        messages?: unknown[];
      };
      const workspaceId = String(body.workspaceId || '').trim();
      const conversationId = String(body.conversationId || '').trim();
      if (!isValidFirestoreId(workspaceId) || !isValidFirestoreId(conversationId)) {
        res.status(400).json({ error: 'Invalid workspaceId or conversationId.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      await saveConversationRest({
        uid: auth.uid,
        workspaceId,
        conversationId,
        isUpdate: Boolean(body.isUpdate),
        title: String(body.title || 'Organizational Query').slice(0, 190),
        projectFilter: String(body.projectFilter || 'ALL').slice(0, 100),
        messages: Array.isArray(body.messages) ? body.messages.slice(-40) : [],
        idToken: auth.idToken,
      });
      res.json({ conversationId });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete(
    '/conversations/:conversationId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.authContext!;
        const workspaceId = String(req.query.workspaceId || '').trim();
        const conversationId = String(req.params.conversationId || '').trim();
        if (!isValidFirestoreId(workspaceId) || !isValidFirestoreId(conversationId)) {
          res.status(400).json({ error: 'Invalid workspaceId or conversationId.' });
          return;
        }
        await assertWorkspaceAccess(workspaceId, auth.idToken);
        await deleteConversationRest({
          workspaceId,
          conversationId,
          idToken: auth.idToken,
        });
        res.json({ ok: true });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  router.post('/workspace/batch-commit', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as {
        workspaceId?: string;
        ops?: RestBatchOp[];
      };
      const workspaceId = String(body.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId) || !Array.isArray(body.ops)) {
        res.status(400).json({ error: 'Invalid workspaceId or ops array.' });
        return;
      }
      await assertWorkspaceAccess(workspaceId, auth.idToken);
      await commitBatchOpsRest({
        workspaceId,
        ops: body.ops.slice(0, 600),
        idToken: auth.idToken,
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete(
    '/documents/:documentId/artifacts',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.authContext!;
        const workspaceId = String(req.query.workspaceId || '').trim();
        const documentId = String(req.params.documentId || '').trim();
        const deleteDocItself = String(req.query.deleteDocument || 'false') === 'true';
        if (!isValidFirestoreId(workspaceId) || !isValidFirestoreId(documentId)) {
          res.status(400).json({ error: 'Invalid workspaceId or documentId.' });
          return;
        }
        await assertWorkspaceAccess(workspaceId, auth.idToken);
        await deleteDocumentArtifactsRest({
          workspaceId,
          documentId,
          deleteDocumentItself: deleteDocItself,
          idToken: auth.idToken,
        });
        res.json({ ok: true });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // Employee Onboarding Summary endpoint (strictly grounded in existing workspace documents)
  router.post('/onboarding/summary', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as { workspaceId?: string };
      const workspaceId = String(body.workspaceId || '').trim();
      if (!isValidFirestoreId(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspaceId.' });
        return;
      }
      const workspace = await assertWorkspaceAccess(workspaceId, auth.idToken);
      const [documents, decisions] = await Promise.all([
        fetchWorkspaceDocuments(workspaceId, auth.idToken),
        fetchWorkspaceDecisions(workspaceId, auth.idToken),
      ]);
      const summary = await generateOnboardingSummary({
        workspaceName: workspace.name || 'Your Organization',
        documents: documents.map((d) => ({
          id: d.id,
          title: d.title,
          projectName: d.projectName,
          documentType: d.documentType,
          contentDate: d.contentDate,
          summary: d.summary || '',
          extractedText: d.extractedText || '',
          solutions: Array.isArray(d.solutions) ? d.solutions : [],
        })),
        decisions,
      });
      res.json(summary);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // User profile & preferences REST fallback endpoints
  router.get('/user/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const profile = await fetchUserProfileRest({
        uid: auth.uid,
        idToken: auth.idToken,
      });
      res.json({ profile });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/user/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.authContext!;
      const body = (req.body || {}) as Record<string, unknown>;
      await updateUserProfileRest({
        uid: auth.uid,
        updates: body,
        idToken: auth.idToken,
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
