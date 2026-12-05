import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Cpu,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  Lock,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Network,
  Play,
  Radar,
  Server,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/echo.ts';
import { fetchAiStatusApi, type AiStatusResponse } from '../services/apiService.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface AboutEchoNexusProps {
  user: User;
  onNavigate: (section: NavSection) => void;
}

interface SectionMeta {
  id: string;
  number: string;
  title: string;
  subtitle: string;
}

const SECTIONS: SectionMeta[] = [
  {
    id: 'hero',
    number: '01',
    title: 'ECHO NEXUS Overview',
    subtitle: 'Proactive Organizational Intelligence',
  },
  {
    id: 'problem',
    number: '02',
    title: 'The Organizational Memory Problem',
    subtitle: 'Why critical knowledge disappears across projects',
  },
  {
    id: 'solution',
    number: '03',
    title: 'Our Solution',
    subtitle: 'From passive folders to active organizational memory',
  },
  {
    id: 'modules',
    number: '04',
    title: 'Core Platform Modules',
    subtitle: 'Six integrated capabilities working together',
  },
  {
    id: 'workflow',
    number: '05',
    title: 'End-to-End Intelligence Workflow',
    subtitle: 'How every uploaded document becomes living memory',
  },
  {
    id: 'tech-stack',
    number: '06',
    title: 'Technology Stack',
    subtitle: 'Implemented architecture and deployment targets',
  },
  {
    id: 'dual-ai',
    number: '07',
    title: 'Dual-AI Architecture',
    subtitle: 'Google Gemini and Adaption AI in concert',
  },
  {
    id: 'echo-radar',
    number: '08',
    title: 'Primary Innovation: Echo Radar',
    subtitle: 'Proactive historical knowledge discovery',
  },
  {
    id: 'cloud-arch',
    number: '09',
    title: 'Interactive Cloud Architecture',
    subtitle: 'Security boundaries, data flow, and Cloud Run design',
  },
  {
    id: 'impact',
    number: '10',
    title: 'Real-World Impact',
    subtitle: 'Practical benefits for employees, managers, and teams',
  },
  {
    id: 'responsible-ai',
    number: '11',
    title: 'Responsible AI and Security',
    subtitle: 'Evidence grounding, isolation, and human review',
  },
  {
    id: 'closing',
    number: '12',
    title: 'Put ECHO NEXUS to Work',
    subtitle: 'Remember. Connect. Anticipate.',
  },
];

interface NetworkNodeInfo {
  id: string;
  x: number;
  y: number;
  label: string;
  category: string;
  color: string;
  description: string;
  links: string[];
}

const HERO_NETWORK_NODES: NetworkNodeInfo[] = [
  {
    id: 'proj_atlas',
    x: 92,
    y: 78,
    label: 'Project Atlas',
    category: 'Historical Project',
    color: '#818CF8',
    description: 'Earlier platform team that resolved connection pool exhaustion during peak load.',
    links: ['doc_atlas', 'sol_pool'],
  },
  {
    id: 'doc_atlas',
    x: 225,
    y: 52,
    label: 'Atlas Postmortem',
    category: 'Echo Vault Document',
    color: '#38BDF8',
    description: 'Indexed by page into Knowledge Units with problem, solution, and decision records.',
    links: ['proj_atlas', 'sol_pool', 'dec_pg'],
  },
  {
    id: 'sol_pool',
    x: 210,
    y: 158,
    label: 'Pool Sizing Fix',
    category: 'Documented Solution',
    color: '#34D399',
    description: 'Proven configuration fix discovered proactively when a new team hits similar errors.',
    links: ['doc_atlas', 'radar_match', 'prob_nova'],
  },
  {
    id: 'dec_pg',
    x: 345,
    y: 74,
    label: 'PgBouncer ADR',
    category: 'Echo Timeline Decision',
    color: '#A78BFA',
    description: 'Preserved architectural decision explaining why transaction pooling was adopted.',
    links: ['doc_atlas', 'radar_match'],
  },
  {
    id: 'radar_match',
    x: 280,
    y: 235,
    label: 'Echo Radar Match',
    category: 'Proactive Discovery',
    color: '#F472B6',
    description: 'Connects Project Nova incident symptoms with Project Atlas historical resolution.',
    links: ['sol_pool', 'dec_pg', 'prob_nova'],
  },
  {
    id: 'prob_nova',
    x: 95,
    y: 225,
    label: 'Project Nova',
    category: 'Active Incident',
    color: '#FBBF24',
    description: 'Newly uploaded team sync transcript triggers proactive cross-project discovery.',
    links: ['sol_pool', 'radar_match'],
  },
];

const HERO_EDGES: Array<[string, string]> = [
  ['proj_atlas', 'doc_atlas'],
  ['doc_atlas', 'sol_pool'],
  ['doc_atlas', 'dec_pg'],
  ['sol_pool', 'radar_match'],
  ['dec_pg', 'radar_match'],
  ['prob_nova', 'radar_match'],
  ['prob_nova', 'sol_pool'],
];

const PROBLEM_CARDS = [
  {
    id: 'scattered',
    title: 'Scattered Organizational Knowledge',
    summary: 'Critical context lives across disconnected PDFs, meeting transcripts, tickets, and personal folders.',
    detail:
      'Employees know someone documented the answer months ago, yet cannot remember which file or project directory contains it.',
  },
  {
    id: 'forgotten',
    title: 'Forgotten Past Decisions',
    summary: 'Teams revisit settled architectural debates because the original reasoning is missing.',
    detail:
      'Without preserved decision history, teams risk undoing intentional trade-offs or introducing conflicting policies.',
  },
  {
    id: 'repeated',
    title: 'Repeated Mistakes Across Projects',
    summary: 'One team spends days troubleshooting an issue another project resolved last year.',
    detail:
      'Passive keyword search only helps when someone already knows what solved the problem in another project.',
  },
  {
    id: 'turnover',
    title: 'Knowledge Loss from Turnover',
    summary: 'When experienced specialists change teams or leave, undocumented context walks out with them.',
    detail:
      'Capturing problems, decisions, and resolutions into structured memory preserves institutional continuity.',
  },
  {
    id: 'search_time',
    title: 'Wasted Search Time',
    summary: 'Specialists spend hours scanning long reports and chat threads to verify a single rule.',
    detail:
      'Semantic search with direct page citations delivers verified answers with supporting quotes immediately.',
  },
  {
    id: 'silos',
    title: 'Disconnected Projects & Policies',
    summary: 'Parallel initiatives adopt conflicting technical choices without realizing an overlap exists.',
    detail:
      'Knowledge graphs and automated conflict detection expose hidden cross-project dependencies early.',
  },
];

const SOLUTION_PILLARS = [
  {
    id: 'beyond_chat',
    title: 'Beyond Basic Document Chatbots',
    description:
      'Standard AI file Q&A waits passively for exact prompts. ECHO NEXUS structures documents into problems, solutions, decisions, and graph connections.',
  },
  {
    id: 'ingestion',
    title: 'Structured Knowledge Ingestion',
    description:
      'PDFs, Markdown specs, runbooks, and meeting notes are parsed by page, summarized, and indexed into Knowledge Units.',
  },
  {
    id: 'hybrid',
    title: 'Hybrid Semantic & Keyword Retrieval',
    description:
      'Combines Gemini vector embeddings with deterministic keyword and project-facet matching for higher recall on technical terms.',
  },
  {
    id: 'proactive',
    title: 'Proactive Historical Discovery',
    description:
      'Echo Radar automatically compares newly uploaded incidents against earlier projects—surfacing forgotten solutions without anyone asking.',
  },
  {
    id: 'timeline',
    title: 'Preserved Decision Intelligence',
    description:
      'Echo Timeline records why decisions happened and keeps older records intact rather than overwriting history.',
  },
  {
    id: 'guardian',
    title: 'Possible Conflict Detection',
    description:
      'Echo Guardian compares newer decisions against active records and flags potential contradictions for human confirmation.',
  },
];

interface ModuleShowcaseItem {
  id: NavSection;
  name: string;
  tagline: string;
  icon: typeof FolderOpen;
  purpose: string;
  howItWorks: string;
  functionality: string[];
  benefits: string;
  useCase: string;
  technologies: string[];
  ctaLabel: string;
}

const MODULE_SHOWCASE: ModuleShowcaseItem[] = [
  {
    id: 'vault',
    name: 'Echo Vault',
    tagline: 'Structured Knowledge Ingestion & Repository',
    icon: FolderOpen,
    purpose: 'Centralize organizational documents and convert unstructured files into indexed institutional memory.',
    howItWorks:
      'Accepts PDF, TXT, Markdown, or pasted notes, splits text page-by-page, extracts summaries/problems/solutions/decisions, and generates vector embeddings.',
    functionality: [
      'PDF & Markdown server-side parsing',
      'Automated Knowledge Unit extraction & page indexing',
      'Content hashing, editing, and cascading artifact deletion',
    ],
    benefits: 'Turns static reports and meeting notes into queryable, traceable memory assets.',
    useCase: 'Uploading postmortems, architecture decision records, runbooks, and team sync notes.',
    technologies: ['Express + Multer', 'pdfjs-dist', 'Google Gemini', 'Firebase Firestore'],
    ctaLabel: 'Open Echo Vault',
  },
  {
    id: 'ask',
    name: 'Echo Ask',
    tagline: 'Evidence-Grounded Semantic Search & RAG',
    icon: MessageSquareText,
    purpose: 'Answer everyday English questions accurately using only verified workspace documents.',
    howItWorks:
      'Decomposes multi-part queries, retrieves balanced Knowledge Units across projects, verifies citation IDs, and explicitly notes missing evidence.',
    functionality: [
      'Project-scoped or workspace-wide Semantic Search',
      'Clickable source cards with exact page numbers & quotes',
      'Multi-turn saved conversation history & feedback',
    ],
    benefits: 'Eliminates manual folder digging while refusing to fabricate missing facts.',
    useCase: 'Asking how a service handles retries or comparing architectural decisions across two teams.',
    technologies: ['Gemini Embeddings', 'Hybrid Vector + Lexical Retrieval', 'Firestore Conversations'],
    ctaLabel: 'Open Echo Ask',
  },
  {
    id: 'radar',
    name: 'Echo Radar',
    tagline: 'Proactive Historical Knowledge Discovery',
    icon: Sparkles,
    purpose: 'Surface proven solutions from earlier projects automatically when a new problem appears.',
    howItWorks:
      'Compares problem statements in newly uploaded documents against historical Knowledge Units via Gemini similarity and optionally verifies relevance with Adaption AI.',
    functionality: [
      'Automatic cross-project scan on every upload',
      'On-demand rescan for existing documents',
      'Review workflow (New, Reviewed, Helpful, Dismissed) with source modal links',
    ],
    benefits: 'Prevents teams from re-investigating incidents another team already solved.',
    useCase: 'Detecting that a Project Nova timeout issue shares root causes with an older Project Atlas incident.',
    technologies: ['Cosine Similarity', 'Google Gemini', 'Adaption AI (Stateless)', 'Firestore'],
    ctaLabel: 'Open Echo Radar',
  },
  {
    id: 'timeline',
    name: 'Echo Timeline',
    tagline: 'Chronological Decision Intelligence',
    icon: Clock,
    purpose: 'Preserve the complete timeline of organizational decisions and the reasoning behind them.',
    howItWorks:
      'Extracts decision records with dates, project scope, reasoning, and supporting excerpts while never erasing older records.',
    functionality: [
      'Date range, keyword, and project filtering',
      'Status tracking (Active, Superseded, Historical)',
      'Direct links to related project decisions and source documents',
    ],
    benefits: 'Helps new and existing employees understand why systems and policies evolved.',
    useCase: 'Tracing when and why a team migrated authentication strategies or queuing policies.',
    technologies: ['Gemini Extraction', 'Firestore Collections', 'Source Grounding'],
    ctaLabel: 'Open Echo Timeline',
  },
  {
    id: 'nexus',
    name: 'Echo Nexus',
    tagline: 'Interactive Organizational Knowledge Graph',
    icon: Network,
    purpose: 'Visualize relationships across projects, documents, problems, solutions, decisions, and discoveries.',
    howItWorks:
      'Builds graph nodes and typed relationship edges automatically during ingestion and Echo Radar scans.',
    functionality: [
      'Interactive pan, zoom, minimap, and node inspector',
      'Filter by node type (Project, Document, Problem, Solution, Decision, Discovery)',
      'One-click jump from graph node to underlying document',
    ],
    benefits: 'Reveals cross-team dependencies and reusable fixes hidden in silos.',
    useCase: 'Exploring how a past incident connects to downstream solutions and decisions.',
    technologies: ['React Flow (@xyflow/react)', 'Firestore Graph Collections'],
    ctaLabel: 'Open Echo Nexus',
  },
  {
    id: 'conflicts',
    name: 'Echo Guardian',
    tagline: 'Human-Reviewed Decision Conflict Detection',
    icon: AlertTriangle,
    purpose: 'Identify possible contradictions between newly documented choices and existing decisions.',
    howItWorks:
      'Compares extracted decisions against active historical records, explains the potential discrepancy side-by-side, and requests human confirmation.',
    functionality: [
      'Side-by-side comparison of newer vs earlier statements',
      'Plain-language explanation with links to both source files',
      'Review states (Open, Reviewed, Resolved) without auto-deleting history',
    ],
    benefits: 'Surfaces policy drift early while keeping humans in final authority.',
    useCase: 'Catching when a new team proposal contradicts an earlier retention or security guideline.',
    technologies: ['Gemini Reasoning', 'Firestore Contradictions', 'Human-in-the-Loop Workflow'],
    ctaLabel: 'Open Echo Guardian',
  },
];

const WORKFLOW_STAGES = [
  {
    step: 1,
    title: 'Document Upload & Parsing',
    detail: 'Users upload PDF, TXT, or Markdown files—or paste meeting notes—into Echo Vault via drag-and-drop.',
  },
  {
    step: 2,
    title: 'Content & Page Extraction',
    detail: 'Backend server extracts normalized text and preserves exact page boundaries via pdfjs-dist.',
  },
  {
    step: 3,
    title: 'Gemini Intelligence & Embeddings',
    detail: 'Gemini summarizes key takeaways, problems, solutions, and decisions, and computes vector embeddings.',
  },
  {
    step: 4,
    title: 'Firestore Workspace Storage',
    detail: 'Documents, Knowledge Units, decisions, and graph records persist atomically inside user-isolated Firestore paths.',
  },
  {
    step: 5,
    title: 'Hybrid Semantic & Keyword Retrieval',
    detail: 'Echo Ask blends cosine vector similarity with deterministic keyword and project-facet scoring.',
  },
  {
    step: 6,
    title: 'Adaption AI Relevance Review',
    detail: 'When configured, Adaption AI independently reviews Echo Radar candidate matches statelessly.',
  },
  {
    step: 7,
    title: 'Citation Validation & Grounding',
    detail: 'Generated answers verify every cited source ID and report missing information honestly.',
  },
  {
    step: 8,
    title: 'Proactive Echo Radar Discoveries',
    detail: 'Matching historical solutions are surfaced with relevance explanations and exact page excerpts.',
  },
  {
    step: 9,
    title: 'Echo Timeline & Echo Nexus Updates',
    detail: 'Chronological decisions, Echo Guardian alerts, and graph nodes refresh automatically.',
  },
];

const TECH_STACK = [
  {
    name: 'Google Gemini AI',
    category: 'Implemented · Server-Side',
    status: 'active' as const,
    role: 'Document summarization, structured extraction, RAG synthesis, and vector embeddings.',
    detail: 'Accessed strictly on the Express backend via @google/genai without exposing API keys.',
  },
  {
    name: 'Adaption AI',
    category: 'Implemented · Optional Provider',
    status: 'active' as const,
    role: 'Independent stateless relevance verification for Echo Radar cross-project discoveries.',
    detail: 'Runs with memory storage disabled (store: false, agentic_memory: false) when ADAPTION_API_KEY is set.',
  },
  {
    name: 'Firebase Authentication',
    category: 'Implemented · Active Project',
    status: 'active' as const,
    role: 'Email/Password & Google sign-in, verified identity tokens, and session persistence.',
    detail: 'Both client SDK and backend Admin SDK enforce verified email claims before workspace access.',
  },
  {
    name: 'Firebase Firestore',
    category: 'Implemented · Active Database',
    status: 'active' as const,
    role: 'Scoped storage for workspaces, documents, Knowledge Units, decisions, discoveries, and graphs.',
    detail: 'Protected by workspace-membership security rules with REST fallback support.',
  },
  {
    name: 'React 19 + TypeScript',
    category: 'Implemented · Frontend',
    status: 'active' as const,
    role: 'Modular single-page dashboard interface built with Vite and Tailwind CSS.',
    detail: 'Strict TypeScript types shared cleanly between frontend views and server schemas.',
  },
  {
    name: 'Express + Node.js',
    category: 'Implemented · Backend Server',
    status: 'active' as const,
    role: 'Serves authenticated /api/* routes, PDF parsing, RAG orchestration, and SPA assets on 0.0.0.0:$PORT.',
    detail: 'Verifies Firebase Bearer tokens on every protected API call.',
  },
  {
    name: 'React Flow (@xyflow/react)',
    category: 'Implemented · Graph UI',
    status: 'active' as const,
    role: 'Interactive node-and-edge canvas powering the Echo Nexus knowledge graph.',
    detail: 'Supports node-type filtering, project scoping, minimap navigation, and source inspection.',
  },
  {
    name: 'Google Cloud Run + Secret Manager',
    category: 'Target Deployment Architecture',
    status: 'planned' as const,
    role: 'Containerized runtime (Dockerfile included) with managed secrets and Cloud Logging.',
    detail: 'Architecture and container configuration are prepared in the repo; production deployment is planned.',
  },
  {
    name: 'GitHub',
    category: 'Source Control',
    status: 'active' as const,
    role: 'Version-controlled repository (Bhaavana-Kanagaraj/Echo-nexus) tracking builds and audits.',
    detail: 'Tracks code, Firestore security rules, and automated pipeline unit tests.',
  },
];

const ECHO_RADAR_DEMO = {
  notice:
    'Synthetic Illustrative Demonstration — Sample engineering scenario illustrating how Echo Radar works on real workspace uploads.',
  tabs: [
    {
      id: 'current',
      label: 'Current Problem',
      project: 'Project Nova · Today',
      title: 'Intermittent HTTP 504 timeouts on Checkout API under flash traffic',
      body: 'Newly uploaded Nova sync transcript reports checkout workers stalling during burst traffic while database CPU stays below 35%. Engineers suspect upstream network latency and plan to rewrite the gateway.',
    },
    {
      id: 'historical',
      label: 'Historical Evidence',
      project: 'Project Atlas · 8 Months Ago',
      title: 'Billing API checkout stalls caused by unclosed DB sessions',
      body: 'Echo Radar matched Nova symptoms against an indexed Knowledge Unit in the Project Atlas Incident Postmortem describing identical low-CPU 504 stalls.',
    },
    {
      id: 'solution',
      label: 'Documented Solution',
      project: 'Atlas Resolution',
      title: 'Transaction-level connection pooling + 15s idle timeout cap',
      body: 'Switching PgBouncer to transaction mode, closing leaked middleware sessions, and setting pool_timeout=15s eliminated timeout spikes without rewriting the API gateway.',
    },
    {
      id: 'relevance',
      label: 'Relevance Explanation',
      project: 'Dual-AI Assessment',
      title: 'Why this historical record applies to Project Nova',
      body: 'Both incidents share identical symptoms: burst traffic 504 timeouts paired with low database CPU and exhausted worker connections—indicating session pool saturation rather than gateway failure.',
    },
    {
      id: 'investigation',
      label: 'Suggested Investigation',
      project: 'Actionable Next Step',
      title: 'Inspect active connection wait queues before rewriting Nova gateway',
      body: 'Verify current Nova connection pool metrics and middleware session cleanup using the Project Atlas checklist before investing sprints in an unnecessary gateway rewrite.',
    },
    {
      id: 'source',
      label: 'Supporting Source',
      project: 'atlas_postmortem_2025.pdf · Page 3',
      title: 'Quoted evidence from archived Echo Vault record',
      body: '"Root cause was connection pool starvation in checkout-worker rather than network latency. Enabling PgBouncer transaction pooling and bounding idle lifetime restored p99 latency under 180ms."',
    },
  ],
};

const CLOUD_NODES = [
  {
    id: 'users',
    title: 'Organization Users',
    layer: 'Client Layer',
    description: 'Team members sign in via clean enterprise web UI across desktop, tablet, and mobile browsers.',
  },
  {
    id: 'fb_auth',
    title: 'Firebase Authentication',
    layer: 'Identity Layer',
    description: 'Issues verified identity tokens (email_verified enforced) for Email/Password and Google accounts.',
  },
  {
    id: 'frontend',
    title: 'ECHO NEXUS Frontend',
    layer: 'React + Vite SPA',
    description: 'Clean enterprise dashboard, Echo Vault, Echo Ask, Echo Radar, Echo Timeline, Echo Nexus, and Echo Guardian.',
  },
  {
    id: 'backend',
    title: 'Secure Backend API',
    layer: 'Express on 0.0.0.0:$PORT',
    description: 'Validates Firebase Bearer tokens, parses PDF/Markdown uploads, and isolates all AI provider credentials.',
  },
  {
    id: 'dual_ai',
    title: 'Dual-AI Intelligence Engine',
    layer: 'Server Orchestration',
    description: 'Runs hybrid semantic + keyword retrieval, citation checks, Echo Radar scanning, and conflict detection.',
  },
  {
    id: 'providers',
    title: 'Gemini AI · Adaption AI · Firestore',
    layer: 'AI & Data Services',
    description: 'Gemini handles embeddings and synthesis; Adaption performs stateless discovery verification; Firestore stores workspace data.',
  },
];

export function AboutEchoNexus({ user, onNavigate }: AboutEchoNexusProps) {
  const [selectedHeroNodeId, setSelectedHeroNodeId] = useState<string>('radar_match');
  const [selectedProblemId, setSelectedProblemId] = useState<string>(PROBLEM_CARDS[0].id);
  const [selectedModuleId, setSelectedModuleId] = useState<NavSection>('radar');
  const [selectedWorkflowStep, setSelectedWorkflowStep] = useState<number>(1);
  const [selectedTechName, setSelectedTechName] = useState<string>(TECH_STACK[0].name);
  const [selectedRadarTabId, setSelectedRadarTabId] = useState<string>(ECHO_RADAR_DEMO.tabs[0].id);
  const [selectedCloudNodeId, setSelectedCloudNodeId] = useState<string>(CLOUD_NODES[3].id);

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [aiStatusLoading, setAiStatusLoading] = useState<boolean>(false);

  const [presentationMode, setPresentationMode] = useState<boolean>(false);
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);
  const presentationRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setAiStatusLoading(true);
    fetchAiStatusApi(user)
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch(() => {
        if (active) setAiStatus(null);
      })
      .finally(() => {
        if (active) setAiStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const exitPresentation = useCallback(() => {
    setPresentationMode(false);
    setFullscreenNote(null);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    setFullscreenNote(null);
    try {
      if (!document.fullscreenElement) {
        const target = presentationRef.current || document.documentElement;
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else {
          setFullscreenNote('Fullscreen is not supported in this browser context.');
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setFullscreenNote('Browser or embedded preview blocked native fullscreen; presentation view stays maximized.');
    }
  }, []);

  useEffect(() => {
    if (!presentationMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentSlideIndex((idx) => Math.min(SECTIONS.length - 1, idx + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentSlideIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        exitPresentation();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [presentationMode, exitPresentation]);

  const selectedHeroNode = useMemo(
    () => HERO_NETWORK_NODES.find((n) => n.id === selectedHeroNodeId) || HERO_NETWORK_NODES[0],
    [selectedHeroNodeId],
  );
  const selectedProblem = useMemo(
    () => PROBLEM_CARDS.find((p) => p.id === selectedProblemId) || PROBLEM_CARDS[0],
    [selectedProblemId],
  );
  const selectedModule = useMemo(
    () => MODULE_SHOWCASE.find((m) => m.id === selectedModuleId) || MODULE_SHOWCASE[0],
    [selectedModuleId],
  );
  const selectedWorkflow = useMemo(
    () => WORKFLOW_STAGES.find((w) => w.step === selectedWorkflowStep) || WORKFLOW_STAGES[0],
    [selectedWorkflowStep],
  );
  const selectedTech = useMemo(
    () => TECH_STACK.find((t) => t.name === selectedTechName) || TECH_STACK[0],
    [selectedTechName],
  );
  const selectedRadarTab = useMemo(
    () => ECHO_RADAR_DEMO.tabs.find((t) => t.id === selectedRadarTabId) || ECHO_RADAR_DEMO.tabs[0],
    [selectedRadarTabId],
  );
  const selectedCloudNode = useMemo(
    () => CLOUD_NODES.find((c) => c.id === selectedCloudNodeId) || CLOUD_NODES[0],
    [selectedCloudNodeId],
  );

  function startPresentation(startIdx = 0) {
    setCurrentSlideIndex(startIdx);
    setPresentationMode(true);
    setFullscreenNote(null);
  }

  function renderSectionContent(sectionIdx: number) {
    switch (sectionIdx) {
      case 0:
        return (
          <section className="p-6 sm:p-10 lg:p-12 border-b border-white/10 bg-gradient-to-br from-[#060914] via-[#0B1126] to-[#0E1633]">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  <span>Proactive Organizational Intelligence</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1]">
                  ECHO NEXUS
                </h1>

                <p className="text-lg sm:text-xl font-semibold text-indigo-200">
                  Never solve the same problem twice. Remember the past. Understand the present.
                  Anticipate the future.
                </p>

                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                  Important team knowledge is often buried across old PDFs, project reports, and
                  meeting notes. When people move to new projects or leave, teams accidentally repeat
                  the same work. ECHO NEXUS turns scattered organizational documents into a living,
                  searchable memory that answers questions with clear page sources and proactively
                  discovers useful past solutions.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {!presentationMode && (
                    <button
                      type="button"
                      onClick={() => startPresentation(0)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>Start Presentation</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('radar')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-100 text-sm font-medium transition-colors cursor-pointer"
                  >
                    <Radar className="w-4 h-4 text-cyan-300" />
                    <span>Explore Echo Radar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('overview')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
                  >
                    <span>Return to Dashboard</span>
                  </button>
                </div>
              </div>

              {/* Interactive SVG Organizational Memory Network */}
              <div className="lg:col-span-5">
                <div className="p-4 sm:p-5 rounded-2xl bg-[#070B18] border border-indigo-500/30 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-indigo-200">
                      Interactive Memory Graph Preview
                    </span>
                    <span className="text-slate-400">Click any node to inspect</span>
                  </div>

                  <svg
                    viewBox="0 0 420 280"
                    className="w-full h-auto rounded-xl bg-[#050812] border border-white/10"
                    role="img"
                    aria-label="Interactive organizational memory graph preview"
                  >
                    {HERO_EDGES.map(([aId, bId]) => {
                      const a = HERO_NETWORK_NODES.find((n) => n.id === aId)!;
                      const b = HERO_NETWORK_NODES.find((n) => n.id === bId)!;
                      const isConnected =
                        selectedHeroNode.id === aId || selectedHeroNode.id === bId;
                      return (
                        <line
                          key={`${aId}-${bId}`}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={isConnected ? '#22D3EE' : 'rgba(148, 163, 184, 0.25)'}
                          strokeWidth={isConnected ? 2.2 : 1.2}
                          strokeDasharray={aId === 'radar_match' || bId === 'radar_match' ? '5 3' : undefined}
                        />
                      );
                    })}

                    {HERO_NETWORK_NODES.map((node) => {
                      const isSelected = node.id === selectedHeroNode.id;
                      const isNeighbor = selectedHeroNode.links.includes(node.id);
                      return (
                        <g
                          key={node.id}
                          onClick={() => setSelectedHeroNodeId(node.id)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={isSelected ? 22 : isNeighbor ? 18 : 15}
                            fill="#0B1124"
                            stroke={node.color}
                            strokeWidth={isSelected ? 3 : 1.8}
                            className={isSelected ? 'motion-reduce:animate-none' : undefined}
                          />
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={5}
                            fill={node.color}
                          />
                          <text
                            x={node.x}
                            y={node.y + (isSelected ? 36 : 31)}
                            textAnchor="middle"
                            fill="#E2E8F0"
                            fontSize="10.5"
                            fontWeight={isSelected ? '600' : '500'}
                          >
                            {node.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{selectedHeroNode.label}</span>
                      <span className="text-cyan-300 font-medium">{selectedHeroNode.category}</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {selectedHeroNode.description}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 1:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Section 02 · Problem Statement
              </p>
              <h2 className="text-2xl font-bold text-white">
                Why Organizations Repeatedly Solve the Same Problems
              </h2>
              <p className="text-sm text-slate-300">
                Select any challenge card below to examine how organizational memory breaks down in
                daily engineering and operations work.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {PROBLEM_CARDS.map((card) => {
                const active = card.id === selectedProblem.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedProblemId(card.id)}
                    className={`text-left p-5 rounded-xl border transition-colors space-y-2 cursor-pointer ${
                      active
                        ? 'bg-indigo-600/20 border-indigo-400/60'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <h3 className="text-sm font-semibold text-white">{card.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{card.summary}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-5 rounded-xl bg-[#0B1228] border border-indigo-400/30 space-y-1.5">
              <p className="text-xs font-semibold text-cyan-300">
                Impact Breakdown — {selectedProblem.title}
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{selectedProblem.detail}</p>
            </div>
          </section>
        );

      case 2:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 bg-[#080D1C] space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Section 03 · Our Solution
              </p>
              <h2 className="text-2xl font-bold text-white">
                Beyond Passive Chatbots: Active Organizational Memory
              </h2>
              <p className="text-sm text-slate-300">
                ECHO NEXUS turns static documents into an interconnected memory system that extracts
                facts, traces decisions, and proactively alerts teams to useful history.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {SOLUTION_PILLARS.map((pillar, idx) => (
                <div
                  key={pillar.id}
                  className="p-5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2"
                >
                  <span className="text-xs font-mono tabular-nums text-indigo-300">
                    0{idx + 1}
                  </span>
                  <h3 className="text-sm font-semibold text-white">{pillar.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{pillar.description}</p>
                </div>
              ))}
            </div>
          </section>
        );

      case 3: {
        const ModIcon = selectedModule.icon;
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Section 04 · Interactive Module Showcase
              </p>
              <h2 className="text-2xl font-bold text-white">
                Six Integrated ECHO NEXUS Modules
              </h2>
              <p className="text-sm text-slate-300">
                Select any module to inspect how it works, its real technologies, and open it
                directly in your workspace.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {MODULE_SHOWCASE.map((mod) => {
                const Icon = mod.icon;
                const active = mod.id === selectedModule.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setSelectedModuleId(mod.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors space-y-1.5 cursor-pointer ${
                      active
                        ? 'bg-indigo-600/25 border-indigo-400 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-cyan-300" />
                    <p className="text-xs font-semibold">{mod.name}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-6 rounded-2xl bg-[#0B1228] border border-indigo-400/30 grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
                    <ModIcon className="w-5 h-5 text-cyan-300" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">{selectedModule.name}</h3>
                    <p className="text-xs text-indigo-300">{selectedModule.tagline}</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <p>
                    <strong className="text-white">Purpose: </strong>
                    {selectedModule.purpose}
                  </p>
                  <p>
                    <strong className="text-white">How It Works: </strong>
                    {selectedModule.howItWorks}
                  </p>
                  <p>
                    <strong className="text-white">Organizational Benefit: </strong>
                    {selectedModule.benefits}
                  </p>
                  <p>
                    <strong className="text-white">Example Use Case: </strong>
                    {selectedModule.useCase}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (presentationMode) exitPresentation();
                    onNavigate(selectedModule.id);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>{selectedModule.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <p className="text-xs font-semibold text-white">Core Functionality</p>
                  <ul className="space-y-2 text-xs text-slate-300">
                    {selectedModule.functionality.map((fn) => (
                      <li key={fn} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{fn}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                  <p className="text-xs font-semibold text-white">Technologies Used</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedModule.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="px-2.5 py-1 rounded-md bg-indigo-500/15 border border-indigo-400/30 text-[11px] font-mono text-indigo-200"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 4:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 bg-[#080D1C] space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  Section 05 · Interactive System Workflow
                </p>
                <h2 className="text-2xl font-bold text-white">
                  Nine-Stage Knowledge Processing Pipeline
                </h2>
                <p className="text-sm text-slate-300">
                  Click any stage to trace how uploaded documents become searchable Knowledge Units,
                  cited answers, proactive discoveries, and decision graphs.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={selectedWorkflowStep <= 1}
                  onClick={() => setSelectedWorkflowStep((s) => Math.max(1, s - 1))}
                  className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                >
                  Previous Stage
                </button>
                <button
                  type="button"
                  disabled={selectedWorkflowStep >= WORKFLOW_STAGES.length}
                  onClick={() =>
                    setSelectedWorkflowStep((s) => Math.min(WORKFLOW_STAGES.length, s + 1))
                  }
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                >
                  Next Stage
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
              {WORKFLOW_STAGES.map((stage) => {
                const active = stage.step === selectedWorkflowStep;
                const passed = stage.step < selectedWorkflowStep;
                return (
                  <button
                    key={stage.step}
                    type="button"
                    onClick={() => setSelectedWorkflowStep(stage.step)}
                    className={`p-3 rounded-xl border text-left transition-colors space-y-1.5 cursor-pointer ${
                      active
                        ? 'bg-indigo-600/30 border-cyan-400 text-white'
                        : passed
                          ? 'bg-indigo-500/10 border-indigo-400/30 text-indigo-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span className="text-[11px] font-mono tabular-nums block text-cyan-300">
                      0{stage.step}
                    </span>
                    <p className="text-xs font-medium leading-snug">{stage.title}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-5 rounded-xl bg-[#0B1228] border border-cyan-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-mono tabular-nums text-cyan-300">
                  Stage {selectedWorkflow.step} of {WORKFLOW_STAGES.length}
                </p>
                <h3 className="text-base font-semibold text-white">{selectedWorkflow.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{selectedWorkflow.detail}</p>
              </div>
            </div>
          </section>
        );

      case 5:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Section 06 · Technology Stack
              </p>
              <h2 className="text-2xl font-bold text-white">
                Transparent Architecture Stack
              </h2>
              <p className="text-sm text-slate-300">
                Click any component to inspect its exact role in ECHO NEXUS. Implemented runtime
                services are clearly distinguished from planned cloud deployment targets.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {TECH_STACK.map((item) => {
                const active = item.name === selectedTech.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setSelectedTechName(item.name)}
                    className={`p-4 rounded-xl border text-left transition-colors space-y-1.5 cursor-pointer ${
                      active
                        ? 'bg-indigo-600/20 border-indigo-400'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{item.name}</span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          item.status === 'planned'
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                        }`}
                      >
                        {item.status === 'planned' ? 'Planned Target' : 'Implemented'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{item.category}</p>
                    <p className="text-xs text-slate-300 leading-relaxed">{item.role}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-5 rounded-xl bg-[#0B1228] border border-white/15 space-y-1">
              <p className="text-xs font-semibold text-indigo-300">
                Implementation Detail — {selectedTech.name}
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{selectedTech.detail}</p>
            </div>
          </section>
        );

      case 6: {
        const geminiLabel = aiStatusLoading
          ? 'Checking...'
          : aiStatus?.gemini.configured
            ? `Configured (${aiStatus.gemini.generationModel})`
            : 'Key Not Set in Current Environment';
        const adaptionLabel = aiStatusLoading
          ? 'Checking...'
          : !aiStatus
            ? 'Status Unavailable'
            : !aiStatus.adaption.enabled
              ? 'Disabled by Configuration'
              : !aiStatus.adaption.configured
                ? 'Optional Key Not Set'
                : aiStatus.adaption.available
                  ? `Connected (${aiStatus.adaption.resolvedModel || aiStatus.adaption.configuredModel || 'auto'})`
                  : 'Configured / Unverified';

        return (
          <section className="p-6 sm:p-10 border-b border-white/10 bg-[#080D1C] space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Section 07 · Dual-AI Architecture
              </p>
              <h2 className="text-2xl font-bold text-white">
                How Google Gemini and Adaption AI Collaborate
              </h2>
              <p className="text-sm text-slate-300">
                ECHO NEXUS separates document extraction and vector retrieval from independent
                historical relevance review, reporting live server-side provider status honestly.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-5">
              <div className="p-6 rounded-2xl bg-[#0B1228] border border-indigo-400/35 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Cpu className="w-5 h-5 text-indigo-300" />
                    <h3 className="text-base font-bold text-white">Google Gemini</h3>
                  </div>
                  <span className="text-xs font-mono text-cyan-300">{geminiLabel}</span>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Extracts summaries, problems, solutions, and decisions during Knowledge Ingestion.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Generates semantic embeddings for Knowledge Units and candidate discovery matching.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span>Synthesizes grounded Echo Ask answers with clickable page citations.</span>
                  </li>
                </ul>
              </div>

              <div className="p-6 rounded-2xl bg-[#0B1228] border border-violet-400/35 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-5 h-5 text-violet-300" />
                    <h3 className="text-base font-bold text-white">Adaption AI</h3>
                  </div>
                  <span className="text-xs font-mono text-violet-200">{adaptionLabel}</span>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                    <span>Independently evaluates whether a historical candidate truly solves the new problem.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                    <span>Operates statelessly with memory retention disabled (store: false, agentic_memory: false).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                    <span>Transparently marks discoveries when Adaption review is unavailable or skipped.</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-start gap-3 text-xs text-amber-100 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <p>
                <strong>Transparency Notice:</strong> Dual-AI verification improves relevance filtering,
                but AI systems do not guarantee factual perfection. Always verify recommendations
                against the cited document pages before applying changes.
              </p>
            </div>
          </section>
        );
      }

      case 7:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  Section 08 · Primary Innovation: Echo Radar
                </p>
                <h2 className="text-2xl font-bold text-white">
                  Proactive Historical Knowledge Discovery
                </h2>
                <p className="text-sm text-slate-300">
                  Explore how Echo Radar connects a brand-new problem in Project Nova with a proven
                  historical resolution from Project Atlas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (presentationMode) exitPresentation();
                  onNavigate('radar');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold self-start cursor-pointer"
              >
                <Radar className="w-4 h-4" />
                <span>Open Live Echo Radar</span>
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-400/35 text-xs text-cyan-100">
              <strong>{ECHO_RADAR_DEMO.notice}</strong>
            </div>

            <div className="flex flex-wrap gap-2">
              {ECHO_RADAR_DEMO.tabs.map((tab) => {
                const active = tab.id === selectedRadarTab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedRadarTabId(tab.id)}
                    className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 border-indigo-400 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="p-6 rounded-2xl bg-[#0B1228] border border-indigo-400/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-cyan-300">{selectedRadarTab.label}</span>
                <span className="font-mono text-slate-400">{selectedRadarTab.project}</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">{selectedRadarTab.title}</h3>
              <p className="text-sm text-slate-200 leading-relaxed">{selectedRadarTab.body}</p>
            </div>
          </section>
        );

      case 8:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 bg-[#080D1C] space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Section 09 · Interactive Cloud Architecture
              </p>
              <h2 className="text-2xl font-bold text-white">
                Security Boundaries &amp; Cloud Run Compatibility
              </h2>
              <p className="text-sm text-slate-300">
                Click any component along the request pipeline to inspect how credentials, Firebase
                tokens, and AI execution stay isolated.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#060914] border border-dashed border-indigo-400/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-200">
                  <Cloud className="w-4 h-4 text-cyan-300" />
                  <span>Cloud Run Deployment Boundary (Target Container Runtime on 0.0.0.0:$PORT)</span>
                </span>
                <span className="text-slate-400">
                  GitHub Source · Secret Manager · Cloud Logging (Target)
                </span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
                {CLOUD_NODES.map((node, idx) => {
                  const active = node.id === selectedCloudNode.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedCloudNodeId(node.id)}
                      className={`p-4 rounded-xl border text-left transition-colors space-y-1.5 cursor-pointer ${
                        active
                          ? 'bg-indigo-600/25 border-cyan-400 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="text-[11px] font-mono tabular-nums text-cyan-300">
                        0{idx + 1}
                      </span>
                      <p className="text-xs font-semibold text-white">{node.title}</p>
                      <p className="text-[11px] text-slate-400">{node.layer}</p>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-[#0B1228] border border-white/15 space-y-1">
                <p className="text-xs font-semibold text-cyan-300">
                  {selectedCloudNode.title} ({selectedCloudNode.layer})
                </p>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {selectedCloudNode.description}
                </p>
              </div>
            </div>
          </section>
        );

      case 9:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Section 10 · Real-World Organizational Impact
              </p>
              <h2 className="text-2xl font-bold text-white">
                Built for Employees, Managers, and Growing Organizations
              </h2>
              <p className="text-sm text-slate-300">
                Practical qualitative value delivered across daily team workflows without relying on
                unverified benchmark projections.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-5">
              <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Users className="w-5 h-5 text-cyan-300" />
                  <h3 className="text-base font-semibold text-white">For Employees</h3>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Find direct answers with page citations without digging through folders.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Onboard onto unfamiliar projects faster using grounded summary guides.</span>
                  </li>
                </ul>
              </div>

              <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-5 h-5 text-indigo-300" />
                  <h3 className="text-base font-semibold text-white">For Managers</h3>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Preserve key decisions and rationale even when roles or teams change.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Spot duplicated troubleshooting and decision conflicts early.</span>
                  </li>
                </ul>
              </div>

              <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Database className="w-5 h-5 text-violet-300" />
                  <h3 className="text-base font-semibold text-white">For Organizations</h3>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Turn years of postmortems and meeting notes into a living shared memory.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Keep knowledge organized inside private, access-controlled workspaces.</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        );

      case 10:
        return (
          <section className="p-6 sm:p-10 border-b border-white/10 bg-[#080D1C] space-y-6">
            <div className="max-w-3xl space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Section 11 · Responsible AI and Security
              </p>
              <h2 className="text-2xl font-bold text-white">
                Transparency, Workspace Isolation, and Human Control
              </h2>
              <p className="text-sm text-slate-300">
                Designed around verifiable citations, strict authentication boundaries, and honest
                reporting of limitations.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  icon: FileText,
                  title: 'Evidence-Grounded Answers',
                  text: 'Echo Ask cites stored workspace pages and states clearly when uploaded documents lack enough evidence.',
                },
                {
                  icon: Lock,
                  title: 'Firebase Auth & Verification',
                  text: 'Client and server routes require verified Firebase identity tokens before workspace operations proceed.',
                },
                {
                  icon: Layers,
                  title: 'Firestore Workspace Isolation',
                  text: 'Security rules restrict reads and writes strictly to verified workspace owners and members.',
                },
                {
                  icon: Server,
                  title: 'Server-Side API Secrets',
                  text: 'Gemini and Adaption API keys stay on the backend server and are never exposed in client bundles.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Stateless External Review',
                  text: 'Adaption AI requests disable retention (store: false, agentic_memory: false) and gracefully fall back if disabled.',
                },
                {
                  icon: GitBranch,
                  title: 'Human Review for Conflicts',
                  text: 'Echo Guardian preserves older decisions rather than auto-overwriting them and asks humans to resolve contradictions.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="p-5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2"
                  >
                    <Icon className="w-4 h-4 text-cyan-300" />
                    <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{item.text}</p>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case 11:
      default:
        return (
          <section className="p-8 sm:p-14 text-center bg-gradient-to-t from-[#060914] via-[#0B1228] to-[#080D1C] space-y-5">
            <div className="flex justify-center">
              <BrandLogo size="lg" showText={false} />
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
              Remember. Connect. Anticipate.
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold text-white">ECHO NEXUS</h2>
            <p className="text-base sm:text-lg text-indigo-200 font-medium">
              Never solve the same problem twice.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (presentationMode) exitPresentation();
                  onNavigate('overview');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>Return to Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (presentationMode) exitPresentation();
                  onNavigate('radar');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-100 text-sm font-semibold transition-colors cursor-pointer"
              >
                <Radar className="w-4 h-4 text-cyan-300" />
                <span>Explore Echo Radar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (presentationMode) exitPresentation();
                  onNavigate('ask');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                <MessageSquareText className="w-4 h-4" />
                <span>Open Echo Ask</span>
              </button>
            </div>
          </section>
        );
    }
  }

  if (presentationMode) {
    const activeMeta = SECTIONS[currentSlideIndex];
    const progressPct = Math.round(((currentSlideIndex + 1) / SECTIONS.length) * 100);

    return (
      <div
        ref={presentationRef}
        className="fixed inset-0 z-50 bg-[#060914] text-slate-100 flex flex-col overflow-hidden"
        role="region"
        aria-label="ECHO NEXUS Presentation Mode"
      >
        <header className="shrink-0 border-b border-white/10 bg-[#090F22] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" showText={false} />
            <div className="min-w-0">
              <p className="text-[11px] font-mono tabular-nums text-cyan-300">
                Section {currentSlideIndex + 1} of {SECTIONS.length} · {activeMeta.subtitle}
              </p>
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {activeMeta.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentSlideIndex((idx) => Math.max(0, idx - 1))}
              disabled={currentSlideIndex === 0}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous Section</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentSlideIndex((idx) => Math.min(SECTIONS.length - 1, idx + 1))}
              disabled={currentSlideIndex === SECTIONS.length - 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
            >
              <span>Next Section</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>
            <button
              type="button"
              onClick={exitPresentation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-medium text-rose-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit Presentation</span>
            </button>
          </div>
        </header>

        <div className="h-1 bg-white/10 shrink-0">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {fullscreenNote && (
          <div className="px-6 py-2 bg-amber-500/15 border-b border-amber-400/30 text-xs text-amber-100">
            {fullscreenNote}
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto py-4 sm:py-6 px-3 sm:px-6">
            {renderSectionContent(currentSlideIndex)}
          </div>
        </div>

        <footer className="shrink-0 border-t border-white/10 bg-[#090F22] px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-slate-400">
          <span>Use Left / Right arrow keys to switch sections, Esc to exit</span>
          <div className="hidden sm:flex items-center gap-1">
            {SECTIONS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setCurrentSlideIndex(idx)}
                aria-label={`Jump to ${s.title}`}
                className={`px-2 py-0.5 rounded font-mono tabular-nums cursor-pointer ${
                  idx === currentSlideIndex
                    ? 'bg-indigo-600 text-white'
                    : 'hover:bg-white/10 text-slate-400'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="bg-[#060914] text-slate-100 rounded-2xl border border-indigo-500/25 overflow-hidden shadow-xl">
      {/* Top Showcase Control Bar */}
      <div className="px-6 py-4 bg-[#090F22] border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            aria-label="Back to Dashboard"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <p className="text-xs font-semibold text-white">About ECHO NEXUS — Interactive Showcase</p>
            <p className="text-[11px] text-slate-400">
              12-section architecture &amp; innovation overview with Presentation Mode
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => startPresentation(0)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start Presentation</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="px-3.5 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>

      {/* Render all 12 sections sequentially */}
      {SECTIONS.map((sec, idx) => (
        <div key={sec.id} id={`about-section-${sec.id}`}>
          {renderSectionContent(idx)}
        </div>
      ))}
    </div>
  );
}
