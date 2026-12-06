import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Search,
} from 'lucide-react';
import type { DecisionContradiction, VaultDocument } from '../types/echo.ts';
import { runGuardianRescan, updateContradictionStatus } from '../services/workspaceService.ts';

interface ConflictsModuleProps {
  workspaceId: string;
  user: User;
  contradictions: DecisionContradiction[];
  documents: VaultDocument[];
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument, pageNumber?: number, excerpt?: string) => void;
  onNavigateTimeline: () => void;
}

export function ConflictsModule({
  workspaceId,
  user,
  contradictions,
  documents,
  onRefresh,
  onInspectDocument,
  onNavigateTimeline,
}: ConflictsModuleProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contradictions.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.decisionATitle.toLowerCase().includes(q) ||
        c.decisionBTitle.toLowerCase().includes(q) ||
        c.decisionAProject.toLowerCase().includes(q) ||
        c.decisionBProject.toLowerCase().includes(q) ||
        c.explanation.toLowerCase().includes(q)
      );
    });
  }, [contradictions, statusFilter, searchQuery]);

  async function handleStatusChange(
    item: DecisionContradiction,
    nextStatus: 'open' | 'reviewed' | 'resolved',
  ) {
    setUpdatingId(item.id);
    setActionError(null);
    try {
      await updateContradictionStatus(workspaceId, item.id, nextStatus, user);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update conflict status.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRescan() {
    setIsScanning(true);
    setActionError(null);
    setScanMessage(null);
    try {
      const result = await runGuardianRescan(user, workspaceId);
      await onRefresh();
      setScanMessage(`Scanned ${result.scannedDecisions} decisions. Detected ${result.detectedConflicts} possible conflicts; saved ${result.savedConflicts} new conflicts.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Guardian scan failed. Please retry.');
    } finally {
      setIsScanning(false);
    }
  }

  function openSourceById(docId: string) {
    const docMatch = documents.find((d) => d.id === docId);
    if (docMatch) {
      onInspectDocument(docMatch, 1);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Guardian</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Identify possible contradictions and conflicts between past and newer decisions for
            team review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isScanning || updatingId !== null}
            onClick={() => void handleRescan()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Search className="w-3.5 h-3.5" />
            {isScanning ? 'Scanning decisions...' : 'Rescan Decisions'}
          </button>
        <button
          type="button"
          onClick={onNavigateTimeline}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-[#1F2436] dark:text-slate-200 text-xs font-medium transition-colors self-start cursor-pointer"
        >
          <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Open Echo Timeline</span>
        </button>
        </div>
      </div>

      {/* Transparency Banner */}
      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 flex items-start gap-3">
        <Info className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
        <p className="text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
          These alerts highlight <strong>possible conflicts</strong> that require human review.
          ECHO NEXUS never deletes or silently overwrites older records—both statements stay preserved
          with their original dates and source documents.
        </p>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conflicts by decision, project, or explanation..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] self-start">
          {(['all', 'open', 'reviewed', 'resolved'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setStatusFilter(mode)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === mode
                  ? 'bg-white text-violet-700 shadow-xs dark:bg-[#7C3AED] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {scanMessage && (
        <div role="status" className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-700 dark:bg-indigo-500/10 dark:border-indigo-500/30 dark:text-indigo-200">
          {scanMessage}
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
          {actionError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-2.5">
          <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {contradictions.length === 0
              ? 'No saved decision conflicts'
              : 'No conflicts match this filter'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Run Rescan Decisions to check existing records for possible conflicts. Saved alerts appear here for human review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isUpdating = updatingId === item.id;
            return (
              <article
                key={item.id}
                className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1F2436]">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        item.status === 'resolved'
                          ? 'text-emerald-500'
                          : item.status === 'reviewed'
                            ? 'text-indigo-500'
                            : 'text-amber-500'
                      }`}
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      Possible conflict between two dated records
                    </span>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-md capitalize ${
                        item.status === 'resolved'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : item.status === 'reviewed'
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.status !== 'reviewed' && (
                      <button
                        type="button"
                        disabled={isUpdating || isScanning}
                        onClick={() => void handleStatusChange(item, 'reviewed')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Mark as Reviewed
                      </button>
                    )}
                    {item.status !== 'resolved' ? (
                      <button
                        type="button"
                        disabled={isUpdating || isScanning}
                        onClick={() => void handleStatusChange(item, 'resolved')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Mark as Resolved
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isUpdating || isScanning}
                        onClick={() => void handleStatusChange(item, 'open')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Reopen for Review
                      </button>
                    )}
                  </div>
                </div>

                {/* Side-by-side comparison */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                        Statement A
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.decisionADate} · {item.decisionAProject}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {item.decisionATitle}
                    </p>
                    <button
                      type="button"
                      onClick={() => openSourceById(item.decisionADocumentId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span className="truncate">Open source: {item.decisionADocumentTitle}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Statement B
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.decisionBDate} · {item.decisionBProject}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {item.decisionBTitle}
                    </p>
                    <button
                      type="button"
                      onClick={() => openSourceById(item.decisionBDocumentId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span className="truncate">Open source: {item.decisionBDocumentTitle}</span>
                    </button>
                  </div>
                </div>

                {/* Explanation & Suggested Next Actions */}
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-[#1F2436] space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Why this was flagged
                  </p>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {item.explanation}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    Suggested next step: Review both source documents with the project owners, confirm
                    which policy is active today, and mark the older decision as superseded in Echo
                    Timeline if needed.
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
