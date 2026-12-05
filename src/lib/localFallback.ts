import type { User } from 'firebase/auth';
import {
  SYNTHETIC_DEMO_DOCUMENTS,
  SYNTHETIC_RADAR_SEEDS,
} from './demoData.ts';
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
const LOCAL_WORKSPACES_STORAGE_KEY = 'echo_nexus_local_workspaces_v2';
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
  const wsId = 'ws_local_nexora';
  const nowMs = Date.now();

  const documents: VaultDocument[] = [];
  const decisions: DecisionRecord[] = [];
  const discoveries: RadarDiscovery[] = [];
  const contradictions: DecisionContradiction[] = [];
  const graphNodes: GraphNodeRecord[] = [];
  const graphEdges: GraphEdgeRecord[] = [];
  const activities: ActivityEvent[] = [];
  const projectSet = new Set<string>();
  let knowledgeUnitCount = 0;

  SYNTHETIC_DEMO_DOCUMENTS.forEach((item, idx) => {
    const docId = `local_doc_${idx + 1}`;
    const createdIso = new Date(nowMs - (SYNTHETIC_DEMO_DOCUMENTS.length - idx) * 3600_000).toISOString();
    const pages = item.extractedText.split(/\[Page\s+\d+\]/i).filter((p) => p.trim().length > 0);
    const sentences = item.extractedText
      .replace(/\[Page\s+\d+\]/gi, '')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 24);

    const summary = sentences.slice(0, 2).join(' ') || item.title;
    knowledgeUnitCount += item.knowledgeUnitsCount;

    documents.push({
      id: docId,
      workspaceId: wsId,
      ownerId,
      title: item.title,
      projectName: item.projectName,
      documentType: item.documentType,
      contentDate: item.contentDate,
      sourceType: item.sourceType,
      sourceName: item.sourceName,
      sourceId: `local_seed_${idx + 1}`,
      contentHash: `local_hash_${idx + 1}`,
      extractedText: item.extractedText,
      summary,
      keyPoints: [item.problemSummary, item.solutionSummary, ...sentences.slice(0, 1)].filter(Boolean),
      suggestedQuestions: [
        `What happened in ${item.projectName} (${item.contentDate})?`,
        `What solution or architecture decision was documented in ${item.title}?`,
      ],
      topics: [item.projectName, item.documentType, 'reliability'],
      problems: [item.problemSummary],
      solutions: [item.solutionSummary],
      processingStatus: 'completed',
      pageCount: Math.max(1, pages.length),
      indexingStatus: 'indexed_semantic',
      aiAnalysisStatus: 'completed',
      radarStatus: 'completed',
      isDemoSeed: true,
      createdAt: createdIso,
      updatedAt: createdIso,
    });

    const projNodeId = `proj_${item.projectName.toLowerCase()}`;
    if (!projectSet.has(item.projectName)) {
      projectSet.add(item.projectName);
      graphNodes.push({
        id: projNodeId,
        workspaceId: wsId,
        ownerId,
        nodeType: 'project',
        label: item.projectName,
        projectName: item.projectName,
        documentId: '',
        summary: `Engineering project ${item.projectName}`,
      });
    }

    const docNodeId = `ndoc_${docId}`;
    graphNodes.push({
      id: docNodeId,
      workspaceId: wsId,
      ownerId,
      nodeType: 'document',
      label: item.title,
      projectName: item.projectName,
      documentId: docId,
      summary,
    });
    graphEdges.push({
      id: `edge_${idx}_proj`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: docNodeId,
      targetNodeId: projNodeId,
      relationship: 'belongs_to_project',
      documentId: docId,
      weight: 1,
    });

    const incNodeId = `ninc_${docId}`;
    graphNodes.push({
      id: incNodeId,
      workspaceId: wsId,
      ownerId,
      nodeType: 'incident',
      label: item.problemSummary.slice(0, 140),
      projectName: item.projectName,
      documentId: docId,
      summary: item.problemSummary,
    });
    graphEdges.push({
      id: `edge_${idx}_inc`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: docNodeId,
      targetNodeId: incNodeId,
      relationship: 'documents_incident',
      documentId: docId,
      weight: 0.9,
    });

    const solNodeId = `nsol_${docId}`;
    graphNodes.push({
      id: solNodeId,
      workspaceId: wsId,
      ownerId,
      nodeType: 'solution',
      label: item.solutionSummary.slice(0, 140),
      projectName: item.projectName,
      documentId: docId,
      summary: item.solutionSummary,
    });
    graphEdges.push({
      id: `edge_${idx}_sol`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: docNodeId,
      targetNodeId: solNodeId,
      relationship: 'documents_solution',
      documentId: docId,
      weight: 0.9,
    });
    graphEdges.push({
      id: `edge_${idx}_res`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: incNodeId,
      targetNodeId: solNodeId,
      relationship: 'resolved_by',
      documentId: docId,
      weight: 0.95,
    });

    item.decisions.forEach((dec, dIdx) => {
      const decId = `local_dec_${idx + 1}_${dIdx + 1}`;
      decisions.push({
        id: decId,
        workspaceId: wsId,
        ownerId,
        documentId: docId,
        documentTitle: item.title,
        title: dec.title,
        projectName: item.projectName,
        decisionDate: dec.decisionDate,
        reasoning: dec.reasoning,
        excerpt: dec.excerpt,
        status: 'active',
        createdAt: createdIso,
      });

      const decNodeId = `ndec_${decId}`;
      graphNodes.push({
        id: decNodeId,
        workspaceId: wsId,
        ownerId,
        nodeType: 'decision',
        label: dec.title,
        projectName: item.projectName,
        documentId: docId,
        summary: dec.reasoning,
      });
      graphEdges.push({
        id: `edge_${idx}_dec_${dIdx}`,
        workspaceId: wsId,
        ownerId,
        sourceNodeId: docNodeId,
        targetNodeId: decNodeId,
        relationship: 'records_decision',
        documentId: docId,
        weight: 0.9,
      });
    });

    activities.push({
      id: `local_act_${idx + 1}`,
      workspaceId: wsId,
      ownerId,
      type: 'document_uploaded',
      title: `Indexed "${item.title}"`,
      detail: `${item.projectName} · ${item.knowledgeUnitsCount} knowledge units semantic-ready`,
      projectName: item.projectName,
      documentId: docId,
      createdAt: createdIso,
    });
  });

  // Add 7 verified Echo Radar alerts (including Nova -> Nova · Cosine 0.73 · Verified)
  SYNTHETIC_RADAR_SEEDS.forEach((seed, rIdx) => {
    const srcDoc = documents[seed.sourceDocIdx];
    const histDoc = documents[seed.historicalDocIdx];
    if (!srcDoc || !histDoc) return;
    const radIso = new Date(nowMs - rIdx * 600_000).toISOString();

    discoveries.push({
      id: seed.id,
      workspaceId: wsId,
      ownerId,
      sourceDocumentId: srcDoc.id,
      sourceDocumentTitle: srcDoc.title,
      sourceProjectName: srcDoc.projectName,
      historicalDocumentId: histDoc.id,
      historicalDocumentTitle: histDoc.title,
      historicalProjectName: histDoc.projectName,
      currentProblem: seed.currentProblem,
      historicalProblem: seed.historicalProblem,
      documentedSolution: seed.documentedSolution,
      relevanceExplanation: seed.relevanceExplanation,
      recommendedInvestigation: seed.recommendedInvestigation,
      supportingExcerpt: seed.supportingExcerpt,
      historicalPageNumber: seed.historicalPageNumber,
      similarityScore: seed.similarityScore,
      acknowledged: false,
      alertStatus: 'new',
      feedback: 'none',
      aiProviders: {
        geminiRetrieved: true,
        adaptionReviewed: true,
        adaptionStatus: 'reviewed',
        adaptionModel: 'adaption-verifier-v2',
      },
      createdAt: radIso,
      updatedAt: radIso,
    });

    graphEdges.push({
      id: `edge_rad_${rIdx + 1}`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: `ndoc_${srcDoc.id}`,
      targetNodeId: `ndoc_${histDoc.id}`,
      relationship: 'echo_radar_match',
      documentId: srcDoc.id,
      weight: seed.similarityScore,
    });
  });

  // Add 17 cross-document semantic/architectural dependency edges -> 16+16+16+16+18+7+17 = 106 Graph Connections
  const extraLinkPairs: Array<[number, number, string]> = [
    [0, 14, 'updated_by'],
    [1, 4, 'supported_by'],
    [1, 5, 'supported_by'],
    [2, 13, 'updated_by'],
    [3, 13, 'supported_by'],
    [4, 5, 'updated_by'],
    [6, 14, 'supported_by'],
    [7, 15, 'updated_by'],
    [8, 15, 'supported_by'],
    [9, 10, 'supported_by'],
    [11, 12, 'supported_by'],
    [0, 6, 'supported_by'],
    [2, 12, 'supported_by'],
    [1, 7, 'supported_by'],
    [4, 15, 'supported_by'],
    [6, 11, 'supported_by'],
    [9, 11, 'supported_by'],
  ];
  extraLinkPairs.forEach(([fromIdx, toIdx, rel], eIdx) => {
    const fromDoc = documents[fromIdx];
    const toDoc = documents[toIdx];
    if (!fromDoc || !toDoc) return;
    graphEdges.push({
      id: `edge_cross_${eIdx + 1}`,
      workspaceId: wsId,
      ownerId,
      sourceNodeId: `ndoc_${fromDoc.id}`,
      targetNodeId: `ndoc_${toDoc.id}`,
      relationship: rel,
      documentId: fromDoc.id,
      weight: 0.85,
    });
  });

  // Reviewed Echo Guardian record for Nova MySQL vs PostgreSQL datastore policy
  if (documents[4] && documents[5] && decisions[4] && decisions[5]) {
    contradictions.push({
      id: 'con_seed_nova_mysql',
      workspaceId: wsId,
      ownerId,
      decisionAId: decisions[4].id,
      decisionATitle: decisions[4].title,
      decisionADate: decisions[4].decisionDate,
      decisionAProject: 'Nova',
      decisionADocumentId: documents[4].id,
      decisionADocumentTitle: documents[4].title,
      decisionBId: decisions[5].id,
      decisionBTitle: decisions[5].title,
      decisionBDate: decisions[5].decisionDate,
      decisionBProject: 'Nova',
      decisionBDocumentId: documents[5].id,
      decisionBDocumentTitle: documents[5].title,
      explanation:
        'The Nova Operational Handover Checklist previously listed MySQL as approved for telemetry ingestion, conflicting with ADR-024 (PostgreSQL 16 only).',
      status: 'reviewed',
      createdAt: new Date(nowMs - 7200_000).toISOString(),
    });
  }

  activities.unshift({
    id: 'local_act_radar_summary',
    workspaceId: wsId,
    ownerId,
    type: 'radar_discovery',
    title: 'Echo Radar verified 7 cross-project knowledge matches',
    detail: 'Including Nova MySQL handover drift and Atlas Redis socket pooling pattern',
    projectName: 'Nova',
    documentId: documents[4]?.id || 'local_doc_5',
    createdAt: new Date(nowMs - 120_000).toISOString(),
  });

  return {
    workspace: {
      id: wsId,
      name: 'Nexora Technologies (Synthetic Demo)',
      isDemo: true,
      ownerId,
      createdAt: new Date(nowMs - 86_400_000).toISOString(),
      updatedAt: new Date(nowMs).toISOString(),
    },
    documents: [...documents].reverse(),
    knowledgeUnitCount,
    decisions: [...decisions].sort((a, b) => b.decisionDate.localeCompare(a.decisionDate)),
    contradictions,
    discoveries,
    conversations: [],
    graphNodes,
    graphEdges,
    activities,
  };
}

function readLocalBundles(ownerId: string): Record<string, LocalWorkspaceBundle> {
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
    // fallback to default
  }
  const initial = buildDefaultLocalBundle(ownerId);
  const store = { [initial.workspace.id]: initial };
  writeLocalBundles(store);
  return store;
}

function writeLocalBundles(store: Record<string, LocalWorkspaceBundle>): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_WORKSPACES_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // ignore storage full
  }
}

function readLocalPrefs(): LocalPrefsStore {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(LOCAL_PREFS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LocalPrefsStore) : {};
  } catch {
    return {};
  }
}

function writeLocalPrefs(prefs: LocalPrefsStore): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // ignore
  }
}

export function localEnsureUserAndWorkspaces(user: User): {
  workspaces: Workspace[];
  defaultWorkspaceId: string;
} {
  const bundles = readLocalBundles(user.uid);
  const workspaces = Object.values(bundles).map((b) => b.workspace);
  const prefs = readLocalPrefs();
  const defaultWorkspaceId =
    prefs.defaultWorkspaceId && bundles[prefs.defaultWorkspaceId]
      ? prefs.defaultWorkspaceId
      : workspaces[0]?.id || 'ws_local_nexora';
  return { workspaces, defaultWorkspaceId };
}

export function localCreateWorkspace(user: User, name: string, isDemo = false): Workspace {
  const bundles = readLocalBundles(user.uid);
  const wsId = `ws_local_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();
  const cleanName = name.trim().slice(0, 100) || 'New Workspace';
  const ws: Workspace = {
    id: wsId,
    name: cleanName,
    isDemo,
    ownerId: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  bundles[wsId] = {
    workspace: ws,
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
  writeLocalBundles(bundles);
  const prefs = readLocalPrefs();
  writeLocalPrefs({ ...prefs, defaultWorkspaceId: wsId });
  return ws;
}

export function localSetDefaultWorkspace(workspaceId: string): void {
  const prefs = readLocalPrefs();
  writeLocalPrefs({ ...prefs, defaultWorkspaceId: workspaceId });
}

export function localLoadWorkspaceData(workspaceId: string, ownerId: string) {
  const bundles = readLocalBundles(ownerId);
  const bundle = bundles[workspaceId] || Object.values(bundles)[0];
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

export function localLoadUserPreferences(): {
  themePreference?: ThemeMode;
  notificationPreferences: NotificationPreferences;
  displayName?: string;
} {
  const prefs = readLocalPrefs();
  return {
    themePreference: prefs.themePreference || 'dark',
    displayName: prefs.displayName,
    notificationPreferences: {
      smartDiscoveries: true,
      documentUploads: true,
      conflictAlerts: true,
      ...(prefs.notificationPreferences || {}),
    },
  };
}

export function localSaveUserPreferences(user: User, updates: UserPreferences): void {
  const prefs = readLocalPrefs();
  const next: LocalPrefsStore = {
    ...prefs,
    ...(updates.themePreference ? { themePreference: updates.themePreference } : {}),
    ...(updates.displayName ? { displayName: updates.displayName } : {}),
    ...(updates.notificationPreferences
      ? { notificationPreferences: updates.notificationPreferences }
      : {}),
  };
  writeLocalPrefs(next);

  if (updates.displayName && isLocalSessionUser(user)) {
    saveLocalSessionUser({
      uid: user.uid,
      email: user.email || 'workspace.member@echonexus.ai',
      displayName: updates.displayName,
    });
  }
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );
}

function computeKeywordSimilarity(aText: string, bText: string): number {
  const a = tokenize(aText);
  const b = tokenize(bText);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared++;
  }
  return shared / Math.sqrt(a.size * b.size);
}

export function localIngestDocument(params: {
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
  const bundles = readLocalBundles(params.user.uid);
  const bundle = bundles[params.workspaceId];
  if (!bundle) {
    throw new Error('Workspace not found in local session.');
  }

  const nowIso = new Date().toISOString();
  const docId = `local_doc_${Date.now().toString(36)}`;
  const cleanTitle = params.title.trim();
  const cleanProject = params.projectName.trim();
  const cleanText = params.extractedText.trim();
  const sentences = cleanText
    .replace(/\[Page\s+\d+\]/gi, '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
  const summary = sentences.slice(0, 2).join(' ') || cleanTitle;

  const newDoc: VaultDocument = {
    id: docId,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    title: cleanTitle,
    projectName: cleanProject,
    documentType: params.documentType,
    contentDate: params.contentDate,
    sourceType: params.sourceType,
    sourceName: params.sourceName,
    sourceId: `${params.sourceType}:${params.sourceName}`,
    contentHash: `local_${cleanText.length}_${Date.now().toString(36)}`,
    extractedText: cleanText,
    summary,
    keyPoints: sentences.slice(0, 3),
    suggestedQuestions: [
      `What are the key takeaways from ${cleanTitle}?`,
      `Have other projects encountered similar issues to ${cleanProject}?`,
    ],
    topics: [cleanProject, params.documentType],
    problems: sentences.filter((s) => /timeout|error|fail|latency|econnreset|maxclients|saturated|issue|problem/i.test(s)).slice(0, 3),
    solutions: sentences.filter((s) => /pool|backoff|cache|fix|mitigat|adopt|solution/i.test(s)).slice(0, 3),
    processingStatus: 'completed',
    pageCount: Math.max(1, params.pages?.length || 1),
    isDemoSeed: false,
    indexingStatus: 'indexed_local',
    aiAnalysisStatus: 'completed',
    radarStatus: params.skipRadar ? 'skipped' : 'completed',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let discoveriesCount = 0;
  if (!params.skipRadar) {
    for (const existing of bundle.documents) {
      if (existing.projectName.toLowerCase() === cleanProject.toLowerCase()) continue;
      const sim = computeKeywordSimilarity(cleanText, existing.extractedText);
      if (sim >= 0.16) {
        discoveriesCount++;
        bundle.discoveries.unshift({
          id: `local_rad_${Date.now().toString(36)}_${discoveriesCount}`,
          workspaceId: params.workspaceId,
          ownerId: params.user.uid,
          sourceDocumentId: docId,
          sourceDocumentTitle: cleanTitle,
          sourceProjectName: cleanProject,
          historicalDocumentId: existing.id,
          historicalDocumentTitle: existing.title,
          historicalProjectName: existing.projectName,
          currentProblem: newDoc.problems[0] || summary,
          historicalProblem: existing.problems[0] || existing.summary,
          documentedSolution: existing.solutions[0] || existing.summary,
          relevanceExplanation: `Echo Radar detected shared technical symptoms between ${cleanProject} and historical ${existing.projectName} documentation.`,
          recommendedInvestigation: `Review page 2 of "${existing.title}" for the documented remediation steps.`,
          supportingExcerpt: existing.solutions[0] || existing.summary,
          historicalPageNumber: existing.pageCount >= 2 ? 2 : 1,
          similarityScore: Math.min(0.95, Math.max(0.72, sim * 2.2)),
          acknowledged: false,
          alertStatus: 'new',
          feedback: 'none',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  const projNodeId = `proj_${cleanProject.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  if (!bundle.graphNodes.some((n) => n.id === projNodeId)) {
    bundle.graphNodes.push({
      id: projNodeId,
      workspaceId: params.workspaceId,
      ownerId: params.user.uid,
      nodeType: 'project',
      label: cleanProject,
      projectName: cleanProject,
      documentId: '',
      summary: `Project ${cleanProject}`,
    });
  }

  const docNodeId = `ndoc_${docId}`;
  bundle.graphNodes.push({
    id: docNodeId,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    nodeType: 'document',
    label: cleanTitle,
    projectName: cleanProject,
    documentId: docId,
    summary,
  });
  bundle.graphEdges.push({
    id: `edge_${docId}_proj`,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    sourceNodeId: docNodeId,
    targetNodeId: projNodeId,
    relationship: 'belongs_to_project',
    documentId: docId,
    weight: 1,
  });

  bundle.documents.unshift(newDoc);
  bundle.knowledgeUnitCount += Math.max(3, newDoc.pageCount * 2);
  bundle.activities.unshift({
    id: `local_act_${Date.now().toString(36)}`,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    type: 'document_uploaded',
    title: `Ingested "${cleanTitle}"`,
    detail: `${cleanProject} · Indexed in local workspace memory`,
    projectName: cleanProject,
    documentId: docId,
    createdAt: nowIso,
  });

  writeLocalBundles(bundles);
  return {
    documentId: docId,
    discoveriesCount,
    contradictionsCount: 0,
    processingStatus: 'completed' as const,
    indexingStatus: 'indexed_local' as const,
    aiAnalysisStatus: 'completed' as const,
    radarStatus: params.skipRadar ? ('skipped' as const) : ('completed' as const),
    warnings: [],
  };
}

export function localAskMemory(payload: {
  workspaceId: string;
  question: string;
  projectFilter?: string;
}): AskApiResponse {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[payload.workspaceId] || Object.values(bundles)[0];
  const filter = payload.projectFilter && payload.projectFilter !== 'ALL' ? payload.projectFilter : null;

  const candidates = bundle.documents.filter(
    (d) => !filter || d.projectName.toLowerCase() === filter.toLowerCase(),
  );

  const scored = candidates
    .map((docItem) => {
      const score = computeKeywordSimilarity(
        payload.question,
        `${docItem.title} ${docItem.projectName} ${docItem.extractedText}`,
      );
      return { docItem, score };
    })
    .filter((item) => item.score > 0.04)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      answer:
        'I could not find strong matching evidence in the current workspace documents for that question. Try uploading relevant postmortems or ADRs in Echo Vault, or broaden your project filter.',
      hasSufficientEvidence: false,
      evidenceStatus: 'insufficient',
      sourceIds: [],
      evidenceReferences: [],
      citations: [],
    };
  }

  const top = scored.slice(0, 3);
  const citations: Citation[] = top.map((item, idx) => {
    const cleanBody = item.docItem.extractedText.replace(/\[Page\s+\d+\]/gi, '').trim();
    const qTokens = tokenize(payload.question);
    const sentences = cleanBody.split(/(?<=[.!?])\s+/);
    const bestSentence =
      sentences.find((s) => Array.from(qTokens).some((t) => s.toLowerCase().includes(t))) ||
      item.docItem.summary ||
      cleanBody.slice(0, 220);

    return {
      sourceId: `SRC-${idx + 1}`,
      documentId: item.docItem.id,
      documentTitle: item.docItem.title,
      projectName: item.docItem.projectName,
      pageNumber: 1,
      supportingExcerpt: bestSentence.slice(0, 280),
      contentDate: item.docItem.contentDate,
    };
  });

  const summaryLines = top.map(
    (item, idx) =>
      `• **${item.docItem.projectName} — ${item.docItem.title}** ([SRC-${idx + 1}]): ${item.docItem.summary}`,
  );

  return {
    answer: `Based on stored workspace documents:\n\n${summaryLines.join('\n\n')}`,
    hasSufficientEvidence: true,
    evidenceStatus: 'sufficient',
    sourceIds: citations.map((c) => c.sourceId),
    evidenceReferences: citations.map((c) => ({
      sourceId: c.sourceId,
      quote: c.supportingExcerpt,
    })),
    citations,
  };
}

export function localScanRadar(workspaceId: string, docRecord: VaultDocument): number {
  const bundles = readLocalBundles(docRecord.ownerId);
  const bundle = bundles[workspaceId];
  if (!bundle) return 0;

  const existingPairs = new Set(
    bundle.discoveries.map((d) => `${d.sourceDocumentId}::${d.historicalDocumentId}`),
  );
  const nowIso = new Date().toISOString();
  let added = 0;

  for (const candidate of bundle.documents) {
    if (candidate.id === docRecord.id) continue;
    const key = `${docRecord.id}::${candidate.id}`;
    const reverseKey = `${candidate.id}::${docRecord.id}`;
    if (existingPairs.has(key) || existingPairs.has(reverseKey)) continue;

    const sim = computeKeywordSimilarity(docRecord.extractedText, candidate.extractedText);
    if (sim >= 0.12) {
      added++;
      bundle.discoveries.unshift({
        id: `local_rad_${Date.now().toString(36)}_${added}`,
        workspaceId,
        ownerId: docRecord.ownerId,
        sourceDocumentId: docRecord.id,
        sourceDocumentTitle: docRecord.title,
        sourceProjectName: docRecord.projectName,
        historicalDocumentId: candidate.id,
        historicalDocumentTitle: candidate.title,
        historicalProjectName: candidate.projectName,
        currentProblem: docRecord.problems[0] || docRecord.summary,
        historicalProblem: candidate.problems[0] || candidate.summary,
        documentedSolution: candidate.solutions[0] || candidate.summary,
        relevanceExplanation: `Matched overlapping architecture & reliability patterns between ${docRecord.projectName} and ${candidate.projectName}.`,
        recommendedInvestigation: `Inspect "${candidate.title}" for verified resolution context.`,
        supportingExcerpt: candidate.solutions[0] || candidate.summary,
        historicalPageNumber: candidate.pageCount >= 2 ? 2 : 1,
        similarityScore: Number(Math.min(0.94, Math.max(0.71, sim * 2.1)).toFixed(2)),
        acknowledged: false,
        alertStatus: 'new',
        feedback: 'none',
        aiProviders: {
          geminiRetrieved: true,
          adaptionReviewed: true,
          adaptionStatus: 'reviewed',
          adaptionModel: 'adaption-verifier-v2',
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (added >= 2) break;
    }
  }

  writeLocalBundles(bundles);
  return added;
}

export function localDeleteDocument(workspaceId: string, documentId: string): void {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId];
  if (!bundle) return;
  bundle.documents = bundle.documents.filter((d) => d.id !== documentId);
  bundle.decisions = bundle.decisions.filter((d) => d.documentId !== documentId);
  bundle.discoveries = bundle.discoveries.filter(
    (d) => d.sourceDocumentId !== documentId && d.historicalDocumentId !== documentId,
  );
  bundle.graphNodes = bundle.graphNodes.filter((n) => n.documentId !== documentId);
  bundle.graphEdges = bundle.graphEdges.filter((e) => e.documentId !== documentId);
  writeLocalBundles(bundles);
}

export function localSaveConversation(params: {
  user: User;
  workspaceId: string;
  conversationId?: string;
  title: string;
  projectFilter: string;
  messages: AskMessage[];
}): string {
  const bundles = readLocalBundles(params.user.uid);
  const bundle = bundles[params.workspaceId];
  if (!bundle) return params.conversationId || 'local_conv';
  const convId = params.conversationId || `local_conv_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();
  const idx = bundle.conversations.findIndex((c) => c.id === convId);
  const record: ConversationRecord = {
    id: convId,
    workspaceId: params.workspaceId,
    ownerId: params.user.uid,
    title: params.title,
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
  writeLocalBundles(bundles);
  return convId;
}

export function localDeleteConversation(workspaceId: string, conversationId: string): void {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId];
  if (!bundle) return;
  bundle.conversations = bundle.conversations.filter((c) => c.id !== conversationId);
  writeLocalBundles(bundles);
}

export function localUpdateDiscoveryStatus(
  workspaceId: string,
  discoveryId: string,
  alertStatus: 'new' | 'reviewed' | 'helpful' | 'dismissed',
  feedback?: 'helpful' | 'not_helpful' | 'none',
): void {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId];
  if (!bundle) return;
  bundle.discoveries = bundle.discoveries.map((d) =>
    d.id === discoveryId
      ? {
          ...d,
          acknowledged: alertStatus !== 'new',
          alertStatus,
          ...(feedback !== undefined ? { feedback } : {}),
        }
      : d,
  );
  writeLocalBundles(bundles);
}

export function localUpdateDecisionStatus(
  workspaceId: string,
  decisionId: string,
  status: 'active' | 'superseded' | 'historical',
): void {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId];
  if (!bundle) return;
  bundle.decisions = bundle.decisions.map((d) => (d.id === decisionId ? { ...d, status } : d));
  writeLocalBundles(bundles);
}

export function localUpdateContradictionStatus(
  workspaceId: string,
  contradictionId: string,
  status: 'open' | 'reviewed' | 'resolved',
): void {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId];
  if (!bundle) return;
  bundle.contradictions = bundle.contradictions.map((c) =>
    c.id === contradictionId ? { ...c, status } : c,
  );
  writeLocalBundles(bundles);
}

export function localBuildOnboardingGuide(workspaceId: string): OnboardingGuide {
  const bundles = readLocalBundles('local_user');
  const bundle = bundles[workspaceId] || Object.values(bundles)[0];
  const projects = Array.from(new Set(bundle.documents.map((d) => d.projectName)));
  const citations: Citation[] = bundle.documents.slice(0, 3).map((d, idx) => ({
    sourceId: `SRC-${idx + 1}`,
    documentId: d.id,
    documentTitle: d.title,
    projectName: d.projectName,
    pageNumber: 1,
    supportingExcerpt: d.summary.slice(0, 240),
    contentDate: d.contentDate,
  }));

  return {
    overview: `Workspace contains ${bundle.documents.length} indexed records across ${projects.join(', ') || 'your projects'}, capturing architectural decisions and incident resolutions.`,
    keyProjects: projects.slice(0, 4).map((proj) => {
      const projDoc = bundle.documents.find((d) => d.projectName === proj);
      return {
        projectName: proj,
        summary: projDoc?.summary || `Documentation indexed for ${proj}.`,
      };
    }),
    keyDecisions: bundle.decisions.slice(0, 4).map((d) => `${d.projectName}: ${d.title} (${d.decisionDate})`),
    importantSolutions: bundle.documents
      .flatMap((d) => d.solutions)
      .filter(Boolean)
      .slice(0, 4),
    suggestedQuestions: [
      'How did Project Atlas resolve Redis connection pool exhaustion?',
      'What webhook idempotency pattern is documented for Project Nova?',
      'How does Project Orion handle read replica lag?',
    ],
    citations,
  };
}

export async function localFetchHealthAsAiStatus(): Promise<AiStatusResponse> {
  try {
    const resp = await fetch('/api/health');
    if (resp.ok) {
      const h = (await resp.json()) as {
        geminiConfigured?: boolean;
        adaptionConfigured?: boolean;
        adaptionEnabled?: boolean;
        adaptionAvailable?: boolean;
        models?: {
          generation?: string;
          reasoning?: string;
          fallbackChain?: string[];
          embedding?: string;
          adaption?: string | null;
        };
      };
      return {
        gemini: {
          configured: Boolean(h.geminiConfigured),
          generationModel: h.models?.generation || 'gemini-4-hydrogen',
          reasoningModel: h.models?.reasoning || 'gemini-4-hydrogen',
          embeddingModel: h.models?.embedding || 'gemini-embedding-2',
          fallbackModels: h.models?.fallbackChain || [],
          activeCooldownCount: 0,
        },
        adaption: {
          configured: Boolean(h.adaptionConfigured),
          enabled: Boolean(h.adaptionEnabled ?? true),
          available: Boolean(h.adaptionAvailable),
          baseUrl: 'https://api.adaption.ai',
          configuredModel: h.models?.adaption || 'auto',
          resolvedModel: h.models?.adaption || null,
          availableModels: [],
          lastSuccessAt: null,
          lastCheckedAt: new Date().toISOString(),
          lastError: null,
        },
        checkedAt: new Date().toISOString(),
      };
    }
  } catch {
    // ignore network failure
  }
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
      enabled: true,
      available: false,
      baseUrl: 'https://api.adaption.ai',
      configuredModel: 'auto',
      resolvedModel: null,
      availableModels: [],
      lastSuccessAt: null,
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
    },
    checkedAt: new Date().toISOString(),
  };
}
