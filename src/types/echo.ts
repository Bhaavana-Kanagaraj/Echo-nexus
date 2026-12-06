export type DocumentType =
  | 'postmortem'
  | 'adr'
  | 'meeting_transcript'
  | 'runbook'
  | 'rfc'
  | 'specification'
  | 'other';

export type SourceType = 'pdf' | 'txt' | 'md' | 'transcript';

export type ProcessingStatus = 'processing' | 'completed' | 'awaiting_ai' | 'failed';

export type IndexingStatus = 'indexed_semantic' | 'indexed_local' | 'not_indexed';
export type AiAnalysisStatus = 'completed' | 'pending' | 'failed';
export type RadarScanStatus =
  | 'completed'
  | 'skipped_quota'
  | 'skipped_no_problems'
  | 'awaiting_ai'
  | 'skipped'
  | 'failed';

export type ThemeMode = 'light' | 'dark';

export interface NotificationPreferences {
  smartDiscoveries: boolean;
  documentUploads: boolean;
  conflictAlerts: boolean;
  lastNotificationsReadAt?: string;
}

export interface UserPreferences {
  displayName?: string;
  themePreference?: ThemeMode;
  notificationPreferences?: NotificationPreferences;
}

export interface AiProviderAttribution {
  geminiRetrieved: boolean;
  adaptionReviewed: boolean;
  adaptionStatus: 'reviewed' | 'not_configured' | 'disabled' | 'unavailable' | 'error';
  adaptionModel?: string;
  adaptionError?: string;
}

export interface Workspace {
  id: string;
  name: string;
  isDemo: boolean;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VaultDocument {
  id: string;
  workspaceId: string;
  ownerId: string;
  title: string;
  projectName: string;
  documentType: DocumentType;
  contentDate: string;
  sourceType: SourceType;
  sourceName: string;
  sourceId: string;
  contentHash: string;
  extractedText: string;
  description?: string;
  summary: string;
  keyPoints?: string[];
  suggestedQuestions?: string[];
  topics: string[];
  problems: string[];
  solutions: string[];
  processingStatus: ProcessingStatus;
  indexingStatus?: IndexingStatus;
  aiAnalysisStatus?: AiAnalysisStatus;
  radarStatus?: RadarScanStatus;
  statusNote?: string;
  pageCount: number;
  isDemoSeed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeUnit {
  id: string;
  workspaceId: string;
  ownerId: string;
  documentId: string;
  documentTitle: string;
  projectName: string;
  documentType: string;
  contentDate: string;
  unitType: 'chunk' | 'problem' | 'solution' | 'decision';
  content: string;
  pageNumber: number;
  embedding: number[];
  createdAt?: unknown;
}

export interface DecisionRecord {
  id: string;
  workspaceId: string;
  ownerId: string;
  documentId: string;
  documentTitle: string;
  title: string;
  projectName: string;
  decisionDate: string;
  reasoning: string;
  excerpt: string;
  status: 'active' | 'superseded' | 'historical';
  createdAt?: unknown;
}

export interface DecisionContradiction {
  id: string;
  workspaceId: string;
  ownerId: string;
  decisionAId: string;
  decisionATitle: string;
  decisionADate: string;
  decisionAProject: string;
  decisionADocumentId: string;
  decisionADocumentTitle: string;
  decisionBId: string;
  decisionBTitle: string;
  decisionBDate: string;
  decisionBProject: string;
  decisionBDocumentId: string;
  decisionBDocumentTitle: string;
  explanation: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt?: unknown;
}

export interface RadarDiscovery {
  id: string;
  workspaceId: string;
  ownerId: string;
  sourceDocumentId: string;
  sourceDocumentTitle: string;
  sourceProjectName: string;
  historicalDocumentId: string;
  historicalDocumentTitle: string;
  historicalProjectName: string;
  currentProblem: string;
  historicalProblem: string;
  documentedSolution: string;
  relevanceExplanation: string;
  recommendedInvestigation: string;
  supportingExcerpt: string;
  historicalPageNumber: number;
  similarityScore: number;
  acknowledged: boolean;
  alertStatus: 'new' | 'reviewed' | 'helpful' | 'dismissed';
  feedback?: 'helpful' | 'not_helpful' | 'none' | null;
  aiProviders?: AiProviderAttribution;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GraphNodeType =
  | 'project'
  | 'document'
  | 'decision'
  | 'incident'
  | 'solution'
  | 'discovery'
  | 'postmortem'
  | 'architecture_decision'
  | 'runbook'
  | 'service';

export interface GraphNodeRecord {
  id: string;
  workspaceId: string;
  ownerId: string;
  nodeType: GraphNodeType;
  label: string;
  projectName: string;
  documentId: string;
  summary: string;
  confidence?: number;
  linkedDecisions?: string[];
  docCategory?: DocumentType;
  createdAt?: unknown;
}

export interface GraphEdgeRecord {
  id: string;
  workspaceId: string;
  ownerId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationship: string;
  documentId: string;
  weight: number;
  createdAt?: unknown;
}

export interface ActivityEvent {
  id: string;
  workspaceId: string;
  ownerId: string;
  type:
    | 'document_uploaded'
    | 'radar_discovery'
    | 'decision_extracted'
    | 'document_deleted'
    | 'workspace_seeded';
  title: string;
  detail: string;
  projectName: string;
  documentId: string;
  createdAt?: unknown;
}

export interface Citation {
  sourceId: string;
  documentId: string;
  documentTitle: string;
  projectName: string;
  pageNumber: number;
  sectionTitle?: string;
  supportingExcerpt: string;
  contentDate: string;
}

export interface ScopeMismatchInfo {
  selectedProject: string;
  detectedProject: string | null;
  suggestedScopes: string[];
  reason: string;
}

export interface AskMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  hasSufficientEvidence?: boolean;
  evidenceStatus?: 'sufficient' | 'partial' | 'insufficient';
  missingInformation?: string;
  scopeMismatch?: ScopeMismatchInfo;
  citations?: Citation[];
  feedback?: 'helpful' | 'not_helpful' | null;
  timestamp: string;
}

export interface ConversationRecord {
  id: string;
  workspaceId: string;
  ownerId: string;
  title: string;
  projectFilter: string;
  messages: AskMessage[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnboardingGuide {
  overview: string;
  keyProjects: Array<{ projectName: string; summary: string }>;
  keyDecisions: string[];
  importantSolutions: string[];
  suggestedQuestions: string[];
  citations: Citation[];
}

export type NavSection =
  | 'overview'
  | 'vault'
  | 'ask'
  | 'radar'
  | 'timeline'
  | 'nexus'
  | 'conflicts'
  | 'settings'
  | 'help';
