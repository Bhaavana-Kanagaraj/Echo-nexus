import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FolderOpen,
  HelpCircle,
  MessageSquareText,
  Network,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { NavSection } from '../types/echo.ts';

interface HelpModuleProps {
  onNavigate: (section: NavSection) => void;
}

const GUIDE_CARDS: Array<{
  title: string;
  section: NavSection;
  cta: string;
  icon: typeof FolderOpen;
  description: string;
  steps: string[];
}> = [
  {
    title: '1. Echo Vault (Knowledge Ingestion)',
    section: 'vault',
    cta: 'Open Echo Vault',
    icon: FolderOpen,
    description:
      'Store meeting notes, incident write-ups, guidelines, and project documents in one organized workspace.',
    steps: [
      'Drag and drop a PDF, TXT, or Markdown file, or paste meeting notes directly.',
      'Add a clear title, project name, and date so your team can sort and trace records easily.',
      'Knowledge Ingestion extracts key insights, indexes Knowledge Units, and triggers Echo Radar.',
    ],
  },
  {
    title: '2. Echo Ask (Semantic Search)',
    section: 'ask',
    cta: 'Open Echo Ask',
    icon: MessageSquareText,
    description:
      'Ask plain-English questions about organizational knowledge using Semantic Search and follow up naturally.',
    steps: [
      'Filter by a specific project or search across All Projects.',
      'Click any source card beneath an answer to jump straight to the matching page and quote.',
      'If your documents do not contain enough evidence, Echo Ask tells you clearly instead of guessing.',
    ],
  },
  {
    title: '3. Echo Radar (Proactive Intelligence)',
    section: 'radar',
    cta: 'Open Echo Radar',
    icon: Sparkles,
    description:
      'Historical Knowledge Discovery automatically checks if another team solved a similar issue before.',
    steps: [
      'Gemini retrieves strong candidate insights across your other projects.',
      'When enabled, Adaption AI reviews whether each past solution is genuinely relevant.',
      'Mark discoveries as Helpful, Not Helpful, Reviewed, or Dismissed to keep your team focused.',
    ],
  },
  {
    title: '4. Echo Timeline & Echo Guardian',
    section: 'conflicts',
    cta: 'Open Echo Guardian',
    icon: AlertTriangle,
    description:
      'Understand why decisions were made over time and catch possible contradictions before they cause rework.',
    steps: [
      'Echo Timeline preserves chronological decisions without silently overwriting older records.',
      'Echo Guardian flags possible contradictions between newer and older records for human review.',
      'Open either source document in one click to confirm which policy applies today.',
    ],
  },
  {
    title: '5. Echo Nexus (Knowledge Graph)',
    section: 'nexus',
    cta: 'Open Echo Nexus',
    icon: Network,
    description:
      'Visualize connections between organizational knowledge—projects, documents, problems, solutions, decisions, and Echo Radar discoveries.',
    steps: [
      'Filter by project, node type, or keyword to focus on the topic you care about.',
      'Click any node to inspect its summary, connected links, and original document.',
    ],
  },
  {
    title: '6. Settings, About & AI Status',
    section: 'settings',
    cta: 'Open Settings',
    icon: ShieldCheck,
    description:
      'Customize light or dark mode, manage notifications, inspect About ECHO NEXUS, check AI service health, or try the sample demo workspace.',
    steps: [
      'Update your display name or password and choose which alerts you want to receive.',
      'Load the Nexora Technologies Demo Workspace to explore ready-made sample documents.',
    ],
  },
];

export function HelpModule({ onNavigate }: HelpModuleProps) {
  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Help &amp; Support
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Plain-English guide to using ECHO NEXUS modules: Echo Vault, Echo Ask, Echo Radar,
            Echo Timeline, Echo Nexus, and Echo Guardian.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>About ECHO NEXUS</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('timeline')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-[#1F2436] dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Open Echo Timeline</span>
          </button>
        </div>
      </div>

      {/* Responsible AI & Privacy Note */}
      <div className="p-5 rounded-xl bg-indigo-50 border border-indigo-200 dark:bg-indigo-500/10 dark:border-indigo-500/30 flex items-start gap-3">
        <HelpCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-300 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
          <p className="font-semibold text-slate-900 dark:text-white">
            How ECHO NEXUS handles your data &amp; answers
          </p>
          <p>
            Every workspace is private to your signed-in account. Answers cite exact uploaded documents
            and page numbers, Adaption AI reviews run statelessly without retaining your files, and
            conflict flags always leave final decisions to people on your team.
          </p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {GUIDE_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <section
              key={card.title}
              className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-100 dark:border-indigo-500/30 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {card.title}
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {card.description}
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {card.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(card.section)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200 cursor-pointer self-start"
              >
                <span>{card.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </section>
          );
        })}
      </div>
    </div>
  );
}
