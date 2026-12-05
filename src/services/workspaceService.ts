import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
  withFirestoreRetry,
} from '../lib/firebase.ts';
import type {
  ActivityEvent,
  AiAnalysisStatus,
  AskMessage,
  ConversationRecord,
  DecisionContradiction,
  DecisionRecord,
  DocumentType,
  GraphEdgeRecord,
  GraphNodeRecord,
  IndexingStatus,
  NotificationPreferences,
  ProcessingStatus,
  RadarDiscovery,
  RadarScanStatus,
  SourceType,
  ThemeMode,
  UserPreferences,
  VaultDocument,
  Workspace,
} from '../types/echo.ts';
import { NEXORA_HISTORICAL_DOCUMENTS } from '../lib/demoData.ts';
import {
  bootstrapWorkspaceRestApi,
  commitWorkspaceBatchRestApi,
  createWorkspaceRestApi,
  deleteConversationRestApi,
  deleteDocumentArtifactsRestApi,
  fetchConnectionsApi,
  fetchDashboardApi,
  fetchDecisionsApi,
  fetchRadarApi,
  fetchUserPreferencesRestApi,
  fetchWorkspaceCollectionsRestApi,
  processDocumentUploadApi,
  saveConversationRestApi,
  saveUserPreferencesRestApi,
  scanRadarApi,
  setDefaultWorkspaceRestApi,
  type AnalyzeUploadApiResponse,
  type ClientRestBatchOp,
} from './apiService.ts';
import {
  isLocalSessionUser,
  isLocalWorkspaceId,
  localCreateWorkspace,
  localDeleteConversation,
  localDeleteDocument,
  localEnsureUserAndWorkspaces,
  localIngestDocument,
  localLoadUserPreferences,
  localLoadWorkspaceData,
  localSaveConversation,
  localSaveUserPreferences,
  localScanRadar,
  localSetDefaultWorkspace,
  localUpdateContradictionStatus,
  localUpdateDecisionStatus,
  localUpdateDiscoveryStatus,
} from '../lib/localFallback.ts';

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

function slugId(prefix: string, label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${prefix}_${slug || 'item'}`;
}

export async function computeClientContentHash(text: string): Promise<string> {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${Math.abs(hash).toString(16)}_${normalized.length}`;
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((item) => String(item ?? '').trim()).filter(Boolean);
}

export function normalizeVaultDocument(docItem: VaultDocument): VaultDocument {
  return {
    ...docItem,
    title: String(docItem.title || 'Untitled Document'),
    projectName: String(docItem.projectName || 'General'),
    description: typeof docItem.description === 'string' ? docItem.description : '',
    summary: typeof docItem.summary === 'string' ? docItem.summary : '',
    keyPoints: normalizeStringArray(docItem.keyPoints),
    suggestedQuestions: normalizeStringArray(docItem.suggestedQuestions),
    extractedText: typeof docItem.extractedText === 'string' ? docItem.extractedText : '',
    topics: normalizeStringArray(docItem.topics),
    problems: normalizeStringArray(docItem.problems),
    solutions: normalizeStringArray(docItem.solutions),
    pageCount: Math.max(1, Number(docItem.pageCount || 1)),
  };
}

function normalizeAnalysisPayload(
  raw: AnalyzeUploadApiResponse['analysis'] | undefined | null,
  fallbackDate: string,
): AnalyzeUploadApiResponse['analysis'] {
  const obj = raw && typeof raw === 'object' ? raw : ({} as Partial<AnalyzeUploadApiResponse['analysis']>);
  return {
    summary: typeof obj.summary === 'string' ? obj.summary : '',
    keyPoints: normalizeStringArray(obj.keyPoints),
    suggestedQuestions: normalizeStringArray(obj.suggestedQuestions),
    topics: normalizeStringArray(obj.topics),
    problems: normalizeStringArray(obj.problems),
    solutions: normalizeStringArray(obj.solutions),
    decisions: Array.isArray(obj.decisions)
      ? obj.decisions
          .filter((d) => d && typeof d === 'object')
          .map((d) => ({
            title: String(d.title || 'Decision').trim() || 'Decision',
            decisionDate: String(d.decisionDate || fallbackDate).trim() || fallbackDate,
            reasoning: String(d.reasoning || '').trim(),
            excerpt: String(d.excerpt || '').trim(),
          }))
      : [],
  };
}

async function commitOperationsInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  contextPath: string,
  restFallback?: {
    user: User;
    workspaceId: string;
    restOps: ClientRestBatchOp[];
  },
): Promise<void> {
  const chunkSize = 380;
  for (let i = 0; i < ops.length; i += chunkSize) {
    try {
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        const slice = ops.slice(i, i + chunkSize);
        for (const op of slice) {
          op(batch);
        }
        await batch.commit();
      });
    } catch (error) {
      if (restFallback && isOfflineFirestoreError(error)) {
        const remainingRestOps = restFallback.restOps.slice(i);
        if (remainingRestOps.length > 0) {
          await commitWorkspaceBatchRestApi(
            restFallback.user,
            restFallback.workspaceId,
            remainingRestOps,
          );
        }
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, contextPath);
    }
  }
}

export async function ensureUserAndWorkspaces(user: User): Promise<{
  workspaces: Workspace[];
  defaultWorkspaceId: string;
}> {
  if (isLocalSessionUser(user)) {
    return localEnsureUserAndWorkspaces(user);
  }
  const userPath = `users/${user.uid}`;
  let defaultWorkspaceId = '';

  let userSnap;
  try {
    userSnap = await withFirestoreRetry(() => getDoc(doc(db, 'users', user.uid)));
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return bootstrapWorkspaceRestApi(user);
    }
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (userSnap.exists()) {
    defaultWorkspaceId = String(userSnap.data().defaultWorkspaceId || '');
  } else {
    defaultWorkspaceId = `ws_${user.uid.slice(0, 16)}_primary`;
    try {
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        batch.set(doc(db, 'workspaces', defaultWorkspaceId), {
          name: 'Organization Memory',
          isDemo: false,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, `workspaces/${defaultWorkspaceId}/members`, user.uid), {
          uid: user.uid,
          displayName: (user.displayName || user.email || 'Member').slice(0, 120),
          role: 'owner',
          joinedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', user.uid), {
          uid: user.uid,
          email: (user.email || 'user@example.com').slice(0, 254),
          displayName: (user.displayName || 'Workspace Member').slice(0, 120),
          defaultWorkspaceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      });
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        return bootstrapWorkspaceRestApi(user);
      }
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  }

  let workspaces: Workspace[] = [];
  try {
    const q = query(
      collection(db, 'workspaces'),
      where('ownerId', '==', user.uid),
      limit(25),
    );
    const snap = await withFirestoreRetry(() => getDocs(q));
    workspaces = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Workspace, 'id'>),
    }));
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return bootstrapWorkspaceRestApi(user);
    }
    handleFirestoreError(error, OperationType.LIST, 'workspaces');
  }

  if (workspaces.length > 0 && !workspaces.some((w) => w.id === defaultWorkspaceId)) {
    defaultWorkspaceId = workspaces[0].id;
  }

  return { workspaces, defaultWorkspaceId };
}

export async function createWorkspace(
  user: User,
  name: string,
  isDemo = false,
): Promise<Workspace> {
  if (isLocalSessionUser(user)) {
    return localCreateWorkspace(user, name, isDemo);
  }
  const wsId = createId('ws');
  const cleanName = name.trim().slice(0, 100) || 'New Workspace';

  try {
    await withFirestoreRetry(async () => {
      const batch = writeBatch(db);
      batch.set(doc(db, 'workspaces', wsId), {
        name: cleanName,
        isDemo,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `workspaces/${wsId}/members`, user.uid), {
        uid: user.uid,
        displayName: (user.displayName || user.email || 'Owner').slice(0, 120),
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid), {
        defaultWorkspaceId: wsId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    });
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return createWorkspaceRestApi(user, { workspaceId: wsId, name: cleanName, isDemo });
    }
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${wsId}`);
  }

  return {
    id: wsId,
    name: cleanName,
    isDemo,
    ownerId: user.uid,
  };
}

export async function setDefaultWorkspace(
  uid: string,
  workspaceId: string,
  user?: User,
): Promise<void> {
  if ((user && isLocalSessionUser(user)) || isLocalWorkspaceId(workspaceId) || uid.startsWith('local_')) {
    localSetDefaultWorkspace(workspaceId);
    return;
  }
  try {
    await withFirestoreRetry(() =>
      updateDoc(doc(db, 'users', uid), {
        defaultWorkspaceId: workspaceId,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    if (user && isOfflineFirestoreError(error)) {
      await setDefaultWorkspaceRestApi(user, workspaceId);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export interface WorkspaceSnapshotData {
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

export async function loadWorkspaceData(
  workspaceId: string,
  user?: User,
): Promise<WorkspaceSnapshotData> {
  if ((user && isLocalSessionUser(user)) || isLocalWorkspaceId(workspaceId)) {
    return localLoadWorkspaceData(workspaceId, user?.uid || 'local_user');
  }
  try {
    const toMillis = (val: unknown): number => {
      if (typeof val === 'string') {
        const parsed = Date.parse(val);
        return Number.isNaN(parsed) ? 0 : parsed;
      }
      if (
        val &&
        typeof val === 'object' &&
        'toMillis' in val &&
        typeof (val as { toMillis: () => number }).toMillis === 'function'
      ) {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    if (user) {
      const clientCollectionsPromise = withFirestoreRetry(async () => {
        const [docsSnap, convSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, `workspaces/${workspaceId}/documents`),
              where('workspaceId', '==', workspaceId),
              limit(120),
            ),
          ),
          getDocs(
            query(
              collection(db, `workspaces/${workspaceId}/conversations`),
              where('workspaceId', '==', workspaceId),
              limit(40),
            ),
          ),
        ]);
        return {
          documents: docsSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VaultDocument, 'id'>),
          })),
          conversations: convSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ConversationRecord, 'id'>),
          })),
        };
      }).catch((err) => {
        if (isOfflineFirestoreError(err)) {
          return fetchWorkspaceCollectionsRestApi(user, workspaceId);
        }
        throw err;
      });

      const [collectionsData, dashRes, radarRes, decRes, connRes] = await Promise.all([
        clientCollectionsPromise,
        fetchDashboardApi(user, workspaceId),
        fetchRadarApi(user, workspaceId),
        fetchDecisionsApi(user, workspaceId),
        fetchConnectionsApi(user, workspaceId),
      ]);

      const documents = [...collectionsData.documents]
        .map((d) => normalizeVaultDocument(d))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

      const conversations = [...collectionsData.conversations].sort(
        (a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt),
      );

      return {
        documents,
        knowledgeUnitCount: dashRes.counts.knowledgeUnits,
        decisions: [...decRes.decisions].sort((a, b) => b.decisionDate.localeCompare(a.decisionDate)),
        contradictions: [...(decRes.contradictions || [])].sort(
          (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
        ),
        discoveries: [...radarRes.discoveries].sort(
          (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
        ),
        conversations,
        graphNodes: connRes.nodes,
        graphEdges: connRes.edges,
        activities: [...dashRes.recentActivities].sort(
          (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
        ),
      };
    }

    const [docsSnap, unitsSnap, decSnap, contraSnap, discSnap, convSnap, nodesSnap, edgesSnap, actSnap] =
      await Promise.all([
        getDocs(query(collection(db, `workspaces/${workspaceId}/documents`), where('workspaceId', '==', workspaceId), limit(120))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/knowledgeUnits`), where('workspaceId', '==', workspaceId), limit(400))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/decisions`), where('workspaceId', '==', workspaceId), limit(150))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/contradictions`), where('workspaceId', '==', workspaceId), limit(100))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/discoveries`), where('workspaceId', '==', workspaceId), limit(100))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/conversations`), where('workspaceId', '==', workspaceId), limit(40))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/graphNodes`), where('workspaceId', '==', workspaceId), limit(250))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/graphEdges`), where('workspaceId', '==', workspaceId), limit(400))),
        getDocs(query(collection(db, `workspaces/${workspaceId}/activities`), where('workspaceId', '==', workspaceId), limit(60))),
      ]);

    const documents = docsSnap.docs
      .map((d) => normalizeVaultDocument({ id: d.id, ...(d.data() as Omit<VaultDocument, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const decisions = decSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DecisionRecord, 'id'>) }))
      .sort((a, b) => b.decisionDate.localeCompare(a.decisionDate));

    const contradictions = contraSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DecisionContradiction, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const discoveries = discSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<RadarDiscovery, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const conversations = convSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));

    const graphNodes = nodesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GraphNodeRecord, 'id'>),
    }));

    const graphEdges = edgesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GraphEdgeRecord, 'id'>),
    }));

    const activities = actSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityEvent, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    return {
      documents,
      knowledgeUnitCount: unitsSnap.size,
      decisions,
      contradictions,
      discoveries,
      conversations,
      graphNodes,
      graphEdges,
      activities,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}`);
  }
}

export interface IngestInput {
  user: User;
  workspaceId: string;
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  sourceType: SourceType;
  sourceName: string;
  sourceId?: string;
  description?: string;
  allowDuplicate?: boolean;
  reuseDocumentId?: string;
  extractedText: string;
  pages?: Array<{ pageNumber: number; text: string }>;
  isDemoSeed?: boolean;
  skipRadar?: boolean;
}

export interface IngestResult {
  documentId: string;
  discoveriesCount: number;
  contradictionsCount: number;
  processingStatus: ProcessingStatus;
  indexingStatus: IndexingStatus;
  aiAnalysisStatus: AiAnalysisStatus;
  radarStatus: RadarScanStatus;
  warnings: string[];
}

async function listExistingWorkspaceDocsWithFallback(
  user: User,
  workspaceId: string,
): Promise<VaultDocument[]> {
  try {
    const existingSnap = await withFirestoreRetry(() =>
      getDocs(
        query(
          collection(db, `workspaces/${workspaceId}/documents`),
          where('workspaceId', '==', workspaceId),
          limit(150),
        ),
      ),
    );
    return existingSnap.docs.map((d) =>
      normalizeVaultDocument({ id: d.id, ...(d.data() as Omit<VaultDocument, 'id'>) }),
    );
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      const collections = await fetchWorkspaceCollectionsRestApi(user, workspaceId);
      return collections.documents.map((d) => normalizeVaultDocument(d));
    }
    return [];
  }
}

async function cleanupDocumentArtifactsOnly(
  user: User,
  workspaceId: string,
  documentId: string,
): Promise<void> {
  try {
    const [unitsDocs, decDocs, contraDocs, discDocs, nodesDocs, edgesDocs] = await Promise.all([
      listAllWorkspaceDocs(workspaceId, 'knowledgeUnits'),
      listAllWorkspaceDocs(workspaceId, 'decisions'),
      listAllWorkspaceDocs(workspaceId, 'contradictions'),
      listAllWorkspaceDocs(workspaceId, 'discoveries'),
      listAllWorkspaceDocs(workspaceId, 'graphNodes'),
      listAllWorkspaceDocs(workspaceId, 'graphEdges'),
    ]);

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const restOps: ClientRestBatchOp[] = [];

    const addDelete = (subcol: string, dId: string, ref: ReturnType<typeof doc>) => {
      ops.push((batch) => batch.delete(ref));
      restOps.push({ type: 'delete', collectionPath: subcol, docId: dId });
    };

    for (const d of unitsDocs) {
      if (d.data().documentId === documentId) addDelete('knowledgeUnits', d.ref.id, d.ref);
    }
    for (const d of decDocs) {
      if (d.data().documentId === documentId) addDelete('decisions', d.ref.id, d.ref);
    }
    for (const d of contraDocs) {
      const val = d.data();
      if (val.decisionADocumentId === documentId || val.decisionBDocumentId === documentId) {
        addDelete('contradictions', d.ref.id, d.ref);
      }
    }
    for (const d of discDocs) {
      const val = d.data();
      if (val.sourceDocumentId === documentId || val.historicalDocumentId === documentId) {
        addDelete('discoveries', d.ref.id, d.ref);
      }
    }
    for (const d of nodesDocs) {
      if (d.data().documentId === documentId) addDelete('graphNodes', d.ref.id, d.ref);
    }
    for (const d of edgesDocs) {
      if (d.data().documentId === documentId) addDelete('graphEdges', d.ref.id, d.ref);
    }

    if (ops.length > 0) {
      await commitOperationsInChunks(ops, `workspaces/${workspaceId}/documents/${documentId}`, {
        user,
        workspaceId,
        restOps,
      });
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      await deleteDocumentArtifactsRestApi(user, workspaceId, documentId, false);
      return;
    }
    // Non-fatal fallback if cleanup encounters transient error before re-indexing
    await deleteDocumentArtifactsRestApi(user, workspaceId, documentId, false).catch(() => undefined);
  }
}

export async function ingestDocument(input: IngestInput): Promise<IngestResult> {
  if (isLocalSessionUser(input.user) || isLocalWorkspaceId(input.workspaceId)) {
    return localIngestDocument({
      user: input.user,
      workspaceId: input.workspaceId,
      title: input.title,
      projectName: input.projectName,
      documentType: input.documentType,
      contentDate: input.contentDate,
      sourceType: input.sourceType,
      sourceName: input.sourceName,
      extractedText: input.extractedText,
      pages: input.pages,
      skipRadar: input.skipRadar,
    });
  }
  const cleanTitle = input.title.trim().slice(0, 200);
  const cleanProject = input.projectName.trim().slice(0, 100);
  const cleanText = input.extractedText.trim().slice(0, 110000);
  const cleanSourceName = input.sourceName.trim().slice(0, 200) || 'manual-entry.txt';
  const tempId = createId('doc');
  const cleanSourceId =
    (input.sourceId || `${input.sourceType}:${cleanSourceName}`).trim().slice(0, 128) || tempId;
  const contentHash = await computeClientContentHash(cleanText);

  // Pre-flight duplicate & retry check against Firestore before creating a document record
  const existingDocs = await listExistingWorkspaceDocsWithFallback(input.user, input.workspaceId);

  if (!input.allowDuplicate) {
    const completedDuplicate = existingDocs.find(
      (val) =>
        val.id !== input.reuseDocumentId &&
        val.processingStatus === 'completed' &&
        (val.contentHash === contentHash ||
          (cleanSourceId && val.sourceId === cleanSourceId && val.title === cleanTitle)),
    );
    if (completedDuplicate) {
      throw new Error(
        `Duplicate content detected: "${completedDuplicate.title}" (${completedDuplicate.projectName}, ${completedDuplicate.contentDate}) is already saved and indexed in Echo Vault.`,
      );
    }
  }

  // Reuse failed / awaiting_ai / stuck-processing document with matching content or explicit reuseDocumentId so retries never duplicate documents
  const reusableExisting = input.reuseDocumentId
    ? existingDocs.find((d) => d.id === input.reuseDocumentId)
    : existingDocs.find(
        (val) =>
          (val.processingStatus === 'failed' ||
            val.processingStatus === 'awaiting_ai' ||
            val.processingStatus === 'processing') &&
          (val.contentHash === contentHash ||
            (cleanSourceId && val.sourceId === cleanSourceId && val.title === cleanTitle)),
      );

  const isReusingDoc = Boolean(reusableExisting);
  const docId = reusableExisting ? reusableExisting.id : tempId;
  const docRef = doc(db, `workspaces/${input.workspaceId}/documents`, docId);

  // 1. Write or reset processing document (with offline REST fallback)
  if (isReusingDoc) {
    const resetFields = {
      title: cleanTitle,
      projectName: cleanProject,
      documentType: input.documentType,
      contentDate: input.contentDate,
      sourceType: input.sourceType,
      sourceName: cleanSourceName,
      sourceId: cleanSourceId,
      contentHash,
      extractedText: cleanText,
      description: String(input.description || '').trim().slice(0, 990),
      summary: '',
      keyPoints: [] as string[],
      suggestedQuestions: [] as string[],
      topics: [] as string[],
      problems: [] as string[],
      solutions: [] as string[],
      processingStatus: 'processing' as const,
      pageCount: Math.max(1, input.pages?.length || 1),
      indexingStatus: 'not_indexed' as const,
      aiAnalysisStatus: 'pending' as const,
      radarStatus: 'awaiting_ai' as const,
      statusNote: '',
    };
    try {
      await withFirestoreRetry(() =>
        updateDoc(docRef, {
          ...resetFields,
          updatedAt: serverTimestamp(),
        }),
      );
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        await commitWorkspaceBatchRestApi(input.user, input.workspaceId, [
          {
            type: 'update',
            collectionPath: 'documents',
            docId,
            data: resetFields,
            serverTimestampFields: ['updatedAt'],
            updateMaskFields: [...Object.keys(resetFields), 'updatedAt'],
            existsPrecondition: true,
          },
        ]);
      } else {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `workspaces/${input.workspaceId}/documents/${docId}`,
        );
      }
    }

    // Remove stale chunks/decisions/graph artifacts from any prior partial attempt
    await cleanupDocumentArtifactsOnly(input.user, input.workspaceId, docId);
  } else {
    const initialDocPayload = {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      title: cleanTitle,
      projectName: cleanProject,
      documentType: input.documentType,
      contentDate: input.contentDate,
      sourceType: input.sourceType,
      sourceName: cleanSourceName,
      sourceId: cleanSourceId,
      contentHash,
      extractedText: cleanText,
      description: String(input.description || '').trim().slice(0, 990),
      summary: '',
      keyPoints: [] as string[],
      suggestedQuestions: [] as string[],
      topics: [] as string[],
      problems: [] as string[],
      solutions: [] as string[],
      processingStatus: 'processing' as const,
      pageCount: Math.max(1, input.pages?.length || 1),
      isDemoSeed: Boolean(input.isDemoSeed),
      indexingStatus: 'not_indexed' as const,
      aiAnalysisStatus: 'pending' as const,
      radarStatus: 'awaiting_ai' as const,
      statusNote: '',
    };
    try {
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        batch.set(docRef, {
          ...initialDocPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      });
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        await commitWorkspaceBatchRestApi(input.user, input.workspaceId, [
          {
            type: 'set',
            collectionPath: 'documents',
            docId,
            data: initialDocPayload,
            serverTimestampFields: ['createdAt', 'updatedAt'],
            existsPrecondition: false,
          },
        ]);
      } else {
        handleFirestoreError(
          error,
          OperationType.CREATE,
          `workspaces/${input.workspaceId}/documents/${docId}`,
        );
      }
    }
  }

  // 2. Call server-side decoupled ingestion (deterministic parsing + chunking, optional AI + Radar)
  let data: AnalyzeUploadApiResponse;
  try {
    data = await processDocumentUploadApi(input.user, {
      workspaceId: input.workspaceId,
      documentId: docId,
      sourceId: cleanSourceId,
      contentHash,
      allowDuplicate: Boolean(input.allowDuplicate || isReusingDoc),
      title: cleanTitle,
      projectName: cleanProject,
      documentType: input.documentType,
      contentDate: input.contentDate,
      extractedText: cleanText,
      pages: input.pages,
      skipRadar: Boolean(input.skipRadar),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Document ingestion failed.';
    if (/Duplicate content detected/i.test(msg) && !isReusingDoc) {
      try {
        await deleteDoc(docRef);
      } catch (delErr) {
        if (isOfflineFirestoreError(delErr)) {
          await deleteDocumentArtifactsRestApi(input.user, input.workspaceId, docId, true).catch(
            () => undefined,
          );
        }
      }
    } else {
      const failPatch = {
        processingStatus: 'failed' as const,
        indexingStatus: 'not_indexed' as const,
        aiAnalysisStatus: 'failed' as const,
        radarStatus: 'failed' as const,
        statusNote: msg.slice(0, 990),
      };
      try {
        await updateDoc(docRef, {
          ...failPatch,
          updatedAt: serverTimestamp(),
        });
      } catch (updErr) {
        if (isOfflineFirestoreError(updErr)) {
          await commitWorkspaceBatchRestApi(input.user, input.workspaceId, [
            {
              type: 'update',
              collectionPath: 'documents',
              docId,
              data: failPatch,
              serverTimestampFields: ['updatedAt'],
              updateMaskFields: [...Object.keys(failPatch), 'updatedAt'],
              existsPrecondition: true,
            },
          ]).catch(() => undefined);
        }
      }
    }
    throw err;
  }

  const safeAnalysis = normalizeAnalysisPayload(data.analysis, input.contentDate);
  const safeKnowledgeUnits = Array.isArray(data.knowledgeUnits) ? data.knowledgeUnits : [];
  const safeDiscoveries = Array.isArray(data.discoveries) ? data.discoveries : [];
  const safeContradictions = Array.isArray(data.contradictions) ? data.contradictions : [];
  const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];

  const aiAnalysisStatus: AiAnalysisStatus =
    data.aiAnalysisStatus || (safeAnalysis.summary ? 'completed' : 'failed');
  const indexingStatus: IndexingStatus =
    data.indexingStatus ||
    (safeKnowledgeUnits.some((u) => Array.isArray(u.embedding) && u.embedding.length > 0)
      ? 'indexed_semantic'
      : 'indexed_local');
  const radarStatus: RadarScanStatus =
    data.radarStatus ||
    (input.skipRadar
      ? 'skipped'
      : aiAnalysisStatus === 'completed'
        ? 'completed'
        : 'awaiting_ai');
  const processingStatus: ProcessingStatus =
    aiAnalysisStatus === 'completed' ? 'completed' : 'awaiting_ai';
  const statusNote = warnings.join(' ').slice(0, 990);

  // Load existing decisions map before committing so Echo Guardian contradictions can cite exact existing decision metadata
  let existingDecisionsMap = new Map<string, DecisionRecord>();
  if (safeContradictions.length > 0) {
    try {
      const decSnap = await getDocs(
        query(
          collection(db, `workspaces/${input.workspaceId}/decisions`),
          where('workspaceId', '==', input.workspaceId),
          limit(150),
        ),
      );
      existingDecisionsMap = new Map(
        decSnap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<DecisionRecord, 'id'>) }]),
      );
    } catch (decErr) {
      if (isOfflineFirestoreError(decErr)) {
        const res = await fetchDecisionsApi(input.user, input.workspaceId).catch(() => ({
          decisions: [] as DecisionRecord[],
        }));
        existingDecisionsMap = new Map(res.decisions.map((d) => [d.id, d]));
      } else {
        existingDecisionsMap = new Map();
      }
    }
  }

  // 3. Persist saved & indexed document, knowledge units, decisions, contradictions, discoveries, graph nodes/edges, and activity
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const restOps: ClientRestBatchOp[] = [];

  const docUpdateFields = {
    summary: safeAnalysis.summary.slice(0, 3900),
    keyPoints: safeAnalysis.keyPoints.slice(0, 10).map((s) => String(s).slice(0, 280)),
    suggestedQuestions: safeAnalysis.suggestedQuestions.slice(0, 6).map((s) => String(s).slice(0, 220)),
    topics: safeAnalysis.topics.slice(0, 15).map((s) => String(s).slice(0, 120)),
    problems: safeAnalysis.problems.slice(0, 15).map((s) => String(s).slice(0, 400)),
    solutions: safeAnalysis.solutions.slice(0, 15).map((s) => String(s).slice(0, 400)),
    processingStatus,
    pageCount: Math.max(1, data.pageCount || 1),
    indexingStatus,
    aiAnalysisStatus,
    radarStatus,
    statusNote,
  };

  ops.push((batch) => {
    batch.update(docRef, {
      ...docUpdateFields,
      updatedAt: serverTimestamp(),
    });
  });
  restOps.push({
    type: 'update',
    collectionPath: 'documents',
    docId,
    data: docUpdateFields,
    serverTimestampFields: ['updatedAt'],
    updateMaskFields: [...Object.keys(docUpdateFields), 'updatedAt'],
    existsPrecondition: true,
  });

  const addSetOp = (
    subcollection: string,
    targetId: string,
    fields: Record<string, unknown>,
    timestampFields: string[] = ['createdAt'],
  ) => {
    ops.push((batch) => {
      const tsEntries = Object.fromEntries(timestampFields.map((f) => [f, serverTimestamp()]));
      batch.set(doc(db, `workspaces/${input.workspaceId}/${subcollection}`, targetId), {
        ...fields,
        ...tsEntries,
      });
    });
    restOps.push({
      type: 'set',
      collectionPath: subcollection,
      docId: targetId,
      data: fields,
      serverTimestampFields: timestampFields,
      existsPrecondition: false,
    });
  };

  for (const unit of safeKnowledgeUnits) {
    const unitId = createId('ku');
    addSetOp('knowledgeUnits', unitId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      documentId: docId,
      documentTitle: cleanTitle,
      projectName: cleanProject,
      documentType: input.documentType,
      contentDate: input.contentDate,
      unitType: unit.unitType,
      content: String(unit.content || '').slice(0, 7900),
      pageNumber: Math.max(0, Math.round(unit.pageNumber || 1)),
      embedding: Array.isArray(unit.embedding) ? unit.embedding.slice(0, 3072) : [],
    });
  }

  const projectNodeId = slugId('proj', cleanProject);
  const docNodeId = `ndoc_${docId}`.slice(0, 120);

  let projectNodeExists = false;
  try {
    const projSnap = await getDoc(
      doc(db, `workspaces/${input.workspaceId}/graphNodes`, projectNodeId),
    );
    projectNodeExists = projSnap.exists();
  } catch (nodeErr) {
    if (isOfflineFirestoreError(nodeErr)) {
      const conn = await fetchConnectionsApi(input.user, input.workspaceId).catch(() => ({
        nodes: [] as GraphNodeRecord[],
      }));
      projectNodeExists = conn.nodes.some((n) => n.id === projectNodeId);
    } else {
      projectNodeExists = false;
    }
  }

  if (!projectNodeExists) {
    addSetOp('graphNodes', projectNodeId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      nodeType: 'project',
      label: cleanProject,
      projectName: cleanProject,
      documentId: '',
      summary: `Engineering project ${cleanProject}`,
    });
  }

  addSetOp('graphNodes', docNodeId, {
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    nodeType: 'document',
    label: cleanTitle,
    projectName: cleanProject,
    documentId: docId,
    summary: (safeAnalysis.summary || cleanTitle).slice(0, 1900),
  });

  addSetOp('graphEdges', createId('edge'), {
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    sourceNodeId: docNodeId,
    targetNodeId: projectNodeId,
    relationship: 'belongs_to_project',
    documentId: docId,
    weight: 1,
  });

  const incidentNodeIds: string[] = [];
  for (const prob of safeAnalysis.problems.slice(0, 3)) {
    const incId = createId('ninc');
    incidentNodeIds.push(incId);
    addSetOp('graphNodes', incId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      nodeType: 'incident',
      label: String(prob).slice(0, 190),
      projectName: cleanProject,
      documentId: docId,
      summary: String(prob).slice(0, 1900),
    });
    addSetOp('graphEdges', createId('edge'), {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      sourceNodeId: docNodeId,
      targetNodeId: incId,
      relationship: 'documents_incident',
      documentId: docId,
      weight: 0.9,
    });
  }

  for (const sol of safeAnalysis.solutions.slice(0, 3)) {
    const solId = createId('nsol');
    addSetOp('graphNodes', solId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      nodeType: 'solution',
      label: String(sol).slice(0, 190),
      projectName: cleanProject,
      documentId: docId,
      summary: String(sol).slice(0, 1900),
    });
    addSetOp('graphEdges', createId('edge'), {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      sourceNodeId: docNodeId,
      targetNodeId: solId,
      relationship: 'documents_solution',
      documentId: docId,
      weight: 0.9,
    });
    if (incidentNodeIds[0]) {
      addSetOp('graphEdges', createId('edge'), {
        workspaceId: input.workspaceId,
        ownerId: input.user.uid,
        sourceNodeId: incidentNodeIds[0],
        targetNodeId: solId,
        relationship: 'resolved_by',
        documentId: docId,
        weight: 0.95,
      });
    }
  }

  const createdDecisionMeta: Array<{
    id: string;
    title: string;
    decisionDate: string;
  }> = [];

  for (const dec of safeAnalysis.decisions) {
    const decId = createId('dec');
    const decNodeId = createId('ndec');
    const decTitle = String(dec.title || 'Decision').slice(0, 240);
    const decDate = dec.decisionDate || input.contentDate;
    createdDecisionMeta.push({ id: decId, title: decTitle, decisionDate: decDate });

    addSetOp('decisions', decId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      documentId: docId,
      documentTitle: cleanTitle,
      title: decTitle,
      projectName: cleanProject,
      decisionDate: decDate,
      reasoning: String(dec.reasoning || 'Documented decision').slice(0, 3900),
      excerpt: String(dec.excerpt || '').slice(0, 1900),
      status: 'active',
    });
    addSetOp('graphNodes', decNodeId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      nodeType: 'decision',
      label: decTitle.slice(0, 190),
      projectName: cleanProject,
      documentId: docId,
      summary: String(dec.reasoning || '').slice(0, 1900),
    });
    addSetOp('graphEdges', createId('edge'), {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      sourceNodeId: docNodeId,
      targetNodeId: decNodeId,
      relationship: 'records_decision',
      documentId: docId,
      weight: 0.9,
    });
  }

  let savedContradictionsCount = 0;
  for (const c of safeContradictions) {
    const newDec = createdDecisionMeta[c.newDecisionIndex];
    const oldDec = existingDecisionsMap.get(c.existingDecisionId);
    if (!newDec || !oldDec) continue;
    savedContradictionsCount++;
    const contraId = createId('con');
    addSetOp('contradictions', contraId, {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      decisionAId: newDec.id,
      decisionATitle: newDec.title.slice(0, 240),
      decisionADate: newDec.decisionDate,
      decisionAProject: cleanProject,
      decisionADocumentId: docId,
      decisionADocumentTitle: cleanTitle,
      decisionBId: oldDec.id,
      decisionBTitle: oldDec.title.slice(0, 240),
      decisionBDate: oldDec.decisionDate,
      decisionBProject: oldDec.projectName.slice(0, 100),
      decisionBDocumentId: oldDec.documentId,
      decisionBDocumentTitle: oldDec.documentTitle.slice(0, 200),
      explanation: String(c.explanation || '').slice(0, 2900),
      status: 'open',
    });
  }

  for (const disc of safeDiscoveries) {
    const discId = createId('rad');
    const histDocNodeId = `ndoc_${disc.historicalDocumentId}`.slice(0, 120);
    addSetOp(
      'discoveries',
      discId,
      {
        workspaceId: input.workspaceId,
        ownerId: input.user.uid,
        sourceDocumentId: docId,
        sourceDocumentTitle: cleanTitle,
        sourceProjectName: cleanProject,
        historicalDocumentId: disc.historicalDocumentId,
        historicalDocumentTitle: String(disc.historicalDocumentTitle || '').slice(0, 190),
        historicalProjectName: String(disc.historicalProjectName || '').slice(0, 95),
        currentProblem: String(disc.currentProblem || '').slice(0, 1900),
        historicalProblem: String(
          disc.historicalProblem || `Historical incident in ${disc.historicalProjectName}`,
        ).slice(0, 1900),
        documentedSolution: String(disc.documentedSolution || '').slice(0, 2900),
        relevanceExplanation: String(disc.relevanceExplanation || '').slice(0, 2900),
        recommendedInvestigation: String(disc.recommendedInvestigation || '').slice(0, 1900),
        supportingExcerpt: String(disc.supportingExcerpt || '').slice(0, 1900),
        historicalPageNumber: Math.max(1, Math.round(disc.historicalPageNumber || 1)),
        similarityScore: Math.max(0, Math.min(1, Number(disc.similarityScore || 0.75))),
        acknowledged: false,
        alertStatus: 'new',
        feedback: 'none',
        ...(disc.aiProviders ? { aiProviders: disc.aiProviders } : {}),
      },
      ['createdAt', 'updatedAt'],
    );
    addSetOp('graphEdges', createId('edge'), {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      sourceNodeId: docNodeId,
      targetNodeId: histDocNodeId,
      relationship: 'echo_radar_match',
      documentId: docId,
      weight: Math.max(0.5, Math.min(1, Number(disc.similarityScore || 0.8))),
    });
  }

  addSetOp('activities', createId('act'), {
    workspaceId: input.workspaceId,
    ownerId: input.user.uid,
    type: 'document_uploaded',
    title:
      processingStatus === 'completed'
        ? `Ingested "${cleanTitle}"`
        : `Saved & indexed "${cleanTitle}" (awaiting AI analysis)`,
    detail: `${cleanProject} · ${safeKnowledgeUnits.length} knowledge units indexed (${
      indexingStatus === 'indexed_semantic' ? 'semantic' : 'local keyword'
    })`,
    projectName: cleanProject,
    documentId: docId,
  });

  if (safeDiscoveries.length > 0) {
    addSetOp('activities', createId('act'), {
      workspaceId: input.workspaceId,
      ownerId: input.user.uid,
      type: 'radar_discovery',
      title: `Echo Radar uncovered ${safeDiscoveries.length} historical match${safeDiscoveries.length > 1 ? 'es' : ''}`,
      detail: `${cleanProject} linked to ${safeDiscoveries[0].historicalProjectName} (${safeDiscoveries[0].historicalDocumentTitle})`,
      projectName: cleanProject,
      documentId: docId,
    });
  }

  await commitOperationsInChunks(ops, `workspaces/${input.workspaceId}/documents/${docId}`, {
    user: input.user,
    workspaceId: input.workspaceId,
    restOps,
  });

  return {
    documentId: docId,
    discoveriesCount: safeDiscoveries.length,
    contradictionsCount: savedContradictionsCount,
    processingStatus,
    indexingStatus,
    aiAnalysisStatus,
    radarStatus,
    warnings,
  };
}

export async function runRadarRescanForDocument(
  user: User,
  workspaceId: string,
  docRecord: VaultDocument,
): Promise<number> {
  if (isLocalSessionUser(user) || isLocalWorkspaceId(workspaceId)) {
    return localScanRadar(workspaceId, docRecord);
  }
  const data = await scanRadarApi(user, {
    workspaceId,
    documentId: docRecord.id,
  });

  if (!data.discoveries || data.discoveries.length === 0) return 0;

  const existingSnap = await getDocs(
    query(
      collection(db, `workspaces/${workspaceId}/discoveries`),
      where('workspaceId', '==', workspaceId),
      limit(100),
    ),
  );
  const existingPairs = new Set(
    existingSnap.docs.map((d) => {
      const val = d.data();
      return `${val.sourceDocumentId}::${val.historicalDocumentId}`;
    }),
  );

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  let added = 0;

  for (const disc of data.discoveries) {
    const pairKey = `${docRecord.id}::${disc.historicalDocumentId}`;
    if (existingPairs.has(pairKey)) continue;
    added++;

    ops.push((batch) => {
      batch.set(doc(db, `workspaces/${workspaceId}/discoveries`, createId('rad')), {
        workspaceId,
        ownerId: user.uid,
        sourceDocumentId: docRecord.id,
        sourceDocumentTitle: docRecord.title.slice(0, 200),
        sourceProjectName: docRecord.projectName.slice(0, 100),
        historicalDocumentId: disc.historicalDocumentId,
        historicalDocumentTitle: String(disc.historicalDocumentTitle || '').slice(0, 190),
        historicalProjectName: String(disc.historicalProjectName || '').slice(0, 95),
        currentProblem: String(disc.currentProblem || '').slice(0, 1900),
        historicalProblem: String(
          disc.historicalProblem || `Historical incident in ${disc.historicalProjectName}`,
        ).slice(0, 1900),
        documentedSolution: String(disc.documentedSolution || '').slice(0, 2900),
        relevanceExplanation: String(disc.relevanceExplanation || '').slice(0, 2900),
        recommendedInvestigation: String(disc.recommendedInvestigation || '').slice(0, 1900),
        supportingExcerpt: String(disc.supportingExcerpt || '').slice(0, 1900),
        historicalPageNumber: Math.max(1, Math.round(disc.historicalPageNumber || 1)),
        similarityScore: Math.max(0, Math.min(1, Number(disc.similarityScore || 0.75))),
        acknowledged: false,
        alertStatus: 'new',
        feedback: 'none',
        ...(disc.aiProviders ? { aiProviders: disc.aiProviders } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (ops.length > 0) {
    await commitOperationsInChunks(ops, `workspaces/${workspaceId}/discoveries`);
  }
  return added;
}

async function listAllWorkspaceDocs(workspaceId: string, subcollectionName: string) {
  const allDocs: Array<{ ref: ReturnType<typeof doc>; data: () => Record<string, unknown> }> = [];
  let cursor: unknown = null;
  const pageSize = 400;

  while (true) {
    const snap = await withFirestoreRetry(async () => {
      const q = cursor
        ? query(
            collection(db, `workspaces/${workspaceId}/${subcollectionName}`),
            where('workspaceId', '==', workspaceId),
            startAfter(cursor),
            limit(pageSize),
          )
        : query(
            collection(db, `workspaces/${workspaceId}/${subcollectionName}`),
            where('workspaceId', '==', workspaceId),
            limit(pageSize),
          );
      return getDocs(q);
    });

    for (const d of snap.docs) {
      allDocs.push({
        ref: d.ref as ReturnType<typeof doc>,
        data: () => d.data() as Record<string, unknown>,
      });
    }

    if (snap.docs.length < pageSize) {
      break;
    }
    cursor = snap.docs[snap.docs.length - 1];
  }

  return allDocs;
}

export async function deleteDocumentAndArtifacts(
  user: User,
  workspaceId: string,
  docRecord: VaultDocument,
): Promise<void> {
  if (isLocalSessionUser(user) || isLocalWorkspaceId(workspaceId)) {
    localDeleteDocument(workspaceId, docRecord.id);
    return;
  }
  try {
    const [unitsDocs, decDocs, contraDocs, discDocs, nodesDocs, edgesDocs] = await Promise.all([
      listAllWorkspaceDocs(workspaceId, 'knowledgeUnits'),
      listAllWorkspaceDocs(workspaceId, 'decisions'),
      listAllWorkspaceDocs(workspaceId, 'contradictions'),
      listAllWorkspaceDocs(workspaceId, 'discoveries'),
      listAllWorkspaceDocs(workspaceId, 'graphNodes'),
      listAllWorkspaceDocs(workspaceId, 'graphEdges'),
    ]);

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const restOps: ClientRestBatchOp[] = [];

    ops.push((batch) => {
      batch.delete(doc(db, `workspaces/${workspaceId}/documents`, docRecord.id));
    });
    restOps.push({ type: 'delete', collectionPath: 'documents', docId: docRecord.id });

    const addDel = (subcol: string, dId: string, ref: ReturnType<typeof doc>) => {
      ops.push((batch) => batch.delete(ref));
      restOps.push({ type: 'delete', collectionPath: subcol, docId: dId });
    };

    for (const d of unitsDocs) {
      if (d.data().documentId === docRecord.id) addDel('knowledgeUnits', d.ref.id, d.ref);
    }
    for (const d of decDocs) {
      if (d.data().documentId === docRecord.id) addDel('decisions', d.ref.id, d.ref);
    }
    for (const d of contraDocs) {
      const val = d.data();
      if (val.decisionADocumentId === docRecord.id || val.decisionBDocumentId === docRecord.id) {
        addDel('contradictions', d.ref.id, d.ref);
      }
    }
    for (const d of discDocs) {
      const val = d.data();
      if (val.sourceDocumentId === docRecord.id || val.historicalDocumentId === docRecord.id) {
        addDel('discoveries', d.ref.id, d.ref);
      }
    }
    for (const d of nodesDocs) {
      if (d.data().documentId === docRecord.id) addDel('graphNodes', d.ref.id, d.ref);
    }
    for (const d of edgesDocs) {
      if (d.data().documentId === docRecord.id) addDel('graphEdges', d.ref.id, d.ref);
    }

    const actId = createId('act');
    const actPayload = {
      workspaceId,
      ownerId: user.uid,
      type: 'document_deleted',
      title: `Removed "${docRecord.title}"`,
      detail: `${docRecord.projectName} · Document and linked knowledge units removed`,
      projectName: docRecord.projectName,
      documentId: '',
    };
    ops.push((batch) => {
      batch.set(doc(db, `workspaces/${workspaceId}/activities`, actId), {
        ...actPayload,
        createdAt: serverTimestamp(),
      });
    });
    restOps.push({
      type: 'set',
      collectionPath: 'activities',
      docId: actId,
      data: actPayload,
      serverTimestampFields: ['createdAt'],
      existsPrecondition: false,
    });

    await commitOperationsInChunks(ops, `workspaces/${workspaceId}/documents/${docRecord.id}`, {
      user,
      workspaceId,
      restOps,
    });
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      await deleteDocumentArtifactsRestApi(user, workspaceId, docRecord.id, true);
      return;
    }
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `workspaces/${workspaceId}/documents/${docRecord.id}`,
    );
  }
}

export interface ReplaceDocumentInput {
  user: User;
  workspaceId: string;
  existingDoc: VaultDocument;
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  description?: string;
  sourceType: SourceType;
  sourceName: string;
  sourceId?: string;
  extractedText: string;
  pages?: Array<{ pageNumber: number; text: string }>;
  skipRadar?: boolean;
}

export async function replaceDocument(input: ReplaceDocumentInput): Promise<IngestResult> {
  const result = await ingestDocument({
    user: input.user,
    workspaceId: input.workspaceId,
    title: input.title,
    projectName: input.projectName,
    documentType: input.documentType,
    contentDate: input.contentDate,
    description: input.description,
    sourceType: input.sourceType,
    sourceName: input.sourceName,
    sourceId: input.sourceId || input.existingDoc.sourceId,
    allowDuplicate: true,
    extractedText: input.extractedText,
    pages: input.pages,
    isDemoSeed: input.existingDoc.isDemoSeed,
    skipRadar: input.skipRadar,
  });

  await deleteDocumentAndArtifacts(input.user, input.workspaceId, input.existingDoc);
  return result;
}

export async function retryDocumentAiAnalysis(
  user: User,
  workspaceId: string,
  existingDoc: VaultDocument,
): Promise<IngestResult> {
  return ingestDocument({
    user,
    workspaceId,
    title: existingDoc.title,
    projectName: existingDoc.projectName,
    documentType: existingDoc.documentType,
    contentDate: existingDoc.contentDate,
    description: existingDoc.description,
    sourceType: existingDoc.sourceType,
    sourceName: existingDoc.sourceName || 'document.txt',
    sourceId: existingDoc.sourceId,
    allowDuplicate: true,
    reuseDocumentId: existingDoc.id,
    extractedText: existingDoc.extractedText,
    isDemoSeed: existingDoc.isDemoSeed,
    skipRadar: false,
  });
}

export async function updateDiscoveryStatus(
  workspaceId: string,
  discoveryId: string,
  alertStatus: 'new' | 'reviewed' | 'helpful' | 'dismissed',
  user?: User,
  feedback?: 'helpful' | 'not_helpful' | 'none',
): Promise<void> {
  if ((user && isLocalSessionUser(user)) || isLocalWorkspaceId(workspaceId)) {
    localUpdateDiscoveryStatus(workspaceId, discoveryId, alertStatus, feedback);
    return;
  }
  const payload: Record<string, unknown> = {
    acknowledged: alertStatus !== 'new',
    alertStatus,
  };
  if (feedback !== undefined) {
    payload.feedback = feedback;
  }
  try {
    await withFirestoreRetry(() =>
      updateDoc(doc(db, `workspaces/${workspaceId}/discoveries`, discoveryId), {
        ...payload,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    if (user && isOfflineFirestoreError(error)) {
      await commitWorkspaceBatchRestApi(user, workspaceId, [
        {
          type: 'update',
          collectionPath: 'discoveries',
          docId: discoveryId,
          data: payload,
          serverTimestampFields: ['updatedAt'],
          updateMaskFields: Object.keys(payload),
          existsPrecondition: true,
        },
      ]);
      return;
    }
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/discoveries/${discoveryId}`,
    );
  }
}

export async function updateDecisionStatus(
  workspaceId: string,
  decisionId: string,
  status: 'active' | 'superseded' | 'historical',
): Promise<void> {
  if (isLocalWorkspaceId(workspaceId)) {
    localUpdateDecisionStatus(workspaceId, decisionId, status);
    return;
  }
  try {
    await updateDoc(doc(db, `workspaces/${workspaceId}/decisions`, decisionId), {
      status,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/decisions/${decisionId}`,
    );
  }
}

export async function updateContradictionStatus(
  workspaceId: string,
  contradictionId: string,
  status: 'open' | 'reviewed' | 'resolved',
  user?: User,
): Promise<void> {
  if ((user && isLocalSessionUser(user)) || isLocalWorkspaceId(workspaceId)) {
    localUpdateContradictionStatus(workspaceId, contradictionId, status);
    return;
  }
  try {
    await withFirestoreRetry(() =>
      updateDoc(doc(db, `workspaces/${workspaceId}/contradictions`, contradictionId), {
        status,
      }),
    );
  } catch (error) {
    if (user && isOfflineFirestoreError(error)) {
      await commitWorkspaceBatchRestApi(user, workspaceId, [
        {
          type: 'update',
          collectionPath: 'contradictions',
          docId: contradictionId,
          data: { status },
          updateMaskFields: ['status'],
          existsPrecondition: true,
        },
      ]);
      return;
    }
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/contradictions/${contradictionId}`,
    );
  }
}

export async function saveConversation(params: {
  user: User;
  workspaceId: string;
  conversationId?: string;
  title: string;
  projectFilter: string;
  messages: AskMessage[];
}): Promise<string> {
  if (isLocalSessionUser(params.user) || isLocalWorkspaceId(params.workspaceId)) {
    return localSaveConversation(params);
  }
  const convId = params.conversationId || createId('conv');
  const convRef = doc(db, `workspaces/${params.workspaceId}/conversations`, convId);
  const cleanTitle = (params.title || 'Organizational Query').trim().slice(0, 190);
  const trimmedMessages = params.messages.slice(-40).map((m) => {
    const base: Record<string, unknown> = {
      id: m.id,
      role: m.role,
      content: m.content.slice(0, 6000),
      hasSufficientEvidence: Boolean(m.hasSufficientEvidence ?? true),
      evidenceStatus: m.evidenceStatus || (m.hasSufficientEvidence === false ? 'insufficient' : 'sufficient'),
      citations: (m.citations || []).slice(0, 10),
      timestamp: m.timestamp,
    };
    if (m.missingInformation) {
      base.missingInformation = m.missingInformation.slice(0, 1000);
    }
    if (m.scopeMismatch) {
      base.scopeMismatch = m.scopeMismatch;
    }
    if (m.feedback === 'helpful' || m.feedback === 'not_helpful') {
      base.feedback = m.feedback;
    }
    return base;
  });

  const cleanProjectFilter = params.projectFilter.slice(0, 100) || 'ALL';

  try {
    await withFirestoreRetry(async () => {
      if (params.conversationId) {
        await updateDoc(convRef, {
          title: cleanTitle,
          projectFilter: cleanProjectFilter,
          messages: trimmedMessages,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(convRef, {
          workspaceId: params.workspaceId,
          ownerId: params.user.uid,
          title: cleanTitle,
          projectFilter: cleanProjectFilter,
          messages: trimmedMessages,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return convId;
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      await saveConversationRestApi(params.user, {
        workspaceId: params.workspaceId,
        conversationId: convId,
        isUpdate: Boolean(params.conversationId),
        title: cleanTitle,
        projectFilter: cleanProjectFilter,
        messages: trimmedMessages,
      });
      return convId;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${params.workspaceId}/conversations/${convId}`,
    );
  }
}

export async function deleteConversation(
  workspaceId: string,
  conversationId: string,
  user?: User,
): Promise<void> {
  if ((user && isLocalSessionUser(user)) || isLocalWorkspaceId(workspaceId)) {
    localDeleteConversation(workspaceId, conversationId);
    return;
  }
  try {
    await withFirestoreRetry(() =>
      deleteDoc(doc(db, `workspaces/${workspaceId}/conversations`, conversationId)),
    );
  } catch (error) {
    if (user && isOfflineFirestoreError(error)) {
      await deleteConversationRestApi(user, workspaceId, conversationId);
      return;
    }
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `workspaces/${workspaceId}/conversations/${conversationId}`,
    );
  }
}

export async function seedNexoraDemoWorkspace(
  user: User,
  onProgress?: (current: number, total: number, title: string) => void,
): Promise<Workspace> {
  const ws = await createWorkspace(user, 'Nexora Technologies (Synthetic Demo)', true);
  const total = NEXORA_HISTORICAL_DOCUMENTS.length;

  for (let i = 0; i < total; i++) {
    const item = NEXORA_HISTORICAL_DOCUMENTS[i];
    onProgress?.(i + 1, total, item.title);
    await ingestDocument({
      user,
      workspaceId: ws.id,
      title: item.title,
      projectName: item.projectName,
      documentType: item.documentType,
      contentDate: item.contentDate,
      sourceType: item.sourceType,
      sourceName: item.sourceName,
      sourceId: `nexora_demo_${i + 1}`,
      extractedText: item.extractedText,
      isDemoSeed: true,
      skipRadar: true, // Do NOT pre-generate demo alerts; user triggers Echo Radar live by uploading a new transcript
    });
  }

  return ws;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  smartDiscoveries: true,
  documentUploads: true,
  conflictAlerts: true,
};

export async function loadUserPreferences(
  user: User,
): Promise<{
  themePreference?: ThemeMode;
  notificationPreferences: NotificationPreferences;
  displayName?: string;
}> {
  if (isLocalSessionUser(user)) {
    return localLoadUserPreferences();
  }
  try {
    const snap = await withFirestoreRetry(() => getDoc(doc(db, 'users', user.uid)));
    if (snap.exists()) {
      const data = snap.data() as {
        themePreference?: ThemeMode;
        notificationPreferences?: Partial<NotificationPreferences>;
        displayName?: string;
      };
      return {
        themePreference: data.themePreference,
        displayName: data.displayName,
        notificationPreferences: {
          ...DEFAULT_NOTIFICATION_PREFS,
          ...(data.notificationPreferences || {}),
        },
      };
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      const profile = await fetchUserPreferencesRestApi(user).catch(() => null);
      if (profile) {
        return {
          themePreference: profile.themePreference,
          displayName: profile.displayName,
          notificationPreferences: {
            ...DEFAULT_NOTIFICATION_PREFS,
            ...(profile.notificationPreferences || {}),
          },
        };
      }
    }
  }
  return { notificationPreferences: { ...DEFAULT_NOTIFICATION_PREFS } };
}

export async function saveUserPreferences(
  user: User,
  updates: UserPreferences,
): Promise<void> {
  if (isLocalSessionUser(user)) {
    localSaveUserPreferences(user, updates);
    return;
  }
  const cleanUpdates: Record<string, unknown> = {};
  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    cleanUpdates.displayName = updates.displayName.trim().slice(0, 120);
  }
  if (updates.themePreference === 'light' || updates.themePreference === 'dark') {
    cleanUpdates.themePreference = updates.themePreference;
  }
  if (updates.notificationPreferences) {
    cleanUpdates.notificationPreferences = {
      smartDiscoveries: Boolean(updates.notificationPreferences.smartDiscoveries),
      documentUploads: Boolean(updates.notificationPreferences.documentUploads),
      conflictAlerts: Boolean(updates.notificationPreferences.conflictAlerts),
      ...(updates.notificationPreferences.lastNotificationsReadAt
        ? {
            lastNotificationsReadAt: String(
              updates.notificationPreferences.lastNotificationsReadAt,
            ).slice(0, 64),
          }
        : {}),
    };
  }
  if (Object.keys(cleanUpdates).length === 0) return;

  try {
    await withFirestoreRetry(() =>
      updateDoc(doc(db, 'users', user.uid), {
        ...cleanUpdates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      await saveUserPreferencesRestApi(user, cleanUpdates as UserPreferences);
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

