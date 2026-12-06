import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Info,
  Search,
} from 'lucide-react';
import type { DecisionContradiction, DecisionRecord, VaultDocument } from '../types/echo.ts';
import { updateDecisionStatus } from '../services/workspaceService.ts';

interface TimelineModuleProps {
  workspaceId: string;
  decisions: DecisionRecord[];
  contradictions: DecisionContradiction[];
  documents: VaultDocument[];
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument, pageNumber?: number, excerpt?: string) => void;
  onNavigateConflicts: () => void;
}

export function TimelineModule({
  workspaceId,
  decisions,
  contradictions,
  documents,
  onRefresh,
  onInspectDocument,
  onNavigateConflicts,
}: TimelineModuleProps) {
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const projects = useMemo(() => {
    return ['ALL', ...Array.from(new Set(decisions.map((d) => d.projectName))).sort()];
  }, [decisions]);

  const openConflictsCount = useMemo(
    () => contradictions.filter((c) => c.status === 'open').length,
    [contradictions],
  );

  const sortedDecisions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = decisions.filter((d) => {
      if (projectFilter !== 'ALL' && d.projectName !== projectFilter) return false;
      if (dateFrom && d.decisionDate < dateFrom) return false;
      if (dateTo && d.decisionDate > dateTo) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.projectName.toLowerCase().includes(q) ||
        d.reasoning.toLowerCase().includes(q) ||
        d.documentTitle.toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) =>
      sortOrder === 'desc'
        ? b.decisionDate.localeCompare(a.decisionDate)
        : a.decisionDate.localeCompare(b.decisionDate),
    );
  }, [decisions, projectFilter, searchQuery, dateFrom, dateTo, sortOrder]);

  async function handleStatusChange(
    dec: DecisionRecord,
    nextStatus: 'active' | 'superseded' | 'historical',
  ) {
    if (dec.status === nextStatus || updatingId) return;
    setUpdatingId(dec.id);
    setActionError(null);
    setStatusMessage(null);
    try {
      await updateDecisionStatus(workspaceId, dec.id, nextStatus);
      await onRefresh();
      setStatusMessage(`Decision status saved: ${nextStatus}. Original source preserved.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update decision status.');
    } finally {
      setUpdatingId(null);
    }
  }

  function openSourceById(docId: string, excerpt?: string) {
    const docMatch = documents.find((d) => d.id === docId);
    if (docMatch) {
      onInspectDocument(docMatch, 1, excerpt);
    }
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Echo Timeline
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Explore historical organizational decisions so teams always know why choices were made.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
          className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap self-start cursor-pointer"
        >
          {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
        </button>
      </div>

      {/* Preservation Notice & Open Conflict Alert Link */}
      <div className="grid lg:grid-cols-12 gap-3">
        <div
          className={`${
            openConflictsCount > 0 ? 'lg:col-span-8' : 'lg:col-span-12'
          } p-4 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] flex items-start gap-3`}
        >
          <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Past decisions remain preserved in full with their original dates and source documents—new
            documents never silently erase organizational history. Status is maintained by human review;
            check source authority and scope before marking a decision replaced. A newer date alone
            does not establish approval.
          </p>
        </div>

        {openConflictsCount > 0 && (
          <button
            type="button"
            onClick={onNavigateConflicts}
            className="lg:col-span-4 p-4 rounded-xl bg-amber-50 hover:bg-amber-100/80 dark:bg-amber-500/10 dark:hover:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {openConflictsCount} Echo Guardian Alert{openConflictsCount > 1 ? 's' : ''}
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
                  Review possible decision conflicts
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-200 shrink-0">
              Review &rarr;
            </span>
          </button>
        )}
      </div>

      {/* Search, Project, and Date Filters */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search decisions or reasoning..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          aria-label="Filter by project"
          className="px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-sm text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
        >
          {projects.map((p) => (
            <option key={p} value={p}>
              {p === 'ALL' ? 'All Projects' : p}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <label htmlFor="dec-date-from" className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
            From:
          </label>
          <input
            id="dec-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-mono text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="dec-date-to" className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
            To:
          </label>
          <input
            id="dec-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-mono text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {actionError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{actionError}</p>}
      {statusMessage && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-300">{statusMessage}</p>}

      {sortedDecisions.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No recorded decisions match this view
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Decisions extracted from uploaded documents, proposals, and meeting notes appear here in
            chronological order.
          </p>
        </div>
      ) : (
        <div className="relative pl-6 space-y-5 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-white/15">
          {sortedDecisions.map((dec) => {
            const isExpanded = Boolean(expandedIds[dec.id]);
            const relatedDecisions = decisions.filter(
              (other) => other.id !== dec.id && other.projectName === dec.projectName,
            );
            const hasConflict = contradictions.some(
              (c) => c.status === 'open' && (c.decisionAId === dec.id || c.decisionBId === dec.id),
            );

            return (
              <div key={dec.id} className="relative">
                <div className="absolute -left-[21px] top-6 w-2.5 h-2.5 rounded-full bg-[#7C3AED] dark:bg-violet-400 border-2 border-slate-50 dark:border-[#090A0F]" />

                <div className="p-5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-300 font-semibold">
                        {dec.decisionDate}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-800 dark:text-slate-200 font-medium">
                        {dec.projectName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium capitalize ${
                          dec.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : dec.status === 'superseded'
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {dec.status}
                      </span>
                      {hasConflict && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={onNavigateConflicts}
                            className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium hover:underline cursor-pointer"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Possible conflict</span>
                          </button>
                        </>
                      )}
                    </div>

                    <select
                      value={dec.status}
                      disabled={updatingId !== null}
                      onChange={(e) =>
                        void handleStatusChange(
                          dec,
                          e.target.value as 'active' | 'superseded' | 'historical',
                        )
                      }
                      aria-label="Decision status"
                      className="px-2.5 py-1 rounded-md bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 self-start sm:self-auto"
                    >
                      <option value="active">Active (review status)</option>
                      <option value="superseded">Superseded / Replaced</option>
                      <option value="historical">Historical Record</option>
                    </select>
                  </div>

                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {dec.title}
                  </h2>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {dec.reasoning}
                  </p>

                  {isExpanded && (
                    <div className="pt-2 space-y-3">
                      {dec.excerpt && (
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-600 dark:text-slate-300 italic leading-relaxed">
                          &ldquo;{dec.excerpt}&rdquo;
                        </div>
                      )}

                      {relatedDecisions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Related Decisions in {dec.projectName}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {relatedDecisions.slice(0, 4).map((rel) => (
                              <button
                                key={rel.id}
                                type="button"
                                onClick={() => openSourceById(rel.documentId, rel.excerpt)}
                                className="text-xs px-2.5 py-1 rounded-md bg-slate-50 hover:bg-indigo-50 dark:bg-white/5 dark:hover:bg-indigo-500/15 border border-slate-200 dark:border-[#1F2436] text-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                {rel.decisionDate} · {rel.title}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 dark:border-[#1F2436] flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openSourceById(dec.documentId, dec.excerpt)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Open Source: {dec.documentTitle}</span>
                    </button>

                    {(dec.excerpt || relatedDecisions.length > 0) && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(dec.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        <span>{isExpanded ? 'Hide Details' : 'Show Quote & Related'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
