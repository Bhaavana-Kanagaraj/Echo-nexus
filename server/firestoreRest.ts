import { getFirebaseConfig } from './config.ts';
import type {
  ActivityEvent,
  ConversationRecord,
  DecisionContradiction,
  DecisionRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  KnowledgeUnit,
  RadarDiscovery,
  VaultDocument,
} from '../src/types/echo.ts';

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDocumentResponse {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((item) => decodeValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeDocument<T>(doc: FirestoreDocumentResponse): T & { id: string } {
  const fullName = doc.name || '';
  const id = fullName.split('/').pop() || '';
  const out: Record<string, unknown> = { id };
  for (const [key, value] of Object.entries(doc.fields || {})) {
    out[key] = decodeValue(value);
  }
  return out as T & { id: string };
}

function getBaseUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

export function isValidFirestoreId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

/**
 * Enforces workspace-level access on the server by querying the workspace
 * document via the Firestore REST API using the caller's verified Firebase ID token.
 * Firestore Security Rules evaluate membership and reject unauthorized callers with 403.
 */
export async function assertWorkspaceAccess(
  workspaceId: string,
  idToken: string,
): Promise<{ id: string; name: string; isDemo: boolean; ownerId: string }> {
  if (!isValidFirestoreId(workspaceId)) {
    const err = new Error('Invalid workspace identifier.');
    (err as Error & { status?: number }).status = 400;
    throw err;
  }

  const url = `${getBaseUrl()}/workspaces/${encodeURIComponent(workspaceId)}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
  });

  if (resp.status === 403 || resp.status === 401) {
    const err = new Error('Forbidden: You do not have access to this workspace.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  if (resp.status === 404) {
    const err = new Error('Workspace not found.');
    (err as Error & { status?: number }).status = 404;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Workspace verification failed (${resp.status}): ${text}`);
  }

  const raw = (await resp.json()) as FirestoreDocumentResponse;
  return decodeDocument<{ name: string; isDemo: boolean; ownerId: string }>(raw);
}

async function runWorkspaceSubcollectionQuery<T>(
  workspaceId: string,
  collectionId: string,
  idToken: string,
  limitCount = 300,
): Promise<(T & { id: string })[]> {
  const url = `${getBaseUrl()}/workspaces/${encodeURIComponent(workspaceId)}:runQuery`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'workspaceId' },
            op: 'EQUAL',
            value: { stringValue: workspaceId },
          },
        },
        limit: limitCount,
      },
    }),
  });

  if (resp.status === 403 || resp.status === 401) {
    const err = new Error('Forbidden: Workspace query rejected by security rules.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Firestore query failed (${resp.status}): ${text}`);
  }

  const rows = (await resp.json()) as Array<{ document?: FirestoreDocumentResponse }>;
  const results: (T & { id: string })[] = [];
  for (const row of rows) {
    if (row.document) {
      results.push(decodeDocument<T>(row.document));
    }
  }
  return results;
}

export async function fetchWorkspaceKnowledgeUnits(
  workspaceId: string,
  idToken: string,
): Promise<KnowledgeUnit[]> {
  return runWorkspaceSubcollectionQuery<KnowledgeUnit>(
    workspaceId,
    'knowledgeUnits',
    idToken,
    1000,
  );
}

export async function fetchWorkspaceDocuments(
  workspaceId: string,
  idToken: string,
): Promise<VaultDocument[]> {
  return runWorkspaceSubcollectionQuery<VaultDocument>(
    workspaceId,
    'documents',
    idToken,
    300,
  );
}

export async function fetchWorkspaceDecisions(
  workspaceId: string,
  idToken: string,
): Promise<DecisionRecord[]> {
  return runWorkspaceSubcollectionQuery<DecisionRecord>(
    workspaceId,
    'decisions',
    idToken,
    300,
  );
}

export async function fetchWorkspaceContradictions(
  workspaceId: string,
  idToken: string,
): Promise<DecisionContradiction[]> {
  return runWorkspaceSubcollectionQuery<DecisionContradiction>(
    workspaceId,
    'contradictions',
    idToken,
    100,
  );
}

export async function fetchWorkspaceDiscoveries(
  workspaceId: string,
  idToken: string,
): Promise<RadarDiscovery[]> {
  return runWorkspaceSubcollectionQuery<RadarDiscovery>(
    workspaceId,
    'discoveries',
    idToken,
    100,
  );
}

export async function fetchWorkspaceConversations(
  workspaceId: string,
  idToken: string,
): Promise<ConversationRecord[]> {
  return runWorkspaceSubcollectionQuery<ConversationRecord>(
    workspaceId,
    'conversations',
    idToken,
    50,
  );
}

export async function fetchWorkspaceGraphNodes(
  workspaceId: string,
  idToken: string,
): Promise<GraphNodeRecord[]> {
  return runWorkspaceSubcollectionQuery<GraphNodeRecord>(
    workspaceId,
    'graphNodes',
    idToken,
    250,
  );
}

export async function fetchWorkspaceGraphEdges(
  workspaceId: string,
  idToken: string,
): Promise<GraphEdgeRecord[]> {
  return runWorkspaceSubcollectionQuery<GraphEdgeRecord>(
    workspaceId,
    'graphEdges',
    idToken,
    400,
  );
}

export async function fetchWorkspaceActivities(
  workspaceId: string,
  idToken: string,
): Promise<ActivityEvent[]> {
  return runWorkspaceSubcollectionQuery<ActivityEvent>(
    workspaceId,
    'activities',
    idToken,
    60,
  );
}

const SERVER_TIMESTAMP = Symbol('SERVER_TIMESTAMP');

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function getDocumentResourceName(relativePath: string): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `projects/${cfg.projectId}/databases/${dbId}/documents/${relativePath}`;
}

function getCommitUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents:commit`;
}

function buildRestWrite(params: {
  relativePath: string;
  data: Record<string, unknown>;
  serverTimestampFields?: string[];
  updateMaskFields?: string[];
  existsPrecondition?: boolean;
}) {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, val] of Object.entries(params.data)) {
    if (val !== undefined && val !== SERVER_TIMESTAMP) {
      fields[key] = encodeValue(val);
    }
  }

  const write: Record<string, unknown> = {
    update: {
      name: getDocumentResourceName(params.relativePath),
      fields,
    },
  };

  if (params.updateMaskFields && params.updateMaskFields.length > 0) {
    write.updateMask = { fieldPaths: params.updateMaskFields };
  }
  if (typeof params.existsPrecondition === 'boolean') {
    write.currentDocument = { exists: params.existsPrecondition };
  }
  if (params.serverTimestampFields && params.serverTimestampFields.length > 0) {
    write.updateTransforms = params.serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));
  }
  return write;
}

async function commitRestWrites(writes: Array<Record<string, unknown>>, idToken: string): Promise<void> {
  const resp = await fetch(getCommitUrl(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  });

  if (resp.status === 403 || resp.status === 401) {
    const text = await resp.text();
    const err = new Error(`Forbidden: Firestore write rejected by security rules (${text}).`);
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Firestore commit failed (${resp.status}): ${text}`);
  }
}

export async function bootstrapUserAndWorkspacesRest(params: {
  uid: string;
  email: string;
  displayName: string;
  idToken: string;
}): Promise<{
  workspaces: Array<{ id: string; name: string; isDemo: boolean; ownerId: string }>;
  defaultWorkspaceId: string;
}> {
  const userUrl = `${getBaseUrl()}/users/${encodeURIComponent(params.uid)}`;
  const userResp = await fetch(userUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
  });

  let defaultWorkspaceId = '';

  if (userResp.status === 200) {
    const userDoc = decodeDocument<{ defaultWorkspaceId?: string }>(
      (await userResp.json()) as FirestoreDocumentResponse,
    );
    defaultWorkspaceId = String(userDoc.defaultWorkspaceId || '');
  } else if (userResp.status === 404) {
    defaultWorkspaceId = `ws_${params.uid.slice(0, 16)}_primary`;
    const writes = [
      buildRestWrite({
        relativePath: `workspaces/${defaultWorkspaceId}`,
        data: {
          name: 'Organization Memory',
          isDemo: false,
          ownerId: params.uid,
        },
        serverTimestampFields: ['createdAt', 'updatedAt'],
        existsPrecondition: false,
      }),
      buildRestWrite({
        relativePath: `workspaces/${defaultWorkspaceId}/members/${params.uid}`,
        data: {
          uid: params.uid,
          displayName: (params.displayName || params.email || 'Member').slice(0, 120),
          role: 'owner',
        },
        serverTimestampFields: ['joinedAt'],
        existsPrecondition: false,
      }),
      buildRestWrite({
        relativePath: `users/${params.uid}`,
        data: {
          uid: params.uid,
          email: (params.email || 'user@example.com').slice(0, 254),
          displayName: (params.displayName || 'Workspace Member').slice(0, 120),
          defaultWorkspaceId,
        },
        serverTimestampFields: ['createdAt', 'updatedAt'],
        existsPrecondition: false,
      }),
    ];
    await commitRestWrites(writes, params.idToken);
  } else if (userResp.status === 403 || userResp.status === 401) {
    const err = new Error('Forbidden: Unable to access user profile.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  } else {
    const text = await userResp.text();
    throw new Error(`Failed to fetch user profile (${userResp.status}): ${text}`);
  }

  const listUrl = `${getBaseUrl()}:runQuery`;
  const wsResp = await fetch(listUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'workspaces' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'ownerId' },
            op: 'EQUAL',
            value: { stringValue: params.uid },
          },
        },
        limit: 25,
      },
    }),
  });

  if (!wsResp.ok) {
    const text = await wsResp.text();
    throw new Error(`Failed to list workspaces (${wsResp.status}): ${text}`);
  }

  const rows = (await wsResp.json()) as Array<{ document?: FirestoreDocumentResponse }>;
  const workspaces = rows
    .filter((r) => Boolean(r.document))
    .map((r) =>
      decodeDocument<{ name: string; isDemo: boolean; ownerId: string }>(r.document!),
    );

  if (workspaces.length > 0 && !workspaces.some((w) => w.id === defaultWorkspaceId)) {
    defaultWorkspaceId = workspaces[0].id;
  }

  return { workspaces, defaultWorkspaceId };
}

export async function setDefaultWorkspaceRest(params: {
  uid: string;
  workspaceId: string;
  idToken: string;
}): Promise<void> {
  const write = buildRestWrite({
    relativePath: `users/${params.uid}`,
    data: { defaultWorkspaceId: params.workspaceId },
    serverTimestampFields: ['updatedAt'],
    updateMaskFields: ['defaultWorkspaceId'],
    existsPrecondition: true,
  });
  await commitRestWrites([write], params.idToken);
}

export async function fetchUserProfileRest(params: {
  uid: string;
  idToken: string;
}): Promise<{
  uid: string;
  email: string;
  displayName: string;
  defaultWorkspaceId: string;
  themePreference?: 'light' | 'dark';
  notificationPreferences?: {
    smartDiscoveries?: boolean;
    documentUploads?: boolean;
    conflictAlerts?: boolean;
    lastNotificationsReadAt?: string;
  };
} | null> {
  const userUrl = `${getBaseUrl()}/users/${encodeURIComponent(params.uid)}`;
  const resp = await fetch(userUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
  });
  if (resp.status === 404) return null;
  if (resp.status === 403 || resp.status === 401) {
    const err = new Error('Forbidden: Unable to access user profile.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Failed to fetch user profile (${resp.status}): ${text}`);
  }
  return decodeDocument<{
    uid: string;
    email: string;
    displayName: string;
    defaultWorkspaceId: string;
    themePreference?: 'light' | 'dark';
    notificationPreferences?: {
      smartDiscoveries?: boolean;
      documentUploads?: boolean;
      conflictAlerts?: boolean;
      lastNotificationsReadAt?: string;
    };
  }>((await resp.json()) as FirestoreDocumentResponse);
}

export async function updateUserProfileRest(params: {
  uid: string;
  updates: Record<string, unknown>;
  idToken: string;
}): Promise<void> {
  const allowedKeys = Object.keys(params.updates).filter((k) =>
    ['displayName', 'defaultWorkspaceId', 'themePreference', 'notificationPreferences'].includes(k),
  );
  if (allowedKeys.length === 0) return;
  const cleanData: Record<string, unknown> = {};
  for (const k of allowedKeys) {
    cleanData[k] = params.updates[k];
  }
  const write = buildRestWrite({
    relativePath: `users/${params.uid}`,
    data: cleanData,
    serverTimestampFields: ['updatedAt'],
    updateMaskFields: allowedKeys,
    existsPrecondition: true,
  });
  await commitRestWrites([write], params.idToken);
}

export async function createWorkspaceRest(params: {
  uid: string;
  displayName: string;
  workspaceId: string;
  name: string;
  isDemo: boolean;
  idToken: string;
}): Promise<{ id: string; name: string; isDemo: boolean; ownerId: string }> {
  const cleanName = params.name.trim().slice(0, 100) || 'New Workspace';
  const writes = [
    buildRestWrite({
      relativePath: `workspaces/${params.workspaceId}`,
      data: {
        name: cleanName,
        isDemo: Boolean(params.isDemo),
        ownerId: params.uid,
      },
      serverTimestampFields: ['createdAt', 'updatedAt'],
      existsPrecondition: false,
    }),
    buildRestWrite({
      relativePath: `workspaces/${params.workspaceId}/members/${params.uid}`,
      data: {
        uid: params.uid,
        displayName: params.displayName.slice(0, 120) || 'Owner',
        role: 'owner',
      },
      serverTimestampFields: ['joinedAt'],
      existsPrecondition: false,
    }),
    buildRestWrite({
      relativePath: `users/${params.uid}`,
      data: {
        defaultWorkspaceId: params.workspaceId,
      },
      serverTimestampFields: ['updatedAt'],
      updateMaskFields: ['defaultWorkspaceId'],
      existsPrecondition: true,
    }),
  ];
  await commitRestWrites(writes, params.idToken);
  return {
    id: params.workspaceId,
    name: cleanName,
    isDemo: Boolean(params.isDemo),
    ownerId: params.uid,
  };
}

export async function saveConversationRest(params: {
  uid: string;
  workspaceId: string;
  conversationId: string;
  isUpdate: boolean;
  title: string;
  projectFilter: string;
  messages: unknown[];
  idToken: string;
}): Promise<void> {
  const path = `workspaces/${params.workspaceId}/conversations/${params.conversationId}`;
  const write = params.isUpdate
    ? buildRestWrite({
        relativePath: path,
        data: {
          title: params.title,
          projectFilter: params.projectFilter,
          messages: params.messages,
        },
        serverTimestampFields: ['updatedAt'],
        updateMaskFields: ['title', 'projectFilter', 'messages'],
        existsPrecondition: true,
      })
    : buildRestWrite({
        relativePath: path,
        data: {
          workspaceId: params.workspaceId,
          ownerId: params.uid,
          title: params.title,
          projectFilter: params.projectFilter,
          messages: params.messages,
        },
        serverTimestampFields: ['createdAt', 'updatedAt'],
        existsPrecondition: false,
      });

  await commitRestWrites([write], params.idToken);
}

export async function deleteConversationRest(params: {
  workspaceId: string;
  conversationId: string;
  idToken: string;
}): Promise<void> {
  const url = `${getBaseUrl()}/workspaces/${encodeURIComponent(params.workspaceId)}/conversations/${encodeURIComponent(params.conversationId)}`;
  const resp = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
  });
  if (resp.status === 404) return;
  if (resp.status === 403 || resp.status === 401) {
    const err = new Error('Forbidden: Unable to delete conversation.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Failed to delete conversation (${resp.status}): ${text}`);
  }
}

export interface RestBatchOp {
  type: 'set' | 'update' | 'delete';
  collectionPath: string;
  docId: string;
  data?: Record<string, unknown>;
  serverTimestampFields?: string[];
  updateMaskFields?: string[];
  existsPrecondition?: boolean;
}

const ALLOWED_WORKSPACE_SUBCOLLECTIONS = new Set([
  'documents',
  'knowledgeUnits',
  'decisions',
  'contradictions',
  'discoveries',
  'graphNodes',
  'graphEdges',
  'activities',
]);

export async function commitBatchOpsRest(params: {
  workspaceId: string;
  ops: RestBatchOp[];
  idToken: string;
}): Promise<void> {
  const writes: Array<Record<string, unknown>> = [];

  for (const op of params.ops) {
    if (!ALLOWED_WORKSPACE_SUBCOLLECTIONS.has(op.collectionPath) || !isValidFirestoreId(op.docId)) {
      const err = new Error('Invalid Firestore batch write target.');
      (err as Error & { status?: number }).status = 400;
      throw err;
    }
    const relativePath = `workspaces/${params.workspaceId}/${op.collectionPath}/${op.docId}`;
    if (op.type === 'delete') {
      writes.push({ delete: getDocumentResourceName(relativePath) });
    } else {
      writes.push(
        buildRestWrite({
          relativePath,
          data: op.data || {},
          serverTimestampFields: op.serverTimestampFields,
          updateMaskFields: op.updateMaskFields,
          existsPrecondition:
            typeof op.existsPrecondition === 'boolean'
              ? op.existsPrecondition
              : op.type === 'update',
        }),
      );
    }
  }

  const chunkSize = 350;
  for (let i = 0; i < writes.length; i += chunkSize) {
    await commitRestWrites(writes.slice(i, i + chunkSize), params.idToken);
  }
}

export async function deleteDocumentArtifactsRest(params: {
  workspaceId: string;
  documentId: string;
  deleteDocumentItself: boolean;
  idToken: string;
}): Promise<void> {
  const [units, decisions, contradictions, discoveries, nodes, edges] = await Promise.all([
    fetchWorkspaceKnowledgeUnits(params.workspaceId, params.idToken),
    fetchWorkspaceDecisions(params.workspaceId, params.idToken),
    fetchWorkspaceContradictions(params.workspaceId, params.idToken),
    fetchWorkspaceDiscoveries(params.workspaceId, params.idToken),
    fetchWorkspaceGraphNodes(params.workspaceId, params.idToken),
    fetchWorkspaceGraphEdges(params.workspaceId, params.idToken),
  ]);

  const ops: RestBatchOp[] = [];
  if (params.deleteDocumentItself) {
    ops.push({ type: 'delete', collectionPath: 'documents', docId: params.documentId });
  }
  for (const u of units) {
    if (u.documentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'knowledgeUnits', docId: u.id });
    }
  }
  for (const d of decisions) {
    if (d.documentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'decisions', docId: d.id });
    }
  }
  for (const c of contradictions) {
    if (c.decisionADocumentId === params.documentId || c.decisionBDocumentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'contradictions', docId: c.id });
    }
  }
  for (const d of discoveries) {
    if (d.sourceDocumentId === params.documentId || d.historicalDocumentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'discoveries', docId: d.id });
    }
  }
  for (const n of nodes) {
    if (n.documentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'graphNodes', docId: n.id });
    }
  }
  for (const e of edges) {
    if (e.documentId === params.documentId) {
      ops.push({ type: 'delete', collectionPath: 'graphEdges', docId: e.id });
    }
  }

  if (ops.length > 0) {
    await commitBatchOpsRest({
      workspaceId: params.workspaceId,
      ops,
      idToken: params.idToken,
    });
  }
}

