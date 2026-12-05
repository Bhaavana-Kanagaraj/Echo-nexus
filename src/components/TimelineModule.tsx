import { useMemo, useState } from 'react';
import { AlertTriangle, Clock, FileText } from 'lucide-react';
import type { DecisionContradiction, DecisionRecord, VaultDocument } from '../types/echo.ts';
import {
  updateContradictionStatus,
  updateDecisionStatus,
} from '../services/workspaceService.ts';

interface TimelineModuleProps {
  workspaceId: string;
  decisions: DecisionRecord[];
  contradictions: DecisionContradiction[];
  documents: VaultDocument[];
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument, pageNumber?: number, excerpt?: string) => void;
}

export function TimelineModule({
  workspaceId,
  decisions,
  contradictions,
  documents,
  onRefresh,
  onInspectDocument,
}: TimelineModuleProps) {
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const projects = useMemo(() => {
    return ['ALL', ...Array.from(new Set(decisions.map((d) => d.projectName))).sort()];
  }, [decisions]);

  const sortedDecisions = useMemo(() => {
    const filtered = decisions.filter(
      (d) => projectFilter === 'ALL' || d.projectName === projectFilter,
    );
    return [...filtered].sort((a, b) =>
      sortOrder === 'desc'
        ? b.decisionDate.localeCompare(a.decisionDate)
        : a.decisionDate.localeCompare(b.decisionDate),
    );
  }, [decisions, projectFilter, sortOrder]);

  async function handleStatusChange(
    dec: DecisionRecord,
    nextStatus: 'active' | 'superseded' | 'historical',
  ) {
    setUpdatingId(dec.id);
    try {
      await updateDecisionStatus(workspaceId, dec.id, nextStatus);
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleContradictionToggle(
    c: DecisionContradiction,
    nextStatus: 'open' | 'resolved',
  ) {
    setUpdatingId(c.id);
    try {
      await updateContradictionStatus(workspaceId, c.id, nextStatus);
      await onRefresh();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Echo Timeline</h1>
          <p className="text-sm text-slate-400">
            Chronological log of architectural and operational decisions preserved across project
            history without overwriting older records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1326] border border-white/10">
            {projects.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProjectFilter(p)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  projectFilter === p ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {p === 'ALL' ? 'All Projects' : p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
            className="px-3 py-2 rounded-lg bg-[#0D1326] border border-white/10 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
          </button>
        </div>
      </div>

      {/* Echo Guardian: Potential Decision Contradictions */}
      {contradictions.length > 0 && (
        <section className="p-5 rounded-xl bg-[#0D1326] border border-amber-500/35 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm font-semibold text-white">
                Echo Guardian — Potential Decision Tensions ({contradictions.length})
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              Flagged for human review · Older records remain preserved
            </span>
          </div>

          <div className="space-y-3">
            {contradictions.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-lg bg-[#070B16] border border-white/10 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs text-amber-300 font-medium">
                    Potential conflict between dated organizational decisions
                  </span>
                  <select
                    value={c.status}
                    disabled={updatingId === c.id}
                    onChange={(e) =>
                      void handleContradictionToggle(c, e.target.value as 'open' | 'resolved')
                    }
                    aria-label="Contradiction review status"
                    className="px-2.5 py-1 rounded-md bg-[#0D1326] border border-white/10 text-xs text-slate-300 self-start sm:self-auto"
                  >
                    <option value="open">Open for Review</option>
                    <option value="resolved">Reviewed / Reconciled</option>
                  </select>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">{c.explanation}</p>

                <div className="grid md:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => openSourceById(c.decisionADocumentId)}
                    className="text-left p-3 rounded-lg bg-white/[0.03] hover:bg-violet-600/10 border border-white/10 space-y-1 cursor-pointer"
                  >
                    <p className="text-xs font-mono tabular-nums text-violet-300">
                      {c.decisionADate} · {c.decisionAProject}
                    </p>
                    <p className="text-xs font-medium text-white">{c.decisionATitle}</p>
                    <p className="text-xs text-slate-400 truncate">
                      Source: {c.decisionADocumentTitle}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openSourceById(c.decisionBDocumentId)}
                    className="text-left p-3 rounded-lg bg-white/[0.03] hover:bg-violet-600/10 border border-white/10 space-y-1 cursor-pointer"
                  >
                    <p className="text-xs font-mono tabular-nums text-slate-300">
                      {c.decisionBDate} · {c.decisionBProject}
                    </p>
                    <p className="text-xs font-medium text-white">{c.decisionBTitle}</p>
                    <p className="text-xs text-slate-400 truncate">
                      Source: {c.decisionBDocumentTitle}
                    </p>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {sortedDecisions.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#0D1326] border border-white/10 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-white">No dated decisions recorded yet</p>
          <p className="text-xs text-slate-400">
            Decisions extracted from ADRs, postmortems, RFCs, and meeting transcripts will appear
            here chronologically.
          </p>
        </div>
      ) : (
        <div className="relative pl-6 space-y-5 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-white/15">
          {sortedDecisions.map((dec) => (
            <div key={dec.id} className="relative">
              <div className="absolute -left-[21px] top-6 w-2.5 h-2.5 rounded-full bg-violet-500 border-2 border-[#070B16]" />

              <div className="p-5 rounded-xl bg-[#0D1326] border border-white/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono tabular-nums text-violet-300 font-medium">
                      {dec.decisionDate}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-200 font-medium">{dec.projectName}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        dec.status === 'active'
                          ? 'text-emerald-400'
                          : dec.status === 'superseded'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }
                    >
                      {dec.status}
                    </span>
                  </div>

                  <select
                    value={dec.status}
                    disabled={updatingId === dec.id}
                    onChange={(e) =>
                      void handleStatusChange(
                        dec,
                        e.target.value as 'active' | 'superseded' | 'historical',
                      )
                    }
                    aria-label="Decision status"
                    className="px-2.5 py-1 rounded-md bg-[#070B16] border border-white/10 text-xs text-slate-300 focus:outline-none focus:border-violet-500/60 self-start sm:self-auto"
                  >
                    <option value="active">Active</option>
                    <option value="superseded">Superseded</option>
                    <option value="historical">Historical</option>
                  </select>
                </div>

                <h2 className="text-base font-semibold text-white">{dec.title}</h2>

                <p className="text-sm text-slate-300 leading-relaxed">{dec.reasoning}</p>

                {dec.excerpt && (
                  <p className="text-xs text-slate-400 italic leading-relaxed">
                    &ldquo;{dec.excerpt}&rdquo;
                  </p>
                )}

                <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => openSourceById(dec.documentId, dec.excerpt)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Original Source: {dec.documentTitle}</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
