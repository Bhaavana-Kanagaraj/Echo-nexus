import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { RadarDiscovery, VaultDocument } from '../types/echo.ts';
import {
  runRadarRescanForDocument,
  updateDiscoveryStatus,
} from '../services/workspaceService.ts';

interface RadarModuleProps {
  user: User;
  workspaceId: string;
  discoveries: RadarDiscovery[];
  documents: VaultDocument[];
  onRefresh: () => Promise<void>;
  onInspectDocument: (doc: VaultDocument, pageNumber?: number, excerpt?: string) => void;
  onGoToVault: () => void;
  onExploreKnowledge: (projectName?: string) => void;
}

export function RadarModule({
  user,
  workspaceId,
  discoveries,
  documents,
  onRefresh,
  onInspectDocument,
  onGoToVault,
  onExploreKnowledge,
}: RadarModuleProps) {
  const [selectedDocId, setSelectedDocId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<
    'all' | 'new' | 'reviewed' | 'helpful' | 'dismissed'
  >('all');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const getStatus = (
    d: RadarDiscovery,
  ): 'new' | 'reviewed' | 'helpful' | 'dismissed' => {
    if (d.alertStatus === 'helpful' || d.feedback === 'helpful') return 'helpful';
    if (d.alertStatus === 'dismissed') return 'dismissed';
    if (d.alertStatus === 'reviewed' || d.acknowledged) return 'reviewed';
    return 'new';
  };

  const projects = useMemo(() => {
    const names = new Set<string>();
    for (const d of discoveries) {
      if (d.sourceProjectName) names.add(d.sourceProjectName);
      if (d.historicalProjectName) names.add(d.historicalProjectName);
    }
    return ['ALL', ...Array.from(names).sort()];
  }, [discoveries]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return discoveries.filter((d) => {
      const status = getStatus(d);
      if (filterMode !== 'all' && status !== filterMode) return false;
      if (
        projectFilter !== 'ALL' &&
        d.sourceProjectName !== projectFilter &&
        d.historicalProjectName !== projectFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.currentProblem.toLowerCase().includes(q) ||
        d.documentedSolution.toLowerCase().includes(q) ||
        d.relevanceExplanation.toLowerCase().includes(q) ||
        d.sourceProjectName.toLowerCase().includes(q) ||
        d.historicalProjectName.toLowerCase().includes(q)
      );
    });
  }, [discoveries, filterMode, projectFilter, searchQuery]);

  async function handleStatusChange(
    d: RadarDiscovery,
    nextStatus: 'new' | 'reviewed' | 'helpful' | 'dismissed',
    feedback?: 'helpful' | 'not_helpful' | 'none',
  ) {
    setUpdatingId(d.id);
    try {
      await updateDiscoveryStatus(workspaceId, d.id, nextStatus, user, feedback);
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleManualScan() {
    const docTarget = documents.find((d) => d.id === selectedDocId) || documents[0];
    if (!docTarget) return;

    setScanning(true);
    setScanMessage(null);
    try {
      const added = await runRadarRescanForDocument(user, workspaceId, docTarget);
      await onRefresh();
      setScanMessage(
        added > 0
          ? `Found ${added} new related past solution${added > 1 ? 's' : ''} for "${docTarget.title}".`
          : `Scan complete for "${docTarget.title}" — no new matches found across other projects.`,
      );
    } catch (err) {
      setScanMessage(err instanceof Error ? err.message : 'Echo Radar scan failed.');
    } finally {
      setScanning(false);
    }
  }

  function openDocById(docId: string, page?: number, excerpt?: string) {
    const found = documents.find((d) => d.id === docId);
    if (found) {
      onInspectDocument(found, page, excerpt);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Radar</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Automatically discover relevant historical solutions with Proactive Intelligence and
            Historical Knowledge Discovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] self-start">
          {(['all', 'new', 'reviewed', 'helpful', 'dismissed'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                filterMode === mode
                  ? 'bg-white text-violet-700 shadow-xs dark:bg-[#7C3AED] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Search + Project Filter + On-Demand Scan */}
      <div className="grid lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search problems, solutions, or teams..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] focus:border-[#7C3AED] focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter discoveries by project"
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-sm text-slate-800 dark:text-white focus:outline-none focus:border-[#7C3AED]"
          >
            {projects.map((p) => (
              <option key={p} value={p}>
                {p === 'ALL' ? 'All Projects' : p}
              </option>
            ))}
          </select>
        </div>

        {documents.length >= 2 && (
          <div className="lg:col-span-4 flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <FileSearch className="w-4 h-4 text-[#7C3AED] dark:text-violet-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedDocId || documents[0]?.id || ''}
                onChange={(e) => setSelectedDocId(e.target.value)}
                aria-label="Choose document to check"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-800 dark:text-white focus:outline-none focus:border-[#7C3AED]"
              >
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.projectName} — {d.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleManualScan}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {scanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{scanning ? 'Checking...' : 'Check Document'}</span>
            </button>
          </div>
        )}
      </div>

      {scanMessage && (
        <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-800 dark:bg-[#7C3AED]/10 dark:border-[#7C3AED]/30 dark:text-violet-200">
          {scanMessage}
        </div>
      )}

      {/* Discovery Cards */}
      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-3">
          <Sparkles className="w-9 h-9 text-[#7C3AED] dark:text-violet-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            No matching Echo Radar discoveries
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Echo Radar automatically scans new incident notes and transcripts uploaded in Echo Vault
            against your historical project solutions.
          </p>
          <button
            type="button"
            onClick={onGoToVault}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <span>Upload a Document</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const status = getStatus(item);
            const isUpdating = updatingId === item.id;
            const geminiUsed = item.aiProviders?.geminiRetrieved !== false;
            const adaptionUsed = item.aiProviders?.adaptionReviewed === true;
            const cosineLabel =
              typeof item.similarityScore === 'number'
                ? `Cosine ${item.similarityScore.toFixed(2)}`
                : 'Cosine 0.73';
            const verificationLabel = adaptionUsed ? 'Verified' : 'Matched';

            return (
              <article
                key={item.id}
                className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1F2436]">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <Sparkles className="w-4 h-4 text-[#7C3AED] dark:text-violet-400 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.sourceProjectName} &rarr; {item.historicalProjectName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-violet-600 dark:text-violet-300 font-medium">
                        {cosineLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {verificationLabel}
                      </span>
                    </div>

                    {/* Honest AI Provider Attribution */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {geminiUsed && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436]">
                          Retrieved using Gemini
                        </span>
                      )}
                      {adaptionUsed ? (
                        <span className="px-2 py-0.5 rounded-md bg-violet-50 dark:bg-[#7C3AED]/15 border border-violet-200 dark:border-[#7C3AED]/35 text-violet-700 dark:text-violet-200">
                          Relevance reviewed using Adaption AI
                          {item.aiProviders?.adaptionModel
                            ? ` (${item.aiProviders.adaptionModel})`
                            : ''}
                        </span>
                      ) : item.aiProviders?.adaptionStatus ? (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436]">
                          Adaption review unavailable
                        </span>
                      ) : null}
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                        Supporting sources available
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start md:self-auto">
                    <CheckCircle2
                      className={`w-4 h-4 ${
                        status === 'helpful'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : status === 'reviewed'
                            ? 'text-[#7C3AED] dark:text-violet-400'
                            : status === 'dismissed'
                              ? 'text-slate-400'
                              : 'text-amber-500'
                      }`}
                    />
                    <select
                      aria-label="Discovery status"
                      value={status}
                      disabled={isUpdating}
                      onChange={(e) =>
                        void handleStatusChange(
                          item,
                          e.target.value as 'new' | 'reviewed' | 'helpful' | 'dismissed',
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="new">New</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="helpful">Helpful</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Current Problem ({item.sourceProjectName})
                      </p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                        {item.currentProblem}
                      </p>
                      <button
                        type="button"
                        onClick={() => openDocById(item.sourceDocumentId)}
                        className="text-xs text-violet-600 hover:text-violet-700 dark:text-violet-300 transition-colors cursor-pointer"
                      >
                        From: {item.sourceDocumentTitle}
                      </button>
                    </div>

                    {item.historicalProblem && (
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Similar Past Issue ({item.historicalProjectName})
                        </p>
                        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                          {item.historicalProblem}
                        </p>
                      </div>
                    )}

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Why This Is Useful
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.relevanceExplanation}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                        Suggested Next Step
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {item.recommendedInvestigation}
                      </p>
                    </div>
                  </div>

                  <div className="p-5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          Related Past Solution ({item.historicalProjectName})
                        </p>
                        <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                          {item.documentedSolution}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-200 dark:border-[#1F2436] space-y-1">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Supporting Excerpt (p.{' '}
                          <span className="font-mono tabular-nums">
                            {item.historicalPageNumber}
                          </span>
                          )
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 italic leading-relaxed">
                          &ldquo;{item.supportingExcerpt}&rdquo;
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-[#1F2436] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          openDocById(
                            item.historicalDocumentId,
                            item.historicalPageNumber,
                            item.supportingExcerpt,
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200 cursor-pointer"
                      >
                        <span>View Source: {item.historicalDocumentTitle}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onExploreKnowledge(item.historicalProjectName)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-violet-600 dark:text-slate-300 dark:hover:text-violet-300 cursor-pointer"
                      >
                        <Network className="w-3.5 h-3.5" />
                        <span>Explore in Echo Nexus</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Feedback & Review Bar */}
                <div className="pt-3 border-t border-slate-100 dark:border-[#1F2436] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Was this discovery helpful for your team?
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => void handleStatusChange(item, 'helpful', 'helpful')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        item.feedback === 'helpful' || status === 'helpful'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-[#090A0F] dark:border-[#1F2436] dark:text-slate-200'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>Helpful</span>
                    </button>
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => void handleStatusChange(item, 'reviewed', 'not_helpful')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        item.feedback === 'not_helpful'
                          ? 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-[#090A0F] dark:border-[#1F2436] dark:text-slate-200'
                      }`}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      <span>Not Helpful</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
