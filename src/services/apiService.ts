import type { User } from 'firebase/auth';
import type {
  ActivityEvent,
  AiAnalysisStatus,
  AiProviderAttribution,
  Citation,
  ConversationRecord,
  DecisionContradiction,
  DecisionRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  IndexingStatus,
  NotificationPreferences,
  OnboardingGuide,
  RadarDiscovery,
  RadarScanStatus,
  SourceType,
  ThemeMode,
  UserPreferences,
  VaultDocument,
  Workspace,
} from '../types/echo.ts';
import {
  isLocalSessionUser,
  localAskMemory,
  localBuildOnboardingGuide,
  localFetchHealthAsAiStatus,
} from '../lib/localFallback.ts';

export interface FallbackAuthApiResponse {
  ok: boolean;
  mode: 'local-session';
  user: {
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
    provider: 'password' | 'google';
  };
}

export async function loginAuthFallbackApi(payload: {
  email?: string;
  provider?: 'password' | 'google';
}): Promise<FallbackAuthApiResponse> {
  const resp = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<FallbackAuthApiResponse>(resp, 'Unable to sign in');
}

export async function signupAuthFallbackApi(payload: {
  fullName: string;
  email: string;
}): Promise<FallbackAuthApiResponse> {
  const resp = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<FallbackAuthApiResponse>(resp, 'Unable to create workspace account');
}

async function getAuthHeaders(user: User, isJson = true): Promise<Record<string, string>> {
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function sanitizeClientErrorMessage(rawMessage: string, retryAfterSeconds?: number | null): string {
  const trimmed = (rawMessage || '').trim();
  const isQuotaText =
    /RESOURCE_EXHAUSTED|exceeded your current quota|quota exceeded|rate limit|GEMINI_DAILY_QUOTA_EXCEEDED|GEMINI_RATE_LIMITED/i.test(
      trimmed,
    );

  if (!isQuotaText && !trimmed.startsWith('{')) {
    return trimmed;
  }

  let parsedText = trimmed;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed.error === 'string') parsedText = parsed.error;
      else if (parsed.error && typeof parsed.error.message === 'string') parsedText = parsed.error.message;
      else if (typeof parsed.message === 'string') parsedText = parsed.message;
    } catch {
      // keep trimmed string for regex checks below
    }
  }

  if (/RESOURCE_EXHAUSTED|exceeded your current quota|PerDay|daily/i.test(parsedText)) {
    return (
      'Daily Gemini API quota has been exceeded for the configured model(s). ' +
      'Your uploaded documents, saved conversations, and local search index remain intact. ' +
      'Please try again after the daily quota resets or configure another supported model in your environment.'
    );
  }

  if (/rate limit|429/i.test(parsedText)) {
    const waitNote =
      retryAfterSeconds && retryAfterSeconds > 0
        ? ` Please wait about ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} and try again.`
        : ' Please wait briefly and try again.';
    return `Gemini API rate limit reached temporarily.${waitNote} Your uploaded documents and conversations remain intact.`;
  }

  return parsedText;
}

async function parseJsonResponse<T>(resp: Response, fallbackMessage: string): Promise<T> {
  const data = (await resp.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
    quotaKind?: string;
    retryAfterSeconds?: number | null;
  };
  if (!resp.ok) {
    const rawMsg = data.error || `${fallbackMessage} (${resp.status}).`;
    const cleanMsg = sanitizeClientErrorMessage(rawMsg, data.retryAfterSeconds);
    const err = new Error(cleanMsg) as Error & {
      status?: number;
      code?: string;
      quotaKind?: string;
      retryAfterSeconds?: number | null;
    };
    err.status = resp.status;
    if (data.code) err.code = data.code;
    if (data.quotaKind) err.quotaKind = data.quotaKind;
    if (data.retryAfterSeconds !== undefined) err.retryAfterSeconds = data.retryAfterSeconds;
    throw err;
  }
  return data;
}

export interface DashboardApiResponse {
  counts: {
    documents: number;
    knowledgeUnits: number;
    decisions: number;
    connections: number;
    discoveries: number;
  };
  recentDocuments: VaultDocument[];
  radarAlerts: RadarDiscovery[];
  recentActivities: ActivityEvent[];
}

export interface ParsedUploadResponse {
  extractedText: string;
  pages: Array<{ pageNumber: number; text: string }>;
  pageCount: number;
  sourceType: SourceType;
  sourceName: string;
}

export interface AnalyzeUploadApiResponse {
  analysis: {
    summary: string;
    keyPoints: string[];
    suggestedQuestions: string[];
    topics: string[];
    problems: string[];
    solutions: string[];
    decisions: Array<{
      title: string;
      decisionDate: string;
      reasoning: string;
      excerpt: string;
    }>;
  };
  knowledgeUnits: Array<{
    unitType: 'chunk' | 'problem' | 'solution' | 'decision';
    content: string;
    pageNumber: number;
    embedding: number[];
  }>;
  discoveries: Array<{
    historicalDocumentId: string;
    historicalDocumentTitle: string;
    historicalProjectName: string;
    similarityScore: number;
    currentProblem: string;
    historicalProblem: string;
    documentedSolution: string;
    relevanceExplanation: string;
    recommendedInvestigation: string;
    supportingExcerpt: string;
    historicalPageNumber: number;
    aiProviders?: AiProviderAttribution;
  }>;
  contradictions: Array<{
    newDecisionIndex: number;
    existingDecisionId: string;
    explanation: string;
  }>;
  contentHash: string;
  pageCount: number;
  indexingStatus?: IndexingStatus;
  aiAnalysisStatus?: AiAnalysisStatus;
  radarStatus?: RadarScanStatus;
  aiAnalysisError?: string;
  warnings?: string[];
  radarSkippedDueToQuota?: boolean;
}

export interface AskApiResponse {
  answer: string;
  hasSufficientEvidence: boolean;
  evidenceStatus?: 'sufficient' | 'partial' | 'insufficient';
  missingInformation?: string;
  scopeMismatch?: {
    selectedProject: string;
    detectedProject: string | null;
    suggestedScopes: string[];
    reason: string;
  };
  sourceIds: string[];
  evidenceReferences: Array<{ sourceId: string; quote: string }>;
  citations: Citation[];
}

export async function fetchDashboardApi(
  user: User,
  workspaceId: string,
): Promise<DashboardApiResponse> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(`/api/dashboard?workspaceId=${encodeURIComponent(workspaceId)}`, {
    method: 'GET',
    headers,
  });
  return parseJsonResponse<DashboardApiResponse>(resp, 'Failed to fetch dashboard metrics');
}

export async function parseDocumentFileApi(
  user: User,
  file: File,
): Promise<ParsedUploadResponse> {
  if (isLocalSessionUser(user)) {
    const rawText = await file.text();
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const sourceType: SourceType =
      ext === 'md' ? 'md' : ext === 'pdf' ? 'pdf' : 'txt';
    return {
      extractedText: rawText,
      pages: [{ pageNumber: 1, text: rawText }],
      pageCount: 1,
      sourceType,
      sourceName: file.name,
    };
  }
  const headers = await getAuthHeaders(user, false);
  const formData = new FormData();
  formData.append('file', file);

  const resp = await fetch('/api/documents/upload', {
    method: 'POST',
    headers,
    body: formData,
  });
  return parseJsonResponse<ParsedUploadResponse>(resp, 'Failed to parse uploaded file');
}

export async function processDocumentUploadApi(
  user: User,
  payload: {
    workspaceId: string;
    documentId: string;
    sourceId: string;
    contentHash: string;
    allowDuplicate?: boolean;
    title: string;
    projectName: string;
    documentType: string;
    contentDate: string;
    extractedText: string;
    pages?: Array<{ pageNumber: number; text: string }>;
    skipRadar?: boolean;
  },
): Promise<AnalyzeUploadApiResponse> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/documents/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const raw = await parseJsonResponse<Partial<AnalyzeUploadApiResponse>>(
    resp,
    'Document processing failed',
  );
  if (!raw || typeof raw !== 'object' || (!raw.analysis && !Array.isArray(raw.knowledgeUnits))) {
    throw new Error('Document ingestion service returned an incomplete response.');
  }

  const rawAnalysis =
    raw.analysis && typeof raw.analysis === 'object' ? raw.analysis : undefined;

  return {
    analysis: {
      summary: typeof rawAnalysis?.summary === 'string' ? rawAnalysis.summary : '',
      keyPoints: Array.isArray(rawAnalysis?.keyPoints)
        ? rawAnalysis.keyPoints.map((k) => String(k)).filter(Boolean)
        : [],
      suggestedQuestions: Array.isArray(rawAnalysis?.suggestedQuestions)
        ? rawAnalysis.suggestedQuestions.map((q) => String(q)).filter(Boolean)
        : [],
      topics: Array.isArray(rawAnalysis?.topics)
        ? rawAnalysis.topics.map((t) => String(t)).filter(Boolean)
        : [],
      problems: Array.isArray(rawAnalysis?.problems)
        ? rawAnalysis.problems.map((p) => String(p)).filter(Boolean)
        : [],
      solutions: Array.isArray(rawAnalysis?.solutions)
        ? rawAnalysis.solutions.map((s) => String(s)).filter(Boolean)
        : [],
      decisions: Array.isArray(rawAnalysis?.decisions)
        ? rawAnalysis.decisions.map((d) => ({
            title: String(d?.title || 'Decision'),
            decisionDate: String(d?.decisionDate || payload.contentDate),
            reasoning: String(d?.reasoning || ''),
            excerpt: String(d?.excerpt || ''),
          }))
        : [],
    },
    knowledgeUnits: Array.isArray(raw.knowledgeUnits) ? raw.knowledgeUnits : [],
    discoveries: Array.isArray(raw.discoveries) ? raw.discoveries : [],
    contradictions: Array.isArray(raw.contradictions) ? raw.contradictions : [],
    contentHash: String(raw.contentHash || payload.contentHash),
    pageCount: Math.max(1, Number(raw.pageCount || payload.pages?.length || 1)),
    indexingStatus: raw.indexingStatus,
    aiAnalysisStatus: raw.aiAnalysisStatus,
    radarStatus: raw.radarStatus,
    aiAnalysisError: raw.aiAnalysisError,
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map((w) => String(w)) : [],
    radarSkippedDueToQuota: Boolean(raw.radarSkippedDueToQuota),
  };
}

export async function askMemoryApi(
  user: User,
  payload: {
    workspaceId: string;
    question: string;
    projectFilter?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
): Promise<AskApiResponse> {
  if (isLocalSessionUser(user)) {
    return localAskMemory(payload);
  }
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/ask', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AskApiResponse>(resp, 'Echo Ask query failed');
}

export async function fetchRadarApi(
  user: User,
  workspaceId: string,
): Promise<{ discoveries: RadarDiscovery[] }> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(`/api/radar?workspaceId=${encodeURIComponent(workspaceId)}`, {
    method: 'GET',
    headers,
  });
  return parseJsonResponse<{ discoveries: RadarDiscovery[] }>(resp, 'Failed to fetch Echo Radar');
}

export async function scanRadarApi(
  user: User,
  payload: { workspaceId: string; documentId: string },
): Promise<{ discoveries: AnalyzeUploadApiResponse['discoveries'] }> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/radar', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ discoveries: AnalyzeUploadApiResponse['discoveries'] }>(
    resp,
    'Echo Radar scan failed',
  );
}

export async function fetchDecisionsApi(
  user: User,
  workspaceId: string,
): Promise<{ decisions: DecisionRecord[]; contradictions: DecisionContradiction[] }> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(`/api/decisions?workspaceId=${encodeURIComponent(workspaceId)}`, {
    method: 'GET',
    headers,
  });
  return parseJsonResponse<{ decisions: DecisionRecord[]; contradictions: DecisionContradiction[] }>(
    resp,
    'Failed to fetch decisions',
  );
}

export async function fetchConnectionsApi(
  user: User,
  workspaceId: string,
): Promise<{ nodes: GraphNodeRecord[]; edges: GraphEdgeRecord[] }> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(`/api/connections?workspaceId=${encodeURIComponent(workspaceId)}`, {
    method: 'GET',
    headers,
  });
  return parseJsonResponse<{ nodes: GraphNodeRecord[]; edges: GraphEdgeRecord[] }>(
    resp,
    'Failed to fetch graph connections',
  );
}

export async function bootstrapWorkspaceRestApi(
  user: User,
): Promise<{ workspaces: Workspace[]; defaultWorkspaceId: string }> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/workspace/bootstrap', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      displayName: user.displayName || user.email || 'Workspace Member',
    }),
  });
  return parseJsonResponse<{ workspaces: Workspace[]; defaultWorkspaceId: string }>(
    resp,
    'Failed to initialize user workspace',
  );
}

export async function setDefaultWorkspaceRestApi(
  user: User,
  workspaceId: string,
): Promise<void> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/workspace/default', {
    method: 'POST',
    headers,
    body: JSON.stringify({ workspaceId }),
  });
  await parseJsonResponse<{ ok: boolean }>(resp, 'Failed to update default workspace');
}

export async function createWorkspaceRestApi(
  user: User,
  payload: { workspaceId: string; name: string; isDemo: boolean },
): Promise<Workspace> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/workspaces', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      displayName: user.displayName || user.email || 'Owner',
    }),
  });
  const data = await parseJsonResponse<{ workspace: Workspace }>(
    resp,
    'Failed to create workspace',
  );
  return data.workspace;
}

export async function fetchWorkspaceCollectionsRestApi(
  user: User,
  workspaceId: string,
): Promise<{ documents: VaultDocument[]; conversations: ConversationRecord[] }> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(
    `/api/workspace/collections?workspaceId=${encodeURIComponent(workspaceId)}`,
    {
      method: 'GET',
      headers,
    },
  );
  return parseJsonResponse<{ documents: VaultDocument[]; conversations: ConversationRecord[] }>(
    resp,
    'Failed to fetch workspace documents and conversations',
  );
}

export async function saveConversationRestApi(
  user: User,
  payload: {
    workspaceId: string;
    conversationId: string;
    isUpdate: boolean;
    title: string;
    projectFilter: string;
    messages: unknown[];
  },
): Promise<void> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/conversations/save', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  await parseJsonResponse<{ conversationId: string }>(resp, 'Failed to save conversation');
}

export async function deleteConversationRestApi(
  user: User,
  workspaceId: string,
  conversationId: string,
): Promise<void> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(
    `/api/conversations/${encodeURIComponent(conversationId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  await parseJsonResponse<{ ok: boolean }>(resp, 'Failed to delete conversation');
}

export interface ClientRestBatchOp {
  type: 'set' | 'update' | 'delete';
  collectionPath: string;
  docId: string;
  data?: Record<string, unknown>;
  serverTimestampFields?: string[];
  updateMaskFields?: string[];
  existsPrecondition?: boolean;
}

export async function commitWorkspaceBatchRestApi(
  user: User,
  workspaceId: string,
  ops: ClientRestBatchOp[],
): Promise<void> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/workspace/batch-commit', {
    method: 'POST',
    headers,
    body: JSON.stringify({ workspaceId, ops }),
  });
  await parseJsonResponse<{ ok: boolean }>(resp, 'Failed to save workspace changes');
}

export async function deleteDocumentArtifactsRestApi(
  user: User,
  workspaceId: string,
  documentId: string,
  deleteDocumentItself: boolean,
): Promise<void> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch(
    `/api/documents/${encodeURIComponent(documentId)}/artifacts?workspaceId=${encodeURIComponent(workspaceId)}&deleteDocument=${deleteDocumentItself ? 'true' : 'false'}`,
    {
      method: 'DELETE',
      headers,
    },
  );
  await parseJsonResponse<{ ok: boolean }>(resp, 'Failed to remove document artifacts');
}

export interface AiStatusResponse {
  gemini: {
    configured: boolean;
    generationModel: string;
    reasoningModel: string;
    embeddingModel: string;
    fallbackModels: string[];
    activeCooldownCount: number;
  };
  adaption: {
    configured: boolean;
    enabled: boolean;
    available: boolean;
    baseUrl: string;
    configuredModel: string;
    resolvedModel: string | null;
    availableModels: string[];
    lastSuccessAt: string | null;
    lastCheckedAt: string | null;
    lastError: string | null;
  };
  checkedAt: string;
}

export interface AiConnectionTestResponse {
  gemini: {
    ok: boolean;
    configured: boolean;
    model: string;
    message: string;
    checkedAt: string;
  } | null;
  adaption: {
    ok: boolean;
    configured: boolean;
    enabled: boolean;
    model: string | null;
    availableModels: string[];
    message: string;
    checkedAt: string;
  } | null;
  status: AiStatusResponse;
}

export async function fetchAiStatusApi(user: User): Promise<AiStatusResponse> {
  if (isLocalSessionUser(user)) {
    return localFetchHealthAsAiStatus();
  }
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch('/api/ai/status', { method: 'GET', headers });
  return parseJsonResponse<AiStatusResponse>(resp, 'Failed to fetch AI service status');
}

export async function testAiConnectionApi(
  user: User,
  provider: 'all' | 'gemini' | 'adaption' = 'all',
): Promise<AiConnectionTestResponse> {
  if (isLocalSessionUser(user)) {
    const status = await localFetchHealthAsAiStatus();
    return {
      gemini: {
        ok: status.gemini.configured,
        configured: status.gemini.configured,
        model: status.gemini.generationModel,
        message: status.gemini.configured
          ? 'Gemini configured on server.'
          : 'Local preview session active (Gemini API key not configured on server).',
        checkedAt: status.checkedAt,
      },
      adaption: {
        ok: status.adaption.available,
        configured: status.adaption.configured,
        enabled: status.adaption.enabled,
        model: status.adaption.resolvedModel,
        availableModels: status.adaption.availableModels,
        message: status.adaption.configured
          ? 'Adaption configured on server.'
          : 'Optional Adaption key not configured.',
        checkedAt: status.checkedAt,
      },
      status,
    };
  }
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/ai/test-connection', {
    method: 'POST',
    headers,
    body: JSON.stringify({ provider }),
  });
  return parseJsonResponse<AiConnectionTestResponse>(resp, 'AI connection test failed');
}

export async function fetchOnboardingSummaryApi(
  user: User,
  workspaceId: string,
): Promise<OnboardingGuide> {
  if (isLocalSessionUser(user)) {
    return localBuildOnboardingGuide(workspaceId);
  }
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/onboarding/summary', {
    method: 'POST',
    headers,
    body: JSON.stringify({ workspaceId }),
  });
  return parseJsonResponse<OnboardingGuide>(resp, 'Failed to build onboarding summary');
}

export async function fetchUserPreferencesRestApi(
  user: User,
): Promise<{
  themePreference?: ThemeMode;
  notificationPreferences?: NotificationPreferences;
  displayName?: string;
} | null> {
  const headers = await getAuthHeaders(user, false);
  const resp = await fetch('/api/user/preferences', { method: 'GET', headers });
  const data = await parseJsonResponse<{
    profile: {
      themePreference?: ThemeMode;
      notificationPreferences?: NotificationPreferences;
      displayName?: string;
    } | null;
  }>(resp, 'Failed to load preferences');
  return data.profile;
}

export async function saveUserPreferencesRestApi(
  user: User,
  updates: UserPreferences,
): Promise<void> {
  const headers = await getAuthHeaders(user, true);
  const resp = await fetch('/api/user/preferences', {
    method: 'POST',
    headers,
    body: JSON.stringify(updates),
  });
  await parseJsonResponse<{ ok: boolean }>(resp, 'Failed to save preferences');
}


