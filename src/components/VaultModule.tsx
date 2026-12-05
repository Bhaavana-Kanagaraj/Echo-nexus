import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FileText,
  FileUp,
  FolderArchive,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentType, SourceType, VaultDocument } from '../types/echo.ts';
import { SAMPLE_DEMO_TRANSCRIPT } from '../lib/demoData.ts';
import { parseDocumentFileApi } from '../services/apiService.ts';
import {
  deleteDocumentAndArtifacts,
  ingestDocument,
  replaceDocument,
  retryDocumentAiAnalysis,
} from '../services/workspaceService.ts';

interface VaultModuleProps {
  user: User;
  workspaceId: string;
  documents: VaultDocument[];
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument) => void;
  onDiscoveryTriggered: (count: number, contradictionsCount: number) => void;
}

const DOC_TYPES: Array<{ value: DocumentType; label: string }> = [
  { value: 'postmortem', label: 'Postmortem' },
  { value: 'adr', label: 'ADR' },
  { value: 'meeting_transcript', label: 'Meeting Transcript' },
  { value: 'runbook', label: 'Runbook' },
  { value: 'rfc', label: 'RFC' },
  { value: 'specification', label: 'Specification' },
  { value: 'other', label: 'Other' },
];

function getVaultDocumentStatusBadge(docItem: VaultDocument): { label: string; className: string } {
  if (docItem.processingStatus === 'processing') {
    return { label: 'Processing...', className: 'text-amber-400' };
  }
  if (docItem.processingStatus === 'failed') {
    return { label: 'Failed — Retry Required', className: 'text-rose-400' };
  }
  if (docItem.processingStatus === 'awaiting_ai') {
    const indexLabel =
      docItem.indexingStatus === 'indexed_semantic' ? 'Semantic Index' : 'Local Index';
    return {
      label: `Saved & ${indexLabel} · Awaiting AI`,
      className: 'text-amber-300',
    };
  }
  if (docItem.radarStatus === 'skipped_quota') {
    return { label: 'Saved & Indexed · Radar Deferred', className: 'text-amber-300' };
  }
  if (docItem.indexingStatus === 'indexed_local') {
    return { label: 'Saved & Local Index · AI Analyzed', className: 'text-emerald-400' };
  }
  return { label: 'Saved & Indexed · AI Analyzed', className: 'text-emerald-400' };
}

export function VaultModule({
  user,
  workspaceId,
  documents,
  onRefresh,
  onInspectDocument,
  onDiscoveryTriggered,
}: VaultModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [showUpload, setShowUpload] = useState(false);

  // Upload form state
  const [title, setTitle] = useState('');
  const [projectName, setProjectName] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('meeting_transcript');
  const [contentDate, setContentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sourceType, setSourceType] = useState<SourceType>('transcript');
  const [sourceName, setSourceName] = useState('pasted-transcript.txt');
  const [sourceIdInput, setSourceIdInput] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [parsedPages, setParsedPages] = useState<Array<{ pageNumber: number; text: string }>>([]);

  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [vaultNotice, setVaultNotice] = useState<{
    tone: 'warning' | 'success';
    message: string;
  } | null>(null);
  const [retryingDocId, setRetryingDocId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingDoc, setEditingDoc] = useState<VaultDocument | null>(null);

  const projects = useMemo(() => {
    const unique = Array.from(new Set(documents.map((d) => d.projectName))).sort();
    return ['ALL', ...unique];
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((d) => {
      if (projectFilter !== 'ALL' && d.projectName !== projectFilter) return false;
      if (!q) return true;
      return (
        (d.title || '').toLowerCase().includes(q) ||
        (d.projectName || '').toLowerCase().includes(q) ||
        (d.summary || '').toLowerCase().includes(q) ||
        (d.extractedText || '').toLowerCase().includes(q)
      );
    });
  }, [documents, projectFilter, searchQuery]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setParsingFile(true);
    try {
      const data = await parseDocumentFileApi(user, file);

      setExtractedText(data.extractedText || '');
      setParsedPages(data.pages || []);
      setSourceType(data.sourceType || 'txt');
      setSourceName(data.sourceName || file.name);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'File parsing failed.');
    } finally {
      setParsingFile(false);
    }
  }

  function handleLoadSampleTranscript() {
    setFormError(null);
    setTitle(SAMPLE_DEMO_TRANSCRIPT.title);
    setProjectName(SAMPLE_DEMO_TRANSCRIPT.projectName);
    setDocumentType(SAMPLE_DEMO_TRANSCRIPT.documentType);
    setContentDate(SAMPLE_DEMO_TRANSCRIPT.contentDate);
    setSourceType(SAMPLE_DEMO_TRANSCRIPT.sourceType);
    setSourceName(SAMPLE_DEMO_TRANSCRIPT.sourceName);
    setExtractedText(SAMPLE_DEMO_TRANSCRIPT.extractedText);
    setParsedPages([{ pageNumber: 1, text: SAMPLE_DEMO_TRANSCRIPT.extractedText }]);
  }

  function resetForm() {
    setEditingDoc(null);
    setTitle('');
    setProjectName('');
    setDocumentType('meeting_transcript');
    setContentDate(new Date().toISOString().slice(0, 10));
    setSourceType('transcript');
    setSourceName('pasted-transcript.txt');
    setSourceIdInput('');
    setExtractedText('');
    setParsedPages([]);
    setFormError(null);
  }

  function handleStartEdit(docItem: VaultDocument) {
    setFormError(null);
    setEditingDoc(docItem);
    setTitle(docItem.title);
    setProjectName(docItem.projectName);
    setDocumentType(docItem.documentType);
    setContentDate(docItem.contentDate);
    setSourceType(docItem.sourceType);
    setSourceName(docItem.sourceName || 'pasted-transcript.txt');
    setSourceIdInput(docItem.sourceId || '');
    setExtractedText(docItem.extractedText || '');
    setParsedPages([]);
    setShowUpload(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function handleIngestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setVaultNotice(null);

    if (!title.trim() || !projectName.trim() || !extractedText.trim()) {
      setFormError('Title, project name, and document content are required.');
      return;
    }

    setSubmitting(true);
    try {
      const savedTitle = title.trim();
      const result = editingDoc
        ? await replaceDocument({
            user,
            workspaceId,
            existingDoc: editingDoc,
            title,
            projectName,
            documentType,
            contentDate,
            sourceType,
            sourceName: sourceName || 'manual-transcript.txt',
            sourceId: sourceIdInput.trim() || undefined,
            extractedText,
            pages: parsedPages.length > 0 ? parsedPages : undefined,
          })
        : await ingestDocument({
            user,
            workspaceId,
            title,
            projectName,
            documentType,
            contentDate,
            sourceType,
            sourceName: sourceName || 'manual-transcript.txt',
            sourceId: sourceIdInput.trim() || undefined,
            extractedText,
            pages: parsedPages.length > 0 ? parsedPages : undefined,
          });

      setShowUpload(false);
      resetForm();
      await onRefresh();
      if (result.warnings.length > 0 || result.processingStatus === 'awaiting_ai') {
        setVaultNotice({
          tone: 'warning',
          message: `"${savedTitle}" was saved and indexed for Echo Ask (${
            result.indexingStatus === 'indexed_semantic' ? 'semantic' : 'local keyword'
          } index). ${result.warnings.join(' ')}`,
        });
      }
      if (result.discoveriesCount > 0 || result.contradictionsCount > 0) {
        onDiscoveryTriggered(result.discoveriesCount, result.contradictionsCount);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingDoc
            ? 'Failed to replace document.'
            : 'Failed to ingest document.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryAi(docItem: VaultDocument) {
    setFormError(null);
    setVaultNotice(null);
    setRetryingDocId(docItem.id);
    try {
      const result = await retryDocumentAiAnalysis(user, workspaceId, docItem);
      await onRefresh();
      if (result.warnings.length > 0 || result.processingStatus === 'awaiting_ai') {
        setVaultNotice({
          tone: 'warning',
          message: `"${docItem.title}" remains saved and indexed. ${result.warnings.join(' ')}`,
        });
      } else {
        setVaultNotice({
          tone: 'success',
          message: `Completed AI analysis and indexing for "${docItem.title}".`,
        });
      }
      if (result.discoveriesCount > 0 || result.contradictionsCount > 0) {
        onDiscoveryTriggered(result.discoveriesCount, result.contradictionsCount);
      }
    } catch (err) {
      setVaultNotice({
        tone: 'warning',
        message: err instanceof Error ? err.message : `Failed to retry analysis for "${docItem.title}".`,
      });
    } finally {
      setRetryingDocId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDocumentAndArtifacts(user, workspaceId, deleteTarget);
      if (editingDoc?.id === deleteTarget.id) {
        setShowUpload(false);
        resetForm();
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Echo Vault</h1>
          <p className="text-sm text-slate-400">
            Ingest PDF, TXT, Markdown documents or meeting transcripts. Every upload is indexed
            for semantic retrieval and scanned by Echo Radar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showUpload && editingDoc) {
              resetForm();
              return;
            }
            if (!showUpload) {
              resetForm();
            }
            setFormError(null);
            setShowUpload((v) => !v);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Document</span>
        </button>
      </div>

      {vaultNotice && (
        <div
          className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs leading-relaxed ${
            vaultNotice.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          <span>{vaultNotice.message}</span>
          <button
            type="button"
            onClick={() => setVaultNotice(null)}
            aria-label="Dismiss notice"
            className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload / Edit / Paste Transcript Drawer */}
      {showUpload && (
        <form
          onSubmit={handleIngestSubmit}
          className="p-6 rounded-xl bg-[#0D1326] border border-white/15 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <h2 className="text-base font-semibold text-white">
              {editingDoc ? `Edit & Re-index: ${editingDoc.title}` : 'Ingest Organizational Knowledge'}
            </h2>
            <div className="flex items-center gap-3">
              {!editingDoc && (
                <button
                  type="button"
                  onClick={handleLoadSampleTranscript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/30 text-xs font-medium text-violet-200 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load Sample Nova Incident Transcript</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowUpload(false);
                  resetForm();
                }}
                aria-label="Close upload form"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {formError}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Document Title</label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Nova Gateway Incident Sync"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Project Name</label>
              <input
                type="text"
                required
                maxLength={100}
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g., Nova, Atlas, Orion"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Content Date</label>
              <input
                type="date"
                required
                value={contentDate}
                onChange={(e) => setContentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Document Type</label>
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Source Identifier (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={sourceIdInput}
                onChange={(e) => setSourceIdInput(e.target.value)}
                placeholder="e.g., JIRA-4821, ADR-019"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Upload PDF, TXT, or Markdown File (Optional)
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#070B16] hover:bg-white/[0.04] border border-dashed border-white/20 text-xs text-slate-300 cursor-pointer transition-colors">
                {parsingFile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                    <span>Extracting file text...</span>
                  </>
                ) : (
                  <>
                    <FileUp className="w-4 h-4 text-violet-400" />
                    <span>{sourceName !== 'pasted-transcript.txt' ? sourceName : 'Select .pdf, .txt, or .md'}</span>
                  </>
                )}
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.markdown"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Document Content or Meeting Transcript
            </label>
            <textarea
              required
              rows={8}
              value={extractedText}
              onChange={(e) => {
                setExtractedText(e.target.value);
                setParsedPages([]);
              }}
              placeholder="Paste meeting transcript, postmortem notes, or upload a file above..."
              className="w-full p-3 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-xs text-slate-200 font-mono leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowUpload(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-slate-300 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || parsingFile}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? editingDoc
                    ? 'Re-indexing & Updating Knowledge...'
                    : 'Analyzing & Scanning Echo Radar...'
                  : editingDoc
                    ? 'Save & Re-index Document'
                    : 'Ingest & Run Echo Radar'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Project Filter */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search titles, summaries, or extracted text..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#0D1326] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1326] border border-white/10 overflow-x-auto">
          {projects.map((proj) => (
            <button
              key={proj}
              type="button"
              onClick={() => setProjectFilter(proj)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                projectFilter === proj
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {proj === 'ALL' ? 'All Projects' : proj}
            </button>
          ))}
        </div>
      </div>

      {/* Document Library */}
      {filteredDocs.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#0D1326] border border-white/10 text-center space-y-3">
          <FolderArchive className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-white">No documents match your current view</p>
          <p className="text-xs text-slate-400">
            Add a document or meeting transcript to begin building your searchable organizational memory.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredDocs.map((docItem) => {
            const statusBadge = getVaultDocumentStatusBadge(docItem);
            const topics = Array.isArray(docItem.topics) ? docItem.topics : [];
            const canRetryAi =
              docItem.processingStatus === 'awaiting_ai' ||
              docItem.processingStatus === 'failed' ||
              docItem.radarStatus === 'skipped_quota' ||
              docItem.radarStatus === 'failed';
            const isRetryingThis = retryingDocId === docItem.id;

            return (
              <div
                key={docItem.id}
                className="p-5 rounded-xl bg-[#0D1326] border border-white/10 hover:border-white/20 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 min-w-0 truncate">
                      <span className="text-slate-200 font-medium">{docItem.projectName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{(docItem.documentType || 'other').replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{docItem.contentDate}</span>
                    </div>
                    <span className={`shrink-0 ${statusBadge.className}`}>{statusBadge.label}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectDocument(docItem)}
                    className="text-left text-base font-semibold text-white hover:text-violet-300 transition-colors cursor-pointer"
                  >
                    {docItem.title}
                  </button>

                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                    {docItem.summary || (docItem.extractedText || '').slice(0, 200)}
                  </p>

                  {docItem.statusNote && (
                    <p className="text-[11px] text-amber-300/90 leading-snug line-clamp-2">
                      {docItem.statusNote}
                    </p>
                  )}

                  {topics.length > 0 && (
                    <p className="text-xs text-slate-400 truncate">
                      {topics.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onInspectDocument(docItem)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Inspect Text &amp; Details</span>
                  </button>

                  <div className="flex items-center gap-3">
                    {canRetryAi && (
                      <button
                        type="button"
                        disabled={isRetryingThis}
                        onClick={() => void handleRetryAi(docItem)}
                        className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRetryingThis ? 'animate-spin' : ''}`} />
                        <span>{isRetryingThis ? 'Retrying...' : 'Retry AI'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStartEdit(docItem)}
                      aria-label={`Edit or replace ${docItem.title}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-violet-300 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit / Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(docItem)}
                      aria-label={`Delete ${docItem.title}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0D1326] border border-white/15 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">Delete Document &amp; Knowledge</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Are you sure you want to permanently remove{' '}
              <span className="text-white font-medium">&ldquo;{deleteTarget.title}&rdquo;</span>?
              This will also remove its indexed embeddings, decisions, discoveries, and graph links.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{deleting ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
