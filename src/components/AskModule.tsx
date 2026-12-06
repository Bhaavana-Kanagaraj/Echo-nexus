import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  History,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type { AskMessage, Citation, ConversationRecord, VaultDocument } from '../types/echo.ts';
import { askMemoryApi } from '../services/apiService.ts';
import { deleteConversation, saveConversation } from '../services/workspaceService.ts';

interface AskModuleProps {
  user: User;
  workspaceId: string;
  documents: VaultDocument[];
  conversations: ConversationRecord[];
  initialQuestion?: string;
  initialScope?: string;
  onClearInitialQuestion?: () => void;
  onRefresh: () => Promise<void>;
  onInspectCitation: (doc: VaultDocument, pageNumber: number, excerpt: string) => void;
}

const GENERIC_STARTER_HINTS = [
  'What key architecture decisions and solutions are documented so far?',
  'Which recurring issues or incident remediations should our team follow?',
];

function findCitationByMarker(
  rawToken: string,
  citations: Citation[],
): { citation: Citation; index: number } | null {
  if (!citations || citations.length === 0) return null;
  const srcMatch = rawToken.match(/^\[SRC-(\d+)\]$/i);
  if (srcMatch) {
    const num = Number(srcMatch[1]);
    const exactIdx = citations.findIndex(
      (c) => c.sourceId.toUpperCase() === `SRC-${num}`,
    );
    if (exactIdx >= 0) return { citation: citations[exactIdx], index: exactIdx };
    if (num >= 1 && num <= citations.length) {
      return { citation: citations[num - 1], index: num - 1 };
    }
  }
  const numMatch = rawToken.match(/^\[(\d+)\]$/);
  if (numMatch) {
    const idx = Number(numMatch[1]) - 1;
    if (idx >= 0 && idx < citations.length) {
      return { citation: citations[idx], index: idx };
    }
  }
  return null;
}

function renderBoldSegments(text: string, keyPrefix: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}_b_${i}`} className="font-semibold text-slate-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={`${keyPrefix}_t_${i}`}>{part}</Fragment>;
  });
}

function renderFormattedAnswer(
  content: string,
  citations: Citation[] | undefined,
  onBadgeClick: (citationIndex: number, citation: Citation) => void,
) {
  const list = citations || [];
  const paragraphs = content.split(/\n{2,}/);

  return (
    <div className="space-y-3">
      {paragraphs.map((paragraph, pIdx) => {
        const tokens = paragraph.split(/(\[(?:SRC-)?\d+\])/gi);
        return (
          <p key={`p_${pIdx}`} className="whitespace-pre-wrap leading-relaxed">
            {tokens.map((tok, tIdx) => {
              if (/^\[(?:SRC-)?\d+\]$/i.test(tok)) {
                const matched = findCitationByMarker(tok, list);
                if (matched) {
                  const displayNum = matched.index + 1;
                  return (
                    <button
                      key={`cit_${pIdx}_${tIdx}`}
                      type="button"
                      onClick={() => onBadgeClick(matched.index, matched.citation)}
                      title={`View Source [${displayNum}]: ${matched.citation.documentTitle} (p. ${matched.citation.pageNumber})`}
                      className="inline-flex items-center justify-center align-baseline mx-0.5 px-1.5 py-0.5 rounded bg-[#7C3AED]/15 hover:bg-[#7C3AED] text-violet-700 hover:text-white dark:bg-[#7C3AED]/25 dark:hover:bg-[#7C3AED] dark:text-violet-200 border border-[#7C3AED]/40 font-mono text-[11px] font-semibold leading-none transition-colors cursor-pointer"
                    >
                      [{displayNum}]
                    </button>
                  );
                }
              }
              return (
                <Fragment key={`seg_${pIdx}_${tIdx}`}>
                  {renderBoldSegments(tok, `${pIdx}_${tIdx}`)}
                </Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}

function getProjectBadgeStyle(projectName: string): string {
  if (projectName === 'Atlas') {
    return 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/35';
  }
  if (projectName === 'Nova') {
    return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-[#7C3AED]/20 dark:text-violet-300 dark:border-[#7C3AED]/45';
  }
  if (projectName === 'Core Platform') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/15';
}

export function AskModule({
  user,
  workspaceId,
  documents,
  conversations,
  initialQuestion,
  initialScope,
  onClearInitialQuestion,
  onRefresh,
  onInspectCitation,
}: AskModuleProps) {
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [input, setInput] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [highlightedCitationKey, setHighlightedCitationKey] = useState<string | null>(null);
  const lastAutoSentRef = useRef<string>('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const projects = useMemo(() => {
    const docProjects = Array.from(
      new Set(documents.map((d) => d.projectName).filter(Boolean)),
    ).sort();
    return ['ALL', ...docProjects];
  }, [documents]);

  const starterPrompts = useMemo(() => {
    const dynamic: string[] = [];
    const completed = documents.filter(
      (d) => d.processingStatus === 'completed' || d.processingStatus === 'awaiting_ai',
    );
    const sourceDocs = completed.length > 0 ? completed : documents;
    for (const docItem of sourceDocs) {
      for (const q of docItem.suggestedQuestions || []) {
        if (q && q.trim()) dynamic.push(q.trim());
      }
      if (dynamic.length < 3 && docItem.title) {
        dynamic.push(`What key findings and decisions are documented in "${docItem.title}"?`);
      }
      if (dynamic.length >= 4) break;
    }
    if (dynamic.length === 0) {
      return GENERIC_STARTER_HINTS;
    }
    return Array.from(new Set(dynamic)).slice(0, 4);
  }, [documents]);

  function startNewConversation() {
    setActiveConversationId(undefined);
    setMessages([]);
    setError(null);
    setHighlightedCitationKey(null);
    setShowMobileHistory(false);
  }

  function loadConversation(conv: ConversationRecord) {
    setActiveConversationId(conv.id);
    setProjectFilter(conv.projectFilter || 'ALL');
    setMessages(conv.messages || []);
    setError(null);
    setHighlightedCitationKey(null);
    setShowMobileHistory(false);
  }

  async function handleDeleteConversation(convId: string) {
    await deleteConversation(workspaceId, convId, user);
    if (activeConversationId === convId) {
      startNewConversation();
    }
    await onRefresh();
  }

  useEffect(() => {
    setProjectFilter('ALL');
    setActiveConversationId(undefined);
    setMessages([]);
    setError(null);
    setHighlightedCitationKey(null);
  }, [workspaceId]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, loading]);

  async function submitQuestion(rawQuestion: string, overrideScope?: string) {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const effectiveScope = overrideScope ?? projectFilter;
    if (overrideScope) {
      setProjectFilter(overrideScope);
    }

    setError(null);
    setHighlightedCitationKey(null);
    const userMsg: AskMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const data = await askMemoryApi(user, {
        workspaceId,
        question,
        projectFilter: effectiveScope,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      });

      const assistantMsg: AskMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.answer || 'No answer returned.',
        hasSufficientEvidence: data.hasSufficientEvidence,
        evidenceStatus: data.evidenceStatus,
        missingInformation: data.missingInformation,
        scopeMismatch: data.scopeMismatch,
        citations: data.citations || [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const updatedMessages = [...nextHistory, assistantMsg];
      setMessages(updatedMessages);

      const convId = await saveConversation({
        user,
        workspaceId,
        conversationId: activeConversationId,
        title: updatedMessages[0]?.content || question,
        projectFilter: effectiveScope,
        messages: updatedMessages,
      });
      setActiveConversationId(convId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search your documents.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyMessage(msg: AskMessage) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 2000);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  }

  async function handleMessageFeedback(msgId: string, feedback: 'helpful' | 'not_helpful') {
    const updated = messages.map((m) =>
      m.id === msgId ? { ...m, feedback: m.feedback === feedback ? null : feedback } : m,
    );
    setMessages(updated);
    if (activeConversationId) {
      await saveConversation({
        user,
        workspaceId,
        conversationId: activeConversationId,
        title: updated[0]?.content || 'Question',
        projectFilter,
        messages: updated,
      });
      await onRefresh();
    }
  }

  function handleRegenerate(msgIdx: number) {
    for (let i = msgIdx - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user') {
        void submitQuestion(messages[i].content);
        return;
      }
    }
  }

  useEffect(() => {
    if (initialQuestion && initialQuestion !== lastAutoSentRef.current) {
      lastAutoSentRef.current = initialQuestion;
      void submitQuestion(initialQuestion, initialScope || 'ALL');
      onClearInitialQuestion?.();
    }
  }, [initialQuestion, initialScope]);

  function handleCitationClick(c: Citation) {
    const docMatch = documents.find((d) => d.id === c.documentId);
    if (docMatch) {
      onInspectCitation(docMatch, c.pageNumber, c.supportingExcerpt);
    }
  }

  function handleInlineCitationBadgeClick(msgId: string, citationIdx: number) {
    const key = `${msgId}_${citationIdx}`;
    setHighlightedCitationKey(key);
    const el = document.getElementById(`citation-card-${key}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    setTimeout(() => {
      setHighlightedCitationKey((cur) => (cur === key ? null : cur));
    }, 2600);
  }

  return (
    <div className="h-[calc(100vh-140px)] min-h-[560px] flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Ask</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Evidence-grounded organizational Q&amp;A with inline citation badges and page-level
            document verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {conversations.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMobileHistory((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400" />
              <span>History ({conversations.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={startNewConversation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 dark:bg-[#11131D] dark:hover:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400" />
            <span>New Thread</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={startNewConversation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 dark:bg-[#11131D] dark:hover:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="ask-project-scope" className="text-xs text-slate-500 dark:text-slate-400">
              Scope:
            </label>
            <select
              id="ask-project-scope"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-800 dark:text-white focus:outline-none focus:border-[#7C3AED]"
            >
              {projects.map((p) => (
                <option key={p} value={p}>
                  {p === 'ALL' ? 'All Workspaces' : p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split: Saved Conversations + Active Chat */}
      <div className="flex-1 grid lg:grid-cols-12 gap-4 min-h-0 relative">
        {conversations.length > 0 && (
          <aside
            className={`${
              showMobileHistory
                ? 'flex absolute inset-0 z-20 lg:static'
                : 'hidden lg:flex'
            } lg:col-span-3 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs flex-col overflow-hidden`}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#1F2436] flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400" />
                <span>Research Threads</span>
              </span>
              {showMobileHistory && (
                <button
                  type="button"
                  onClick={() => setShowMobileHistory(false)}
                  aria-label="Close history"
                  className="lg:hidden p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2436]">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`px-3.5 py-3 flex items-start justify-between gap-2 transition-colors ${
                    conv.id === activeConversationId
                      ? 'bg-violet-50 dark:bg-[#7C3AED]/15 border-l-2 border-l-[#7C3AED]'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadConversation(conv)}
                    className="flex-1 text-left min-w-0 space-y-0.5 cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                      {conv.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {conv.projectFilter === 'ALL' ? 'All Workspaces' : conv.projectFilter} ·{' '}
                      {conv.messages?.length || 0} msgs
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </aside>
        )}

        <div
          className={`${
            conversations.length > 0 ? 'lg:col-span-9' : 'lg:col-span-12'
          } rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs flex flex-col overflow-hidden`}
        >
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto space-y-6">
                <div className="w-12 h-12 rounded-2xl bg-[#7C3AED]/15 border border-[#7C3AED]/30 flex items-center justify-center">
                  <MessageSquareText className="w-6 h-6 text-[#7C3AED] dark:text-violet-400" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Research past incidents, decisions &amp; architecture runbooks
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
                    Every answer synthesizes your organization&apos;s verified records with inline{' '}
                    <span className="font-mono text-violet-600 dark:text-violet-300">[1]</span>{' '}
                    <span className="font-mono text-violet-600 dark:text-violet-300">[2]</span>{' '}
                    citation badges and exact page evidence cards.
                  </p>
                </div>

                <div className="w-full space-y-2.5 text-left">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                    Suggested Starter Prompts
                  </p>
                  {starterPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void submitQuestion(q)}
                      className="w-full flex items-center justify-between gap-3 text-left px-4 py-3 rounded-xl bg-slate-50 hover:bg-violet-50 dark:bg-[#090A0F] dark:hover:bg-[#7C3AED]/10 border border-slate-200 dark:border-[#1F2436] hover:border-[#7C3AED]/45 text-xs font-medium text-slate-700 hover:text-violet-700 dark:text-slate-200 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400 shrink-0" />
                        <span>{q}</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">Ask -&gt;</span>
                    </button>
                  ))}

                  {conversations.length > 0 && (
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                      <span className="text-[11px] text-slate-400">
                        Or resume a pre-loaded research thread:
                      </span>
                      {conversations.slice(0, 2).map((conv) => (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() => loadConversation(conv)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#7C3AED]/10 hover:bg-[#7C3AED]/20 border border-[#7C3AED]/30 text-[11px] font-medium text-violet-700 dark:text-violet-300 cursor-pointer"
                        >
                          <History className="w-3 h-3" />
                          <span className="truncate max-w-[240px]">{conv.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              messages.map((msg, msgIdx) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-3xl w-full sm:w-auto rounded-xl p-4 text-sm ${
                      msg.role === 'user'
                        ? 'bg-[#7C3AED] text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.scopeMismatch && (
                      <div className="mb-3 flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          Currently searching only{' '}
                          <strong>{msg.scopeMismatch.selectedProject}</strong>
                        </span>
                      </div>
                    )}

                    {msg.role === 'assistant' &&
                      !msg.scopeMismatch &&
                      msg.evidenceStatus === 'partial' && (
                        <div className="mb-3 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Partial match — supported facts are listed below, along with any missing
                            details.
                          </span>
                        </div>
                      )}

                    {msg.role === 'assistant' &&
                      !msg.scopeMismatch &&
                      msg.hasSufficientEvidence === false &&
                      msg.evidenceStatus !== 'partial' && (
                        <div className="mb-3 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>Not enough supporting evidence found in your uploaded documents.</span>
                        </div>
                      )}

                    {msg.role === 'assistant' ? (
                      renderFormattedAnswer(msg.content, msg.citations, (_citIdx, cit) => {
                        handleInlineCitationBadgeClick(msg.id, _citIdx);
                        if (!documents.some((d) => d.id === cit.documentId)) return;
                      })
                    ) : (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    )}

                    {msg.role === 'assistant' && msg.missingInformation && (
                      <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-200/90">
                        Not covered in records: {msg.missingInformation}
                      </p>
                    )}

                    {msg.role === 'assistant' && msg.scopeMismatch && (
                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#1F2436] flex flex-wrap gap-2">
                        {msg.scopeMismatch.suggestedScopes.map((targetScope) => {
                          const prevQuestion = messages[msgIdx - 1]?.content || '';
                          return (
                            <button
                              key={targetScope}
                              type="button"
                              disabled={loading || !prevQuestion}
                              onClick={() => void submitQuestion(prevQuestion, targetScope)}
                              className="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 dark:bg-[#7C3AED]/20 dark:hover:bg-[#7C3AED]/35 dark:border-[#7C3AED]/45 dark:text-violet-200 text-xs font-medium transition-colors cursor-pointer"
                            >
                              {targetScope === 'ALL'
                                ? 'Search All Workspaces'
                                : `Search ${targetScope}`}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-[#1F2436] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400" />
                            <span>
                              Source Citations &amp; Page Evidence ({msg.citations.length})
                            </span>
                          </p>
                          <span className="text-[11px] text-slate-400">
                            Click card to inspect page
                          </span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          {msg.citations.map((c, idx) => {
                            const citKey = `${msg.id}_${idx}`;
                            const isHighlighted = highlightedCitationKey === citKey;
                            const canInspect = documents.some((d) => d.id === c.documentId);
                            return (
                              <button
                                id={`citation-card-${citKey}`}
                                key={`${c.documentId}_${c.pageNumber}_${idx}`}
                                type="button"
                                onClick={() => handleCitationClick(c)}
                                className={`text-left p-3 rounded-xl bg-white dark:bg-[#11131D] border transition-all space-y-1.5 ${
                                  canInspect ? 'cursor-pointer' : 'cursor-default'
                                } ${
                                  isHighlighted
                                    ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/45 shadow-[0_0_18px_rgba(124,58,237,0.3)]'
                                    : 'border-slate-200 dark:border-[#1F2436] hover:border-[#7C3AED]/50'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2 text-xs">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white leading-snug min-w-0">
                                    <span className="px-1.5 py-0.5 rounded bg-[#7C3AED]/15 text-violet-700 dark:bg-[#7C3AED]/25 dark:text-violet-200 border border-[#7C3AED]/35 font-mono text-[10.5px] shrink-0">
                                      [{idx + 1}]
                                    </span>
                                    <span className="line-clamp-1">{c.documentTitle}</span>
                                  </span>
                                  {canInspect && (
                                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span
                                    className={`px-1.5 py-0.5 rounded border font-medium ${getProjectBadgeStyle(c.projectName)}`}
                                  >
                                    {c.projectName}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                    p. {c.pageNumber}
                                    {c.sectionTitle ? ` · ${c.sectionTitle}` : ''}
                                  </span>
                                  {c.contentDate && (
                                    <span className="font-mono text-slate-400 dark:text-slate-500">
                                      · {c.contentDate}
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 italic">
                                  &ldquo;{c.supportingExcerpt}&rdquo;
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Assistant Message Actions: Copy, Regenerate, Feedback */}
                    {msg.role === 'assistant' && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-[#1F2436] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => handleRegenerate(msgIdx)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Regenerate</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="Helpful answer"
                            onClick={() => void handleMessageFeedback(msg.id, 'helpful')}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                              msg.feedback === 'helpful'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300'
                                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>Helpful</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Not helpful answer"
                            onClick={() => void handleMessageFeedback(msg.id, 'not_helpful')}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                              msg.feedback === 'not_helpful'
                                ? 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300'
                                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5'
                            }`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                            <span>Not Helpful</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#7C3AED] dark:text-violet-400" />
                <span>Searching Knowledge Units and assembling page citations...</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
                {error}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(input);
            }}
            className="p-4 border-t border-slate-200 dark:border-[#1F2436] bg-slate-50 dark:bg-[#11131D] flex gap-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a follow-up or search across your organization's documents..."
              className="flex-1 px-4 py-2.5 rounded-lg bg-white dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-[#7C3AED] focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
