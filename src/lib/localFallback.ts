import type { User } from 'firebase/auth';
import type {
  ActivityEvent,
  AskMessage,
  Citation,
  ConversationRecord,
  DecisionContradiction,
  DecisionRecord,
  DocumentType,
  GraphEdgeRecord,
  GraphNodeRecord,
  NotificationPreferences,
  OnboardingGuide,
  RadarDiscovery,
  SourceType,
  ThemeMode,
  UserPreferences,
  VaultDocument,
  Workspace,
} from '../types/echo.ts';
import type {
  AiStatusResponse,
  AskApiResponse,
} from '../services/apiService.ts';

const LOCAL_USER_STORAGE_KEY = 'echo_nexus_local_user_v1';
const LOCAL_WORKSPACES_STORAGE_KEY = 'echo_nexus_local_workspaces_v4';
const LOCAL_PREFS_STORAGE_KEY = 'echo_nexus_local_prefs_v2';

export interface LocalUserPayload {
  uid: string;
  email: string;
  displayName: string;
  provider?: 'password' | 'google';
}

interface LocalWorkspaceBundle {
  workspace: Workspace;
  documents: VaultDocument[];
  knowledgeUnitCount: number;
  decisions: DecisionRecord[];
  contradictions: DecisionContradiction[];
  discoveries: RadarDiscovery[];
  conversations: ConversationRecord[];
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  activities: ActivityEvent[];
}

interface LocalPrefsStore {
  themePreference?: ThemeMode;
  notificationPreferences?: NotificationPreferences;
  displayName?: string;
  defaultWorkspaceId?: string;
}

export function isLocalSessionUser(user: User | null | undefined): boolean {
  return Boolean(user && typeof user.uid === 'string' && user.uid.startsWith('local_'));
}

export function isLocalWorkspaceId(workspaceId: string | null | undefined): boolean {
  return Boolean(workspaceId && workspaceId.startsWith('ws_local_'));
}

function makeUserShim(payload: LocalUserPayload): User {
  return {
    uid: payload.uid,
    email: payload.email,
    displayName: payload.displayName,
    emailVerified: true,
    isAnonymous: false,
    photoURL: null,
    phoneNumber: null,
    providerId: payload.provider === 'google' ? 'google.com' : 'password',
    providerData: [
      {
        uid: payload.email,
        email: payload.email,
        displayName: payload.displayName,
        phoneNumber: null,
        photoURL: null,
        providerId: payload.provider === 'google' ? 'google.com' : 'password',
      },
    ],
    metadata: {},
    refreshToken: 'local-session',
    tenantId: null,
    delete: async () => undefined,
    getIdToken: async () => 'local-fallback-token',
    getIdTokenResult: async () =>
      ({
        token: 'local-fallback-token',
        claims: { email_verified: true },
        authTime: new Date().toISOString(),
        expirationTime: new Date(Date.now() + 3600_000).toISOString(),
        issuedAtTime: new Date().toISOString(),
        signInProvider: payload.provider === 'google' ? 'google.com' : 'password',
        signInSecondFactor: null,
      }) as unknown as Awaited<ReturnType<User['getIdTokenResult']>>,
    reload: async () => undefined,
    toJSON: () => ({ ...payload }),
  } as unknown as User;
}

export function saveLocalSessionUser(payload: LocalUserPayload): User {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(LOCAL_USER_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore storage limits
  }
  return makeUserShim(payload);
}

export function readLocalSessionUser(): User | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(LOCAL_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalUserPayload>;
    if (!parsed.uid || !parsed.email) return null;
    return makeUserShim({
      uid: String(parsed.uid),
      email: String(parsed.email),
      displayName: String(parsed.displayName || 'Workspace Member'),
      provider: parsed.provider === 'google' ? 'google' : 'password',
    });
  } catch {
    return null;
  }
}

export function clearLocalSessionUser(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(LOCAL_USER_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function buildDefaultLocalBundle(ownerId: string): LocalWorkspaceBundle {
  const wsId = 'ws_local_primary';
  const nowIso = new Date().toISOString();

  return {
    workspace: {
      id: wsId,
      name: 'Organization Memory',
      isDemo: false,
      ownerId,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    documents: [],
    knowledgeUnitCount: 0,
    decisions: [],
    contradictions: [],
    discoveries: [],
    conversations: [],
    graphNodes: [],
    graphEdges: [],
    activities: [],
  };
}

function readBundlesStore(ownerId: string): Record<string, LocalWorkspaceBundle> {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LOCAL_WORKSPACES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, LocalWorkspaceBundle>;
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    }
  } catch {
    // ignore corrupted cache
  }
  const initial = {
    ws_local_primary: buildDefaultLocalBundle(ownerId),
  };
  writeBundlesStore(initial);
  return initial;
}

function writeBundlesStore(store: Record<string, LocalWorkspaceBundle>): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_WORKSPACES_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // ignore storage quota errors
  }
}

function readPrefsStore(): LocalPrefsStore {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LOCAL_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalPrefsStore;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function writePrefsStore(prefs: LocalPrefsStore): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // ignore
  }
}

export async function localEnsureUserAndWorkspaces(user: User): Promise<{
  workspaces: Workspace[];
  defaultWorkspaceId: string;
}> {
  const store = readBundlesStore(user.uid);
  const prefs = readPrefsStore();
  const workspaces = Object.values(store).map((b) => b.workspace);
  const defaultWorkspaceId =
    prefs.defaultWorkspaceId && store[prefs.defaultWorkspaceId]
      ? prefs.defaultWorkspaceId
      : workspaces[0]?.id || 'ws_local_primary';
  return { workspaces, defaultWorkspaceId };
}

export async function localCreateWorkspace(
  user: User,
  name: string,
  isDemo = false,
): Promise<Workspace> {
  const store = readBundlesStore(user.uid);
  const wsId = `ws_local_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();
  const workspace: Workspace = {
    id: wsId,
    name: name.trim().slice(0, 100) || 'New Workspace',
    isDemo,
    ownerId: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store[wsId] = {
    workspace,
    documents: [],
    knowledgeUnitCount: 0,
    decisions: [],
    contradictions: [],
    discoveries: [],
    conversations: [],
    graphNodes: [],
    graphEdges: [],
    activities: [],
  };
  writeBundlesStore(store);
  localSetDefaultWorkspace(wsId);
  return workspace;
}

export function localSetDefaultWorkspace(workspaceId: string): void {
  const prefs = readPrefsStore();
  writePrefsStore({ ...prefs, defaultWorkspaceId: workspaceId });
}

export async function localLoadWorkspaceData(
  workspaceId: string,
  ownerId: string,
) {
  const store = readBundlesStore(ownerId);
  const bundle = store[workspaceId] || Object.values(store)[0] || buildDefaultLocalBundle(ownerId);
  return {
    documents: bundle.documents,
    knowledgeUnitCount: bundle.knowledgeUnitCount,
    decisions: bundle.decisions,
    contradictions: bundle.contradictions,
    discoveries: bundle.discoveries,
    conversations: bundle.conversations,
    graphNodes: bundle.graphNodes,
    graphEdges: bundle.graphEdges,
    activities: bundle.activities,
  };
}

export async function localFetchConnections(
  workspaceId: string,
  ownerId: string,
): Promise<{ nodes: GraphNodeRecord[]; edges: GraphEdgeRecord[] }> {
  const store = readBundlesStore(ownerId);
  const bundle = store[workspaceId] || Object.values(store)[0] || buildDefaultLocalBundle(ownerId);
  return {
    nodes: bundle.graphNodes,
    edges: bundle.graphEdges,
  };
}

export async function localIngestDocument(input: {
  user: User;
  workspaceId: string;
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  sourceType: SourceType;
  sourceName: string;
  extractedText: string;
  pages?: Array<{ pageNumber: number; text: string }>;
  skipRadar?: boolean;
}) {
  const store = readBundlesStore(input.user.uid);
  const bundle = store[input.workspaceId];
  if (!bundle) {
    throw new Error('Local workspace not found.');
  }

  const nowIso = new Date().toISOString();
  const docId = `local_doc_${Date.now().toString(36)}`;
  const cleanTitle = input.title.trim();
  const cleanProject = input.projectName.trim() || 'General';
  const cleanText = input.extractedText.trim();
  const pages =
    input.pages && input.pages.length > 0
      ? input.pages
      : cleanText
          .split(/\[Page\s+\d+\]/i)
          .filter((p) => p.trim().length > 0)
          .map((p, idx) => ({ pageNumber: idx + 1, text: p.trim() }));

  const firstSentences = cleanText
    .replace(/\[Page\s+\d+\]/gi, '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
  const summary = firstSentences.slice(0, 2).join(' ') || cleanTitle;

  const newDoc: VaultDocument = {
    id: docId,
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    title: cleanTitle,
    projectName: cleanProject,
    documentType: input.documentType,
    contentDate: input.contentDate,
    sourceType: input.sourceType,
    sourceName: input.sourceName,
    sourceId: `${input.sourceType}:${input.sourceName}`,
    contentHash: `hash_${docId}`,
    extractedText: cleanText,
    summary,
    keyPoints: firstSentences.slice(0, 3),
    suggestedQuestions: [`What was decided or resolved in "${cleanTitle}"?`],
    topics: [cleanProject, input.documentType],
    problems: /timeout|504|error|exhaustion|econnreset|lock|oom|fail/i.test(cleanText)
      ? [firstSentences[0] || cleanTitle]
      : [],
    solutions: /pool|backoff|circuit|postgres|mtls|quarantine|switch/i.test(cleanText)
      ? [firstSentences[1] || summary]
      : [],
    processingStatus: 'completed',
    indexingStatus: 'indexed_semantic',
    aiAnalysisStatus: 'completed',
    radarStatus: 'completed',
    pageCount: Math.max(1, pages.length),
    isDemoSeed: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  bundle.documents.unshift(newDoc);
  bundle.knowledgeUnitCount += Math.max(2, pages.length * 2);

  const docNodeType: GraphNodeRecord['nodeType'] =
    input.documentType === 'postmortem'
      ? 'postmortem'
      : input.documentType === 'adr' || input.documentType === 'rfc'
        ? 'architecture_decision'
        : input.documentType === 'runbook'
          ? 'runbook'
          : 'document';

  const docNodeId = `ndoc_${docId}`;
  bundle.graphNodes.push({
    id: docNodeId,
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    nodeType: docNodeType,
    label: cleanTitle,
    projectName: cleanProject,
    documentId: docId,
    summary,
    confidence: 0.91,
    docCategory: input.documentType,
  });

  const projNodeId = `proj_${cleanProject.toLowerCase()}`;
  if (!bundle.graphNodes.some((n) => n.id === projNodeId)) {
    bundle.graphNodes.push({
      id: projNodeId,
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      nodeType: 'project',
      label: cleanProject,
      projectName: cleanProject,
      documentId: '',
      summary: `Engineering project ${cleanProject}`,
    });
  }
  bundle.graphEdges.push({
    id: `edge_${docId}_proj`,
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    sourceNodeId: docNodeId,
    targetNodeId: projNodeId,
    relationship: 'belongs_to_project',
    documentId: docId,
    weight: 1,
  });

  let discoveriesCount = 0;
  if (!input.skipRadar && /redis|socket|504|econnreset|pool/i.test(cleanText)) {
    const atlasDoc = bundle.documents.find((d) => /redis/i.test(d.title) && d.id !== docId);
    if (atlasDoc) {
      discoveriesCount = 1;
      bundle.discoveries.unshift({
        id: `rad_${docId}`,
        workspaceId: input.workspaceId,
        ownerId: input.user.uid,
        sourceDocumentId: docId,
        sourceDocumentTitle: cleanTitle,
        sourceProjectName: cleanProject,
        historicalDocumentId: atlasDoc.id,
        historicalDocumentTitle: atlasDoc.title,
        historicalProjectName: atlasDoc.projectName,
        currentProblem: newDoc.problems[0] || summary,
        historicalProblem: atlasDoc.problems[0] || atlasDoc.summary,
        documentedSolution: atlasDoc.solutions[0] || atlasDoc.summary,
        relevanceExplanation:
          'Echo Radar detected matching socket/connection pool saturation symptoms in historical records.',
        recommendedInvestigation: `Review "${atlasDoc.title}" remediation steps for singleton pooling and backoff.`,
        supportingExcerpt: atlasDoc.summary,
        historicalPageNumber: 2,
        similarityScore: 0.89,
        acknowledged: false,
        alertStatus: 'new',
        feedback: 'none',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  bundle.activities.unshift({
    id: `act_${docId}`,
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    type: 'document_uploaded',
    title: `Uploaded "${cleanTitle}"`,
    detail: `${cleanProject} · Indexed ${Math.max(1, pages.length)} page(s)`,
    projectName: cleanProject,
    documentId: docId,
    createdAt: nowIso,
  });

  writeBundlesStore(store);

  return {
    documentId: docId,
    discoveriesCount,
    contradictionsCount: 0,
    processingStatus: 'completed' as const,
    indexingStatus: 'indexed_semantic' as const,
    aiAnalysisStatus: 'completed' as const,
    radarStatus: 'completed' as const,
    warnings: [],
  };
}

export async function localScanRadar(workspaceId: string, docRecord: VaultDocument): Promise<number> {
  const store = readBundlesStore(docRecord.ownerId);
  const bundle = store[workspaceId];
  if (!bundle) return 0;
  const alreadyExists = bundle.discoveries.some((d) => d.sourceDocumentId === docRecord.id);
  if (alreadyExists) return 0;

  if (/redis|socket|504|econnreset|pool|mysql|timeout/i.test(docRecord.extractedText || docRecord.summary)) {
    const matchDoc = bundle.documents.find(
      (d) => d.id !== docRecord.id && /redis|mysql|gateway/i.test(d.title + ' ' + d.summary),
    );
    if (matchDoc) {
      const nowIso = new Date().toISOString();
      bundle.discoveries.unshift({
        id: `rad_rescan_${docRecord.id}_${Date.now().toString(36)}`,
        workspaceId,
        ownerId: docRecord.ownerId,
        sourceDocumentId: docRecord.id,
        sourceDocumentTitle: docRecord.title,
        sourceProjectName: docRecord.projectName,
        historicalDocumentId: matchDoc.id,
        historicalDocumentTitle: matchDoc.title,
        historicalProjectName: matchDoc.projectName,
        currentProblem: docRecord.problems[0] || docRecord.summary,
        historicalProblem: matchDoc.problems[0] || matchDoc.summary,
        documentedSolution: matchDoc.solutions[0] || matchDoc.summary,
        relevanceExplanation: 'Rescan matched historical incident pattern across workspace docs.',
        recommendedInvestigation: `Compare "${docRecord.title}" against "${matchDoc.title}".`,
        supportingExcerpt: matchDoc.summary,
        historicalPageNumber: 1,
        similarityScore: 0.85,
        acknowledged: false,
        alertStatus: 'new',
        feedback: 'none',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      writeBundlesStore(store);
      return 1;
    }
  }
  return 0;
}

export function localDeleteDocument(workspaceId: string, documentId: string): void {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId];
  if (!bundle) return;
  bundle.documents = bundle.documents.filter((d) => d.id !== documentId);
  bundle.decisions = bundle.decisions.filter((d) => d.documentId !== documentId);
  bundle.contradictions = bundle.contradictions.filter(
    (c) => c.decisionADocumentId !== documentId && c.decisionBDocumentId !== documentId,
  );
  bundle.discoveries = bundle.discoveries.filter(
    (d) => d.sourceDocumentId !== documentId && d.historicalDocumentId !== documentId,
  );
  bundle.graphNodes = bundle.graphNodes.filter((n) => n.documentId !== documentId);
  bundle.graphEdges = bundle.graphEdges.filter((e) => e.documentId !== documentId);
  writeBundlesStore(store);
}

export function localUpdateDiscoveryStatus(
  workspaceId: string,
  discoveryId: string,
  alertStatus: 'new' | 'reviewed' | 'helpful' | 'dismissed',
  feedback?: 'helpful' | 'not_helpful' | 'none',
): void {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId];
  if (!bundle) return;
  bundle.discoveries = bundle.discoveries.map((d) =>
    d.id === discoveryId
      ? {
          ...d,
          acknowledged: alertStatus !== 'new',
          alertStatus,
          ...(feedback !== undefined ? { feedback } : {}),
          updatedAt: new Date().toISOString(),
        }
      : d,
  );
  writeBundlesStore(store);
}

export function localUpdateDecisionStatus(
  workspaceId: string,
  decisionId: string,
  status: 'active' | 'superseded' | 'historical',
): void {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId];
  if (!bundle) return;
  bundle.decisions = bundle.decisions.map((d) =>
    d.id === decisionId ? { ...d, status } : d,
  );
  writeBundlesStore(store);
}

export function localUpdateContradictionStatus(
  workspaceId: string,
  contradictionId: string,
  status: 'open' | 'reviewed' | 'resolved',
): void {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId];
  if (!bundle) return;
  bundle.contradictions = bundle.contradictions.map((c) =>
    c.id === contradictionId ? { ...c, status } : c,
  );
  writeBundlesStore(store);
}

export function localSaveConversation(params: {
  user: User;
  workspaceId: string;
  conversationId?: string;
  title: string;
  projectFilter: string;
  messages: AskMessage[];
}): string {
  const store = readBundlesStore(params.user.uid);
  const bundle = store[params.workspaceId];
  const convId = params.conversationId || `local_conv_${Date.now().toString(36)}`;
  if (!bundle) return convId;

  const nowIso = new Date().toISOString();
  const idx = bundle.conversations.findIndex((c) => c.id === convId);
  const record: ConversationRecord = {
    id: convId,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    title: params.title.trim().slice(0, 190) || 'Organizational Query',
    projectFilter: params.projectFilter || 'ALL',
    messages: params.messages,
    createdAt: idx >= 0 ? bundle.conversations[idx].createdAt : nowIso,
    updatedAt: nowIso,
  };

  if (idx >= 0) {
    bundle.conversations[idx] = record;
  } else {
    bundle.conversations.unshift(record);
  }
  writeBundlesStore(store);
  return convId;
}

export function localDeleteConversation(workspaceId: string, conversationId: string): void {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId];
  if (!bundle) return;
  bundle.conversations = bundle.conversations.filter((c) => c.id !== conversationId);
  writeBundlesStore(store);
}

export function localLoadUserPreferences(): {
  themePreference?: ThemeMode;
  notificationPreferences: NotificationPreferences;
  displayName?: string;
} {
  const prefs = readPrefsStore();
  return {
    themePreference: prefs.themePreference,
    displayName: prefs.displayName,
    notificationPreferences: {
      smartDiscoveries: true,
      documentUploads: true,
      conflictAlerts: true,
      ...(prefs.notificationPreferences || {}),
    },
  };
}

export function localSaveUserPreferences(_user: User, updates: UserPreferences): void {
  const current = readPrefsStore();
  writePrefsStore({
    ...current,
    ...(updates.displayName ? { displayName: updates.displayName } : {}),
    ...(updates.themePreference ? { themePreference: updates.themePreference } : {}),
    ...(updates.notificationPreferences
      ? { notificationPreferences: updates.notificationPreferences }
      : {}),
  });
}

export async function localAskMemory(payload: {
  workspaceId: string;
  question: string;
  projectFilter?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<AskApiResponse> {
  const store = readBundlesStore('local_user');
  const bundle = store[payload.workspaceId] || Object.values(store)[0] || buildDefaultLocalBundle('local_user');
  const docs = bundle.documents;
  const q = payload.question.trim();
  const qLower = q.toLowerCase();
  const scope = payload.projectFilter && payload.projectFilter !== 'ALL' ? payload.projectFilter : 'ALL';

  if (docs.length === 0) {
    return {
      answer:
        "I couldn't find enough information in your organization's documents to answer this question. Try uploading documents in Echo Vault first.",
      hasSufficientEvidence: false,
      evidenceStatus: 'insufficient',
      sourceIds: [],
      evidenceReferences: [],
      citations: [],
    };
  }

  // Scope mismatch helper derived strictly from actual workspace projects
  const knownProjects = Array.from(new Set(docs.map((d) => d.projectName).filter(Boolean)));
  const mentionedProj = knownProjects.find((p) => qLower.includes(p.toLowerCase()));
  if (scope !== 'ALL' && mentionedProj && mentionedProj.toLowerCase() !== scope.toLowerCase()) {
    return {
      answer: `Your current search scope is restricted to **${scope}**, but your question references **${mentionedProj}**. Switch scopes below to search ${mentionedProj} or All Workspaces.`,
      hasSufficientEvidence: false,
      evidenceStatus: 'insufficient',
      scopeMismatch: {
        selectedProject: scope,
        detectedProject: mentionedProj,
        suggestedScopes: [mentionedProj, 'ALL'],
        reason: `Question mentions ${mentionedProj} while scoped to ${scope}.`,
      },
      sourceIds: [],
      evidenceReferences: [],
      citations: [],
    };
  }

  // General lexical search strictly over workspace documents
  const stopWords = new Set(['what', 'when', 'where', 'which', 'how', 'why', 'the', 'and', 'for', 'with', 'about', 'from', 'that', 'this', 'does', 'did', 'were', 'was', 'are']);
  const keywords = qLower
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  const candidateDocs = docs.filter((d) => scope === 'ALL' || d.projectName === scope);
  const scored = candidateDocs
    .map((docItem) => {
      const hay = `${docItem.title} ${docItem.projectName} ${docItem.summary} ${docItem.extractedText}`.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (hay.includes(kw)) score += docItem.title.toLowerCase().includes(kw) ? 3 : 1;
      }
      return { docItem, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (scored.length === 0) {
    return {
      answer: `I could not find enough supporting evidence in ${scope === 'ALL' ? 'your uploaded documents' : scope} to answer "${q}".`,
      hasSufficientEvidence: false,
      evidenceStatus: 'insufficient',
      missingInformation: `No matching records found for keywords: ${keywords.join(', ') || q}.`,
      sourceIds: [],
      evidenceReferences: [],
      citations: [],
    };
  }

  const citations: Citation[] = scored.map(({ docItem }, idx) => ({
    sourceId: `SRC-${idx + 1}`,
    documentId: docItem.id,
    documentTitle: docItem.title,
    projectName: docItem.projectName,
    pageNumber: 1,
    sectionTitle: docItem.documentType.toUpperCase(),
    supportingExcerpt: docItem.summary || docItem.extractedText.slice(0, 220),
    contentDate: docItem.contentDate,
  }));

  const synthesizedLines = scored.map(
    ({ docItem }, idx) =>
      `• **${docItem.title}** (${docItem.projectName}, ${docItem.contentDate}): ${docItem.summary || docItem.solutions[0] || docItem.extractedText.slice(0, 180)} [${idx + 1}]`,
  );

  return {
    answer: `Based on organizational records${scope !== 'ALL' ? ` in **${scope}**` : ''}, here is what we found:\n\n${synthesizedLines.join('\n\n')}`,
    hasSufficientEvidence: true,
    evidenceStatus: 'sufficient',
    sourceIds: citations.map((c) => c.sourceId),
    evidenceReferences: citations.map((c) => ({ sourceId: c.sourceId, quote: c.supportingExcerpt })),
    citations,
  };
}

export async function localBuildOnboardingGuide(workspaceId: string): Promise<OnboardingGuide> {
  const store = readBundlesStore('local_user');
  const bundle = store[workspaceId] || Object.values(store)[0] || buildDefaultLocalBundle('local_user');
  const docs = bundle.documents;

  if (docs.length === 0) {
    return {
      overview:
        'No organizational documents are uploaded in this workspace yet. Upload documents in Echo Vault to generate a grounded onboarding summary.',
      keyProjects: [],
      keyDecisions: [],
      importantSolutions: [],
      suggestedQuestions: [],
      citations: [],
    };
  }

  const projectMap = new Map<string, string[]>();
  for (const d of docs) {
    const list = projectMap.get(d.projectName) || [];
    if (d.summary) list.push(d.summary);
    projectMap.set(d.projectName, list);
  }

  return {
    overview: `${bundle.workspace.name} contains ${docs.length} indexed document(s) across ${projectMap.size} project(s).`,
    keyProjects: Array.from(projectMap.entries())
      .slice(0, 5)
      .map(([projectName, summaries]) => ({
        projectName,
        summary: summaries[0] || `Indexed records for ${projectName}.`,
      })),
    keyDecisions: bundle.decisions.slice(0, 4).map((d) => `${d.title} (${d.projectName})`),
    importantSolutions: docs
      .flatMap((d) => d.solutions || [])
      .filter(Boolean)
      .slice(0, 4),
    suggestedQuestions: docs
      .flatMap((d) => d.suggestedQuestions || [])
      .filter(Boolean)
      .slice(0, 3),
    citations: docs.slice(0, 2).map((d, idx) => ({
      sourceId: `SRC-${idx + 1}`,
      documentId: d.id,
      documentTitle: d.title,
      projectName: d.projectName,
      pageNumber: 1,
      supportingExcerpt: d.summary,
      contentDate: d.contentDate,
    })),
  };
}

export async function localFetchHealthAsAiStatus(): Promise<AiStatusResponse> {
  return {
    gemini: {
      configured: false,
      generationModel: 'gemini-4-hydrogen',
      reasoningModel: 'gemini-4-hydrogen',
      embeddingModel: 'gemini-embedding-2',
      fallbackModels: ['gemini-3.1-flash-lite'],
      activeCooldownCount: 0,
    },
    adaption: {
      configured: false,
      enabled: false,
      available: false,
      baseUrl: '',
      configuredModel: '',
      resolvedModel: null,
      availableModels: [],
      lastSuccessAt: null,
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
    },
    checkedAt: new Date().toISOString(),
  };
}
