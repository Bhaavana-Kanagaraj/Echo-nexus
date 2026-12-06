import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FolderOpen,
  MessageSquareText,
  Network,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { NavSection } from '../types/echo.ts';

interface AboutEchoNexusProps {
  user: User;
  onNavigate: (section: NavSection) => void;
}

const CAPABILITIES: Array<{
  section: NavSection;
  title: string;
  description: string;
  icon: typeof FolderOpen;
  accent: string;
}> = [
  {
    section: 'vault',
    title: 'Echo Vault',
    description:
      'Ingest postmortems, ADRs, runbooks, and meeting transcripts into page-indexed organizational memory.',
    icon: FolderOpen,
    accent: 'text-sky-500 dark:text-sky-400',
  },
  {
    section: 'ask',
    title: 'Echo Ask',
    description:
      'Research historical decisions and outages with inline clickable citations and verified page excerpts.',
    icon: MessageSquareText,
    accent: 'text-[#7C3AED] dark:text-violet-400',
  },
  {
    section: 'nexus',
    title: 'Echo Nexus',
    description:
      'Explore an interactive knowledge graph linking services, postmortems, decisions, and prevention runbooks.',
    icon: Network,
    accent: 'text-cyan-500 dark:text-cyan-400',
  },
  {
    section: 'radar',
    title: 'Echo Radar',
    description:
      'Automatically detect when new incidents resemble past problems solved by other teams.',
    icon: Sparkles,
    accent: 'text-fuchsia-500 dark:text-fuchsia-400',
  },
  {
    section: 'timeline',
    title: 'Echo Timeline',
    description:
      'Chronological architectural decision ledger tracking reasoning, owners, and superseded choices.',
    icon: Clock,
    accent: 'text-emerald-500 dark:text-emerald-400',
  },
  {
    section: 'conflicts',
    title: 'Echo Guardian',
    description:
      'Continuously surfaces contradictions and policy drift between handover docs and active ADRs.',
    icon: AlertTriangle,
    accent: 'text-amber-500 dark:text-amber-400',
  },
];

export function AboutEchoNexus({ user, onNavigate }: AboutEchoNexusProps) {
  return (
    <div className="space-y-6 max-w-5xl">
      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-violet-50 dark:bg-[#7C3AED]/15 border border-violet-200 dark:border-[#7C3AED]/40 text-xs font-semibold text-violet-700 dark:text-violet-300">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Proactive Organizational Intelligence</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white tracking-tight">
          ECHO NEXUS — Never solve the same problem twice.
        </h1>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
          Welcome, <span className="font-semibold text-slate-900 dark:text-white">{user.displayName || user.email || 'Workspace Member'}</span>. ECHO NEXUS transforms scattered engineering postmortems, architecture decision records (ADRs), and operational runbooks into a connected, evidence-grounded memory across Atlas, Nova, and Core Platform.
        </p>

        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('nexus')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Network className="w-3.5 h-3.5" />
            <span>Open Echo Nexus Graph</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ask')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#090A0F] dark:hover:bg-white/[0.06] border border-slate-200 dark:border-[#1F2436] text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-cyan-500" />
            <span>Query Echo Ask</span>
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {CAPABILITIES.map((cap) => {
          const Icon = cap.icon;
          return (
            <button
              key={cap.section}
              type="button"
              onClick={() => onNavigate(cap.section)}
              className="text-left p-5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] hover:border-[#7C3AED]/50 transition-colors space-y-2.5 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-5 h-5 ${cap.accent}`} />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#7C3AED] dark:group-hover:text-violet-400 transition-colors" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {cap.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {cap.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
