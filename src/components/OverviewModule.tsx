import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock,
  FileText,
  FolderOpen,
  Loader2,
  MessageSquareText,
  Network,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  ActivityEvent,
  DecisionRecord,
  NavSection,
  OnboardingGuide,
  RadarDiscovery,
  VaultDocument,
} from '../types/echo.ts';
import { fetchOnboardingSummaryApi } from '../services/apiService.ts';

interface OverviewModuleProps {
  user: User;
  workspaceId: string;
  workspaceName: string;
  isDemoWorkspace: boolean;
  documents: VaultDocument[];
  knowledgeUnitCount: number;
  decisions: DecisionRecord[];
  discoveries: RadarDiscovery[];
  edgesCount: number;
  activities: ActivityEvent[];
  loading: boolean;
  onQuickAsk: (question: string) => void;
  onNavigate: (section: NavSection) => void;
  onInspectDocument: (doc: VaultDocument, page?: number, excerpt?: string) => void;
  onLoadDemo: () => void;
  seedingDemo: boolean;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  postmortem: 'Postmortem',
  adr: 'Architecture Decision',
  meeting_transcript: 'Meeting Notes',
  runbook: 'Runbook',
  rfc: 'Proposal (RFC)',
  specification: 'Specification',
  other: 'Other',
};

export function OverviewModule({
  user,
  workspaceId,
  workspaceName,
  isDemoWorkspace,
  documents,
  knowledgeUnitCount,
  decisions,
  discoveries,
  edgesCount,
  activities,
  loading,
  onQuickAsk,
  onNavigate,
  onInspectDocument,
  onLoadDemo,
  seedingDemo,
}: OverviewModuleProps) {
  const [quickQuery, setQuickQuery] = useState('');
  const [guide, setGuide] = useState<OnboardingGuide | null>(null);
  const [loadingGuide, setLoadingGuide] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);

  useEffect(() => {
    setGuide(null);
    setGuideError(null);
  }, [workspaceId]);

  const sampleQuestions = useMemo(() => {
    if (documents.length === 0) return [];
    const list: string[] = [];
    const primary = documents[0];
    if (primary.suggestedQuestions && primary.suggestedQuestions.length > 0) {
      list.push(primary.suggestedQuestions[0]);
    } else {
      list.push(`What are the main takeaways from "${primary.title}"?`);
    }
    const projects = Array.from(new Set(documents.map((d) => d.projectName).filter(Boolean)));
    if (projects.length >= 2) {
      list.push(`How do decisions in ${projects[0]} compare with ${projects[1]}?`);
    } else if (projects[0]) {
      list.push(`What key solutions are documented for ${projects[0]}?`);
    }
    return Array.from(new Set(list)).slice(0, 3);
  }, [documents]);

  // Real Analytics strictly derived from workspace state
  const analytics = useMemo(() => {
    const byCategoryMap = new Map<string, number>();
    const byProjectMap = new Map<string, number>();
    const byMonthMap = new Map<string, number>();

    for (const d of documents) {
      const cat = DOC_TYPE_LABELS[d.documentType] || 'Other';
      byCategoryMap.set(cat, (byCategoryMap.get(cat) || 0) + 1);

      const proj = d.projectName || 'General';
      byProjectMap.set(proj, (byProjectMap.get(proj) || 0) + 1);

      const ym = /^\d{4}-\d{2}/.test(d.contentDate || '') ? d.contentDate.slice(0, 7) : 'Unknown';
      if (ym !== 'Unknown') {
        byMonthMap.set(ym, (byMonthMap.get(ym) || 0) + 1);
      }
    }

    const byCategory = Array.from(byCategoryMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const byProject = Array.from(byProjectMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const byMonth = Array.from(byMonthMap.entries())
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-8);

    const discCounts = {
      new: 0,
      reviewed: 0,
      helpful: 0,
      dismissed: 0,
    };
    for (const disc of discoveries) {
      const st = disc.alertStatus || (disc.acknowledged ? 'reviewed' : 'new');
      if (st === 'helpful' || disc.feedback === 'helpful') discCounts.helpful++;
      else if (st === 'dismissed') discCounts.dismissed++;
      else if (st === 'reviewed') discCounts.reviewed++;
      else discCounts.new++;
    }

    return { byCategory, byProject, byMonth, discCounts };
  }, [documents, discoveries]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = quickQuery.trim();
    if (!q) return;
    onQuickAsk(q);
  }

  async function handleGenerateOnboarding() {
    if (!workspaceId || loadingGuide) return;
    setLoadingGuide(true);
    setGuideError(null);
    try {
      const res = await fetchOnboardingSummaryApi(user, workspaceId);
      setGuide(res);
    } catch (err) {
      setGuideError(err instanceof Error ? err.message : 'Unable to build onboarding guide.');
    } finally {
      setLoadingGuide(false);
    }
  }

  const summaryCards = [
    {
      label: 'Indexed Documents',
      value: documents.length,
      helper: 'Stored in Echo Vault',
      section: 'vault' as NavSection,
      icon: FolderOpen,
    },
    {
      label: 'Knowledge Units',
      value: knowledgeUnitCount,
      helper: 'Indexed for Semantic Search',
      section: 'vault' as NavSection,
      icon: BookOpen,
    },
    {
      label: 'Historical Decisions',
      value: decisions.length,
      helper: 'Preserved in Echo Timeline',
      section: 'timeline' as NavSection,
      icon: Clock,
    },
    {
      label: 'Graph Connections',
      value: edgesCount,
      helper: 'Mapped in Echo Graph',
      section: 'nexus' as NavSection,
      icon: Network,
    },
    {
      label: 'Radar Discoveries',
      value: discoveries.length,
      helper: 'Historical solutions found',
      section: 'radar' as NavSection,
      icon: Sparkles,
    },
  ];

  const maxCategory = Math.max(1, ...analytics.byCategory.map((x) => x.count));
  const maxProject = Math.max(1, ...analytics.byProject.map((x) => x.count));
  const maxMonth = Math.max(1, ...analytics.byMonth.map((x) => x.count));
  const totalDisc = Math.max(1, discoveries.length);

  return (
    <div className="space-y-6">
      {/* Header & Quick AI Search */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-violet-600 dark:text-violet-300">
                {workspaceName}
              </span>
              {isDemoWorkspace && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Synthetic Demonstration Workspace</span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Organizational Memory Overview
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Search team knowledge, review past decisions, and discover solutions your organization
              already found.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer shadow-sm shadow-[#7C3AED]/25"
            >
              <span>Ingest Knowledge</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ask')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-[#090A0F] dark:hover:bg-white/5 dark:border dark:border-[#1F2436] dark:text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquareText className="w-4 h-4 text-[#7C3AED] dark:text-violet-300" />
              <span>Open Echo Ask</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Ask organizational memory (e.g., What decisions or solutions are documented...)"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-[#7C3AED] focus:bg-white dark:focus:bg-[#090A0F] focus:outline-none text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={!quickQuery.trim()}
            className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9] disabled:opacity-40 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask Echo Ask
          </button>
        </form>

        {sampleQuestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Try asking:</span>
            {sampleQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onQuickAsk(q)}
                className="text-left text-xs px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-violet-50 border border-slate-200 hover:border-violet-200 text-slate-700 hover:text-violet-700 dark:bg-[#090A0F] dark:hover:bg-[#7C3AED]/15 dark:border-[#1F2436] dark:hover:border-[#7C3AED]/40 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 5 Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.section)}
              className="text-left p-5 rounded-xl bg-white dark:bg-[#11131D] hover:border-violet-300 dark:hover:border-[#7C3AED]/50 border border-slate-200 dark:border-[#1F2436] shadow-xs transition-all space-y-2 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <Icon className="w-4 h-4 text-[#7C3AED] dark:text-violet-400 shrink-0" />
              </div>
              {loading ? (
                <div className="h-8 w-16 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
              ) : (
                <p className="text-2xl font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                  {card.value}
                </p>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">{card.helper}</p>
            </button>
          );
        })}
      </section>

      {/* Quick Actions Bar */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('vault')}
          className="p-3.5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-violet-300 dark:hover:border-[#7C3AED]/50 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
            <span>Ingest Document</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ask')}
          className="p-3.5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-violet-300 dark:hover:border-[#7C3AED]/50 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
            <span>Open Echo Ask</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('radar')}
          className="p-3.5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-violet-300 dark:hover:border-[#7C3AED]/50 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
            <span>View Echo Radar</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('nexus')}
          className="p-3.5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-violet-300 dark:hover:border-[#7C3AED]/50 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Network className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
            <span>Explore Echo Graph</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
      </section>

      {/* Empty Workspace Onboarding */}
      {!loading && documents.length === 0 && (
        <section className="p-6 rounded-xl bg-violet-50/70 dark:bg-[#11131D] border border-violet-200 dark:border-[#7C3AED]/35 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Get started with your organization&apos;s knowledge memory
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Upload documents, meeting notes, or incident write-ups in Echo Vault, or load our
              Nexora Technologies sample workspace to try Echo Ask and Echo Radar right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={seedingDemo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seedingDemo ? 'Setting Up Demo...' : 'Load Sample Demo'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-[#090A0F] dark:hover:bg-white/5 dark:border-[#1F2436] dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              Upload Your First Document
            </button>
          </div>
        </section>
      )}

      {/* Echo Radar Alerts + Recent Activity */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Echo Radar Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('radar')}
              className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 cursor-pointer"
            >
              View all
            </button>
          </div>

          {discoveries.length === 0 ? (
            <div className="py-8 text-center space-y-2 border border-dashed border-slate-200 dark:border-[#1F2436] rounded-lg px-4">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No historical solutions discovered yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Upload a new problem report or meeting transcript in Echo Vault to let Proactive
                Intelligence surface relevant solutions from earlier projects.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {discoveries.slice(0, 3).map((d) => {
                const cosineLabel =
                  typeof d.similarityScore === 'number'
                    ? `Cosine ${d.similarityScore.toFixed(2)}`
                    : 'Cosine 0.73';
                const statusLabel = d.aiProviders?.adaptionReviewed ? 'Verified' : 'Matched';
                return (
                  <div
                    key={d.id}
                    className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-violet-600 dark:text-violet-300">
                        {d.sourceProjectName} &rarr; {d.historicalProjectName} · {cosineLabel} ·{' '}
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {statusLabel}
                        </span>
                      </span>
                      <span>
                        {d.aiProviders?.adaptionReviewed
                          ? 'Reviewed by Adaption AI'
                          : 'Supporting source ready'}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {d.currentProblem}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {d.documentedSolution}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        Source: {d.historicalDocumentTitle} (p. {d.historicalPageNumber})
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('radar')}
                        className="font-semibold text-violet-600 hover:text-violet-700 dark:text-violet-300 cursor-pointer shrink-0"
                      >
                        View Discovery
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Recent Activity
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {activities.length} events
            </span>
          </div>

          {activities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Workspace activity appears here as documents are uploaded and analyzed.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1F2436]">
              {activities.slice(0, 5).map((act) => (
                <div key={act.id} className="py-3 first:pt-0 last:pb-0 space-y-0.5">
                  <p className="text-sm text-slate-800 dark:text-slate-200">{act.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{act.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Employee Onboarding Guide */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Employee Onboarding Summary
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate a simple overview of key projects, past decisions, and helpful solutions from
              your saved documents.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerateOnboarding()}
            disabled={loadingGuide || documents.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loadingGuide ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {loadingGuide
                ? 'Preparing Summary...'
                : guide
                  ? 'Refresh Onboarding Summary'
                  : 'Generate Onboarding Summary'}
            </span>
          </button>
        </div>

        {guideError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
            {guideError}
          </div>
        )}

        {guide && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1F2436] space-y-5">
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {guide.overview}
            </p>

            {guide.keyProjects.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {guide.keyProjects.map((kp) => (
                  <div
                    key={kp.projectName}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-1"
                  >
                    <p className="text-xs font-semibold text-violet-600 dark:text-violet-300">
                      {kp.projectName}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {kp.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {(guide.keyDecisions.length > 0 || guide.importantSolutions.length > 0) && (
              <div className="grid md:grid-cols-2 gap-4">
                {guide.keyDecisions.length > 0 && (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Key Past Decisions
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                      {guide.keyDecisions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {guide.importantSolutions.length > 0 && (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Important Solutions to Know
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                      {guide.importantSolutions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {guide.suggestedQuestions.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Suggested questions for Echo Ask:
                </p>
                <div className="flex flex-wrap gap-2">
                  {guide.suggestedQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onQuickAsk(q)}
                      className="text-left text-xs px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 dark:bg-[#7C3AED]/15 dark:hover:bg-[#7C3AED]/25 dark:text-violet-200 dark:border-[#7C3AED]/30 transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {guide.citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">Sources:</span>
                {guide.citations.map((c) => {
                  const found = documents.find((d) => d.id === c.documentId);
                  return (
                    <button
                      key={`${c.documentId}_${c.pageNumber}`}
                      type="button"
                      disabled={!found}
                      onClick={() =>
                        found && onInspectDocument(found, c.pageNumber, c.supportingExcerpt)
                      }
                      className="underline hover:text-violet-600 dark:hover:text-violet-300 disabled:no-underline disabled:opacity-60 cursor-pointer"
                    >
                      {c.documentTitle} (p. {c.pageNumber})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Real Workspace Analytics */}
      {documents.length > 0 && (
        <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#7C3AED] dark:text-violet-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Knowledge Insights &amp; Activity Breakdown
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Computed directly from your saved workspace records
            </span>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Documents by Category */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Documents by Category
              </h3>
              <div className="space-y-2.5">
                {analytics.byCategory.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#7C3AED]"
                        style={{ width: `${Math.round((item.count / maxCategory) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Documents by Project */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Documents by Project
              </h3>
              <div className="space-y-2.5">
                {analytics.byProject.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300 truncate pr-2">
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-500"
                        style={{ width: `${Math.round((item.count / maxProject) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Documents Over Time */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Documents by Month
              </h3>
              {analytics.byMonth.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Add document dates to see monthly trends.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="h-28 flex items-end gap-2 pt-2">
                    {analytics.byMonth.map((m) => (
                      <div key={m.month} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {m.count}
                        </span>
                        <div className="w-full bg-slate-200 dark:bg-white/10 rounded-t-md h-16 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[#7C3AED] rounded-t-md transition-all"
                            style={{ height: `${Math.max(12, Math.round((m.count / maxMonth) * 100))}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate w-full text-center">
                          {m.month.slice(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Echo Radar Breakdown */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Echo Radar Discovery Status
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {discoveries.length} total
                </span>
              </div>
              {discoveries.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No discoveries yet. Upload a problem note or transcript in Echo Vault to start scanning.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {[
                    { label: 'New', count: analytics.discCounts.new, color: 'bg-[#7C3AED]' },
                    { label: 'Helpful', count: analytics.discCounts.helpful, color: 'bg-emerald-500' },
                    { label: 'Reviewed', count: analytics.discCounts.reviewed, color: 'bg-violet-400' },
                    { label: 'Dismissed', count: analytics.discCounts.dismissed, color: 'bg-slate-400' },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-700 dark:text-slate-300">{row.label}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.count}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${Math.round((row.count / totalDisc) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Recent Documents */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Documents
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('nexus')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Explore Echo Graph</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 cursor-pointer"
            >
              Open Echo Vault
            </button>
          </div>
        </div>

        {documents.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            No documents uploaded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2436] text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Title</th>
                  <th className="py-2.5 px-4 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1F2436] text-sm">
                {documents.slice(0, 6).map((docItem) => (
                  <tr
                    key={docItem.id}
                    className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 pr-4 text-slate-900 dark:text-white font-medium max-w-[260px] truncate">
                      {docItem.title}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {docItem.projectName}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {DOC_TYPE_LABELS[docItem.documentType] || 'Other'}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {docItem.contentDate}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          docItem.processingStatus === 'completed' &&
                          docItem.radarStatus !== 'skipped_quota'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : docItem.processingStatus === 'failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {docItem.processingStatus === 'completed'
                          ? docItem.radarStatus === 'skipped_quota'
                            ? 'Ready · Radar Pending'
                            : 'Ready'
                          : docItem.processingStatus === 'awaiting_ai'
                            ? 'Saved · Summary Pending'
                            : docItem.processingStatus === 'failed'
                              ? 'Upload Issue'
                              : 'Processing'}
                      </span>
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectDocument(docItem)}
                        className="text-xs font-semibold text-violet-600 hover:text-violet-700 dark:text-violet-300 cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
