import { useState } from 'react';
import { ArrowRight, Clock, FileText, Network, Radar, Search, Sparkles } from 'lucide-react';
import type {
  ActivityEvent,
  DecisionRecord,
  NavSection,
  RadarDiscovery,
  VaultDocument,
} from '../types/echo.ts';

interface OverviewModuleProps {
  workspaceName: string;
  isDemoWorkspace: boolean;
  documents: VaultDocument[];
  knowledgeUnitCount: number;
  decisions: DecisionRecord[];
  edgesCount: number;
  discoveries: RadarDiscovery[];
  activities: ActivityEvent[];
  loading: boolean;
  onQuickAsk: (question: string) => void;
  onNavigate: (section: NavSection) => void;
  onInspectDocument: (doc: VaultDocument) => void;
  onLoadDemo: () => void;
  seedingDemo: boolean;
}

export function OverviewModule({
  workspaceName,
  isDemoWorkspace,
  documents,
  knowledgeUnitCount,
  decisions,
  edgesCount,
  discoveries,
  activities,
  loading,
  onQuickAsk,
  onNavigate,
  onInspectDocument,
  onLoadDemo,
  seedingDemo,
}: OverviewModuleProps) {
  const [quickQuery, setQuickQuery] = useState('');

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = quickQuery.trim();
    if (!q) return;
    onQuickAsk(q);
  }

  const searchPlaceholder =
    documents.length > 0
      ? `Ask organizational memory (e.g., What decisions or solutions are documented in ${documents[0].projectName}?)`
      : 'Ask organizational memory across your uploaded documents...';

  const metrics = [
    { label: 'Indexed Documents', value: documents.length, section: 'vault' as NavSection },
    { label: 'Knowledge Units', value: knowledgeUnitCount, section: 'vault' as NavSection },
    { label: 'Historical Decisions', value: decisions.length, section: 'timeline' as NavSection },
    { label: 'Graph Connections', value: edgesCount, section: 'nexus' as NavSection },
    { label: 'Radar Discoveries', value: discoveries.length, section: 'radar' as NavSection },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Quick AI Search */}
      <div className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{workspaceName}</span>
              {isDemoWorkspace && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-violet-300">Synthetic Demonstration Workspace</span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-semibold text-white">Organizational Memory Overview</h1>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('vault')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Ingest Knowledge</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={!quickQuery.trim()}
            className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask Echo
          </button>
        </form>
      </div>

      {/* Real Computed Telemetry Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {metrics.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.section)}
            className="text-left p-4 rounded-xl bg-[#0D1326] hover:bg-[#121A33] border border-white/10 transition-colors space-y-1.5 cursor-pointer"
          >
            <p className="text-xs text-slate-400">{m.label}</p>
            {loading ? (
              <div className="h-8 w-14 rounded bg-white/10 animate-pulse" />
            ) : (
              <p className="text-2xl font-semibold text-white font-mono tabular-nums">{m.value}</p>
            )}
          </button>
        ))}
      </div>

      {/* Empty Workspace Onboarding */}
      {!loading && documents.length === 0 && (
        <div className="p-6 rounded-xl bg-[#0D1326] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-base font-semibold text-white">
              Your organizational memory workspace is ready
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Upload engineering postmortems, architecture decision records, or meeting transcripts
              in Echo Vault, or initialize the clearly labeled Nexora Technologies synthetic demo
              workspace (Projects Atlas, Nova, and Orion) to evaluate Echo Radar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={seedingDemo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seedingDemo ? 'Indexing Demo Workspace...' : 'Load Nexora Demo'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              Upload Document
            </button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Echo Radar Alerts */}
        <div className="lg:col-span-7 p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radar className="w-4 h-4 text-violet-400" />
              <h2 className="text-base font-semibold text-white">Echo Radar Alerts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('radar')}
              className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
            >
              View all
            </button>
          </div>

          {discoveries.length === 0 ? (
            <div className="py-8 text-center space-y-2 border border-dashed border-white/10 rounded-lg px-4">
              <p className="text-sm text-slate-300">No proactive discoveries triggered yet</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Upload a new meeting transcript or incident note in Echo Vault to automatically
                surface matching historical solutions across projects.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {discoveries.slice(0, 3).map((d) => (
                <div
                  key={d.id}
                  onClick={() => onNavigate('radar')}
                  className="p-4 rounded-lg bg-[#070B16] hover:bg-white/[0.04] border border-white/10 transition-colors space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {d.sourceProjectName} &rarr; {d.historicalProjectName}
                    </span>
                    <span className="font-mono tabular-nums text-violet-300">
                      Cosine {d.similarityScore.toFixed(2)} · Verified
                    </span>
                  </div>
                  <p className="text-sm font-medium text-white">{d.currentProblem}</p>
                  <p className="text-xs text-slate-300 line-clamp-2">{d.documentedSolution}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-5 p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <h2 className="text-base font-semibold text-white">Recent Activity</h2>
            </div>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {activities.length} events
            </span>
          </div>

          {activities.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Workspace activity will appear here as documents are indexed.
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {activities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-3 first:pt-0 last:pb-0 space-y-0.5">
                  <p className="text-sm text-slate-200">{act.title}</p>
                  <p className="text-xs text-slate-400">{act.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Documents */}
      <div className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-400" />
            <h2 className="text-base font-semibold text-white">Recent Documents</h2>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('nexus')}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Inspect Graph</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
            >
              Open Echo Vault
            </button>
          </div>
        </div>

        {documents.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No documents stored yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Title</th>
                  <th className="py-2.5 px-4 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {documents.slice(0, 6).map((docItem) => (
                  <tr
                    key={docItem.id}
                    onClick={() => onInspectDocument(docItem)}
                    className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <td className="py-3 pr-4 text-white font-medium max-w-[320px] truncate">
                      {docItem.title}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {docItem.projectName}
                    </td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {docItem.documentType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {docItem.contentDate}
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <span
                        className={`text-xs ${
                          docItem.processingStatus === 'completed' &&
                          docItem.radarStatus !== 'skipped_quota'
                            ? 'text-emerald-400'
                            : docItem.processingStatus === 'failed'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {docItem.processingStatus === 'completed'
                          ? docItem.radarStatus === 'skipped_quota'
                            ? 'Indexed · Radar Deferred'
                            : 'Saved & Indexed'
                          : docItem.processingStatus === 'awaiting_ai'
                            ? 'Indexed · Awaiting AI'
                            : docItem.processingStatus === 'failed'
                              ? 'Failed'
                              : 'Processing'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
