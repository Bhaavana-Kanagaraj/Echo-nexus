import fs from 'fs';
import path from 'path';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json is missing. Run Firebase setup first.');
  }
  const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
  const projectId = process.env.FIREBASE_PROJECT_ID || parsed.projectId;
  const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || parsed.firestoreDatabaseId;
  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error('Firebase project is not provisioned yet.');
  }
  cachedFirebaseConfig = {
    ...parsed,
    projectId,
    firestoreDatabaseId,
  };
  return cachedFirebaseConfig;
}

const SUPPORTED_TEXT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

function parseModelList(raw: string | undefined, defaults: string[]): string[] {
  const candidates = (raw ?? defaults.join(','))
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && SUPPORTED_TEXT_MODELS.has(m));
  return Array.from(new Set(candidates));
}

const primaryGenModel =
  process.env.GEMINI_GENERATION_MODEL?.trim() || 'gemini-4-hydrogen';
const primaryReasoningModel =
  process.env.GEMINI_REASONING_MODEL?.trim() || primaryGenModel;

export const AI_MODELS = {
  generation: SUPPORTED_TEXT_MODELS.has(primaryGenModel)
    ? primaryGenModel
    : 'gemini-4-hydrogen',
  reasoning: SUPPORTED_TEXT_MODELS.has(primaryReasoningModel)
    ? primaryReasoningModel
    : 'gemini-4-hydrogen',
  fallbackChain: parseModelList(process.env.GEMINI_FALLBACK_MODELS, [
    'gemini-3.1-flash-lite',
  ]),
  embedding: process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-2',
  embeddingDimensions: Math.max(
    128,
    Math.min(3072, Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || '768') || 768),
  ),
  maxInlineRetryWaitMs: Math.max(
    0,
    Math.min(20000, Number(process.env.GEMINI_MAX_RETRY_WAIT_MS || '10000') || 10000),
  ),
};

export const ADAPTION_CONFIG = {
  get apiKey(): string {
    return process.env.ADAPTION_API_KEY?.trim() || '';
  },
  get enabled(): boolean {
    const raw = process.env.ADAPTION_ENABLED?.trim().toLowerCase();
    return raw !== 'false' && raw !== '0' && raw !== 'no';
  },
  get baseUrl(): string {
    const raw = process.env.ADAPTION_BASE_URL?.trim() || 'https://api.prod.adaptionlabs.ai/api/v1';
    return raw.replace(/\/+$/, '');
  },
  get model(): string {
    return process.env.ADAPTION_MODEL?.trim() || '';
  },
  timeoutMs: 25000,
};

export const SERVER_CONFIG = {
  port: Number(process.env.PORT || '3000'),
  host: '0.0.0.0',
  maxUploadBytes: 10 * 1024 * 1024,
  maxTextChars: 110000,
};
