import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FileText,
  FileUp,
  FolderOpen,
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
  initialFilter?: { search?: string; project?: string } | null;
  onClearInitialFilter?: () => void;
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument) => void;
  onDiscoveryTriggered: (count: number, contradictionsCount: number) => void;
}

const DOC_TYPES: Array<{ value: DocumentType; label: string }> = [
  { value: 'postmortem', label: 'Incident Write-Up' },
  { value: 'adr', label: 'Decision Record' },
  { value: 'meeting_transcript', label: 'Meeting Notes' },
  { value: 'runbook', label: 'How-To Guide / Runbook' },
  { value: 'rfc', label: 'Proposal (RFC)' },
  { value: 'specification', label: 'Specification' },
  { value: 'other', label: 'Other Document' },
];

const DOC_TYPE_LABEL_MAP = Object.fromEntries(DOC_TYPES.map((t) => [t.value, t.label]));

function getDocumentStatusBadge(docItem: VaultDocument): { label: string; className: string } {
  if (docItem.processingStatus === 'processing') {
    return { label: 'Summarizing & Checking...', className: 'text-amber-600 dark:text-amber-300' };
  }
  if (docItem.processingStatus === 'failed') {
    return { label: 'Upload Issue — Retry', className: 'text-rose-600 dark:text-rose-400' };
  }
  if (docItem.processingStatus === 'awaiting_ai') {
    return { label: 'Saved — AI Summary Pending', className: 'text-amber-600 dark:text-amber-300' };
  }
  if (docItem.radarStatus === 'skipped_quota') {
    return { label: 'Ready · Smart Scan Pending', className: 'text-amber-600 dark:text-amber-300' };
  }
  return { label: 'Ready', className: 'text-emerald-600 dark:text-emerald-400' };
}

export function VaultModule({
  user,
  workspaceId,
  documents,
  initialFilter,
  onClearInitialFilter,
  onRefresh,
  onInspectDocument,
  onDiscoveryTriggered,
}: VaultModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'title' | 'project'>('newest');
  const [showUpload, setShowUpload] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    if (initialFilter) {
      if (initialFilter.search !== undefined) setSearchQuery(initialFilter.search);
      if (initialFilter.project) setProjectFilter(initialFilter.project);
      onClearInitialFilter?.();
    }
  }, [initialFilter, onClearInitialFilter]);

  // Upload form state
  const [title, setTitle] = useState('');
  const [projectName, setProjectName] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('meeting_transcript');
  const [contentDate, setContentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [sourceType, setSourceType] = useState<SourceType>('transcript');
  const [sourceName, setSourceName] = useState('pasted-notes.txt');
  const [sourceIdInput, setSourceIdInput] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [parsedPages, setParsedPages] = useState<Array<{ pageNumber: number; text: string }>>([]);

  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStage, setUploadStage] = useState<'reading' | 'analyzing' | 'saving' | null>(null);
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
    const list = documents.filter((d) => {
      if (projectFilter !== 'ALL' && d.projectName !== projectFilter) return false;
      if (categoryFilter !== 'ALL' && d.documentType !== categoryFilter) return false;
      if (!q) return true;
      return (
        (d.title || '').toLowerCase().includes(q) ||
        (d.projectName || '').toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        (d.summary || '').toLowerCase().includes(q) ||
        (d.extractedText || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return (a.contentDate || '').localeCompare(b.contentDate || '');
      if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
      if (sortBy === 'project') return (a.projectName || '').localeCompare(b.projectName || '');
      return (b.contentDate || '').localeCompare(a.contentDate || '');
    });
  }, [documents, projectFilter, categoryFilter, searchQuery, sortBy]);

  async function processSelectedFile(file: File) {
    setFormError(null);
    if (file.size > 10 * 1024 * 1024) {
      setFormError('File exceeds the 10 MB upload limit. Please upload a smaller PDF, TXT, or MD file.');
      return;
    }
    setParsingFile(true);
    setUploadStage('reading');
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
      setFormError(err instanceof Error ? err.message : 'Could not read the selected file.');
    } finally {
      setParsingFile(false);
      setUploadStage(null);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  }

  function handleLoadSampleTranscript() {
    setFormError(null);
    setTitle(SAMPLE_DEMO_TRANSCRIPT.title);
    setProjectName(SAMPLE_DEMO_TRANSCRIPT.projectName);
    setDocumentType(SAMPLE_DEMO_TRANSCRIPT.documentType);
    setContentDate(SAMPLE_DEMO_TRANSCRIPT.contentDate);
    setDescription('Sample team sync transcript to demonstrate Echo Radar Historical Knowledge Discovery.');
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
    setDescription('');
    setSourceType('transcript');
    setSourceName('pasted-notes.txt');
    setSourceIdInput('');
    setExtractedText('');
    setParsedPages([]);
    setFormError(null);
    setUploadStage(null);
  }

  function handleStartEdit(docItem: VaultDocument) {
    setFormError(null);
    setEditingDoc(docItem);
    setTitle(docItem.title);
    setProjectName(docItem.projectName);
    setDocumentType(docItem.documentType);
    setContentDate(docItem.contentDate);
    setDescription(docItem.description || '');
    setSourceType(docItem.sourceType);
    setSourceName(docItem.sourceName || 'pasted-notes.txt');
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
      setFormError('Please provide a document title, project name, and text content.');
      return;
    }

    setSubmitting(true);
    setUploadStage('analyzing');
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
            description,
            sourceType,
            sourceName: sourceName || 'manual-notes.txt',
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
            description,
            sourceType,
            sourceName: sourceName || 'manual-notes.txt',
            sourceId: sourceIdInput.trim() || undefined,
            extractedText,
            pages: parsedPages.length > 0 ? parsedPages : undefined,
          });

      setUploadStage('saving');
      setShowUpload(false);
      resetForm();
      await onRefresh();
      if (result.warnings.length > 0 || result.processingStatus === 'awaiting_ai') {
        setVaultNotice({
          tone: 'warning',
          message: `"${savedTitle}" was saved for search. ${result.warnings.join(' ')}`,
        });
      } else {
        setVaultNotice({
          tone: 'success',
          message: `"${savedTitle}" uploaded via Knowledge Ingestion, summarized, and checked in Echo Radar.`,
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
            ? 'Could not update this document.'
            : 'Could not upload this document.',
      );
    } finally {
      setSubmitting(false);
      setUploadStage(null);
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
          message: `"${docItem.title}" is saved. ${result.warnings.join(' ')}`,
        });
      } else {
        setVaultNotice({
          tone: 'success',
          message: `Completed summary and Echo Radar check for "${docItem.title}".`,
        });
      }
      if (result.discoveriesCount > 0 || result.contradictionsCount > 0) {
        onDiscoveryTriggered(result.discoveriesCount, result.contradictionsCount);
      }
    } catch (err) {
      setVaultNotice({
        tone: 'warning',
        message: err instanceof Error ? err.message : `Could not finish AI summary for "${docItem.title}".`,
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
      setFormError(err instanceof Error ? err.message : 'Could not delete document.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Vault</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage your organization&apos;s documents. Upload PDF, text, or Markdown files for
            Knowledge Ingestion, Knowledge Units indexing in Echo Ask, and Echo Radar checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showUpload && editingDoc) {
              resetForm();
              return;
            }
            if (!showUpload) resetForm();
            setFormError(null);
            setShowUpload((v) => !v);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Upload Document</span>
        </button>
      </div>

      {vaultNotice && (
        <div
          className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs leading-relaxed ${
            vaultNotice.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
              : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200'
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

      {/* Upload / Edit Form */}
      {showUpload && (
        <form
          onSubmit={handleIngestSubmit}
          className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-white/15 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1F2436]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingDoc ? `Edit & Update: ${editingDoc.title}` : 'Upload Organization Document'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports PDF, TXT, and Markdown files, or pasted notes.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {!editingDoc && (
                <button
                  type="button"
                  onClick={handleLoadSampleTranscript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 dark:border-indigo-500/30 dark:text-indigo-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load Sample Incident Notes</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowUpload(false);
                  resetForm();
                }}
                aria-label="Close upload form"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
              {formError}
            </div>
          )}

          {/* Drag & Drop File Upload */}
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed transition-colors cursor-pointer ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10'
                : 'border-slate-300 hover:border-indigo-400 bg-slate-50/70 dark:border-white/15 dark:bg-[#090A0F]'
            }`}
          >
            {parsingFile ? (
              <>
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Reading document text...
                </span>
              </>
            ) : (
              <>
                <FileUp className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                <div className="text-center">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    {sourceName !== 'pasted-notes.txt'
                      ? `Selected: ${sourceName}`
                      : 'Drag and drop a file here, or click to browse'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    PDF, TXT, or Markdown (.pdf, .txt, .md)
                  </p>
                </div>
              </>
            )}
            <input
              type="file"
              accept=".pdf,.txt,.md,.markdown"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Document Title
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Nova Gateway Sync Notes"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Project or Team
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g., Nova, Atlas, HR"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Document Date
              </label>
              <input
                type="date"
                required
                value={contentDate}
                onChange={(e) => setContentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reference Code (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={sourceIdInput}
                onChange={(e) => setSourceIdInput(e.target.value)}
                placeholder="e.g., DOC-42 or Ticket-19"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Short Description (Optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief context for colleagues"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Document Text
            </label>
            <textarea
              required
              rows={7}
              value={extractedText}
              onChange={(e) => {
                setExtractedText(e.target.value);
                setParsedPages([]);
              }}
              placeholder="Paste document text or meeting notes here, or upload a file above..."
              className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-xs text-slate-800 dark:text-slate-200 font-mono leading-relaxed"
            />
          </div>

          {uploadStage && (
            <div className="flex items-center gap-3 text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 px-4 py-2.5 rounded-lg">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                {uploadStage === 'reading'
                  ? 'Step 1 of 3: Reading uploaded file...'
                  : uploadStage === 'analyzing'
                    ? 'Step 2 of 3: Running Knowledge Ingestion, indexing Knowledge Units, and checking Echo Radar...'
                    : 'Step 3 of 3: Saving to Echo Vault...'}
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowUpload(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 text-sm transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || parsingFile}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? editingDoc
                    ? 'Updating Document...'
                    : 'Uploading & Checking...'
                  : editingDoc
                    ? 'Save Changes'
                    : 'Upload to Echo Vault'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Search, Filters & Sort */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, summary, or text..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter by project"
            className="px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            {projects.map((proj) => (
              <option key={proj} value={proj}>
                {proj === 'ALL' ? 'All Projects' : proj}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Categories</option>
            {DOC_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'title' | 'project')}
            aria-label="Sort documents"
            className="px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
            <option value="project">Project A–Z</option>
          </select>
        </div>
      </div>

      {/* Document Library */}
      {filteredDocs.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No documents match your filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload a file or meeting notes to build your team&apos;s searchable memory.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredDocs.map((docItem) => {
            const statusBadge = getDocumentStatusBadge(docItem);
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
                className="p-5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-slate-300 dark:hover:border-white/20 shadow-xs transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2 min-w-0 truncate">
                      <span className="text-slate-800 dark:text-slate-200 font-medium">
                        {docItem.projectName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{DOC_TYPE_LABEL_MAP[docItem.documentType] || 'Other'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{docItem.contentDate}</span>
                    </div>
                    <span className={`shrink-0 font-medium ${statusBadge.className}`}>
                      {statusBadge.label}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectDocument(docItem)}
                    className="text-left text-base font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                  >
                    {docItem.title}
                  </button>

                  {docItem.description && (
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 line-clamp-1">
                      {docItem.description}
                    </p>
                  )}

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                    {docItem.summary || (docItem.extractedText || '').slice(0, 200)}
                  </p>

                  {docItem.statusNote && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-snug line-clamp-2">
                      {docItem.statusNote}
                    </p>
                  )}

                  {topics.length > 0 && (
                    <p className="text-xs text-slate-400 truncate">
                      {topics.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#1F2436] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onInspectDocument(docItem)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open &amp; Read</span>
                  </button>

                  <div className="flex items-center gap-3">
                    {canRetryAi && (
                      <button
                        type="button"
                        disabled={isRetryingThis}
                        onClick={() => void handleRetryAi(docItem)}
                        className="inline-flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 dark:text-amber-300 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRetryingThis ? 'animate-spin' : ''}`} />
                        <span>{isRetryingThis ? 'Retrying...' : 'Retry AI'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStartEdit(docItem)}
                      aria-label={`Edit ${docItem.title}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(docItem)}
                      aria-label={`Delete ${docItem.title}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#11131D] border border-slate-200 dark:border-white/15 rounded-xl p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Delete Document
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Are you sure you want to permanently remove{' '}
              <span className="text-slate-900 dark:text-white font-semibold">
                &ldquo;{deleteTarget.title}&rdquo;
              </span>
              ? This also removes its Knowledge Units, Echo Timeline decisions, Echo Radar discoveries,
              and Echo Graph connections.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 text-sm cursor-pointer"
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
                <span>{deleting ? 'Deleting...' : 'Delete Document'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
