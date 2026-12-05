import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Eraser,
  History,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  RefreshCw,
  Send,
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
  onClearInitialQuestion?: () => void;
  onRefresh: () => Promise<void>;
  onInspectCitation: (doc: VaultDocument, pageNumber: number, excerpt: string) => void;
}

export function AskModule({
  user,
  workspaceId,
  documents,
  conversations,
  initialQuestion,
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
  const lastAutoSentRef = useRef<string>('');

  const projects = useMemo(() => {
    return ['ALL', ...Array.from(new Set(documents.map((d) => d.projectName))).sort()];
  }, [documents]);

  const dynamicSuggestions = useMemo(() => {
    const completed = documents.filter(
      (d) => d.processingStatus === 'completed' || d.processingStatus === 'awaiting_ai',
    );
    const sourceDocs = completed.length > 0 ? completed : documents;
    if (sourceDocs.length === 0) return [];

    const suggestions: string[] = [];
    const primary = sourceDocs[0];
    if (primary.suggestedQuestions && primary.suggestedQuestions.length > 0) {
      suggestions.push(primary.suggestedQuestions[0]);
    } else {
      suggestions.push(`Summarize the key findings and decisions in "${primary.title}".`);
    }

    const uniqueProjects = Array.from(
      new Set(sourceDocs.map((d) => d.projectName).filter(Boolean)),
    );
    if (uniqueProjects.length >= 2) {
      suggestions.push(
        `Compare decisions and approaches between ${uniqueProjects[0]} and ${uniqueProjects[1]}.`,
      );
    } else if (sourceDocs.length >= 2) {
      suggestions.push(
        `What changed between "${sourceDocs[1].title}" and "${sourceDocs[0].title}"?`,
      );
    }

    const topicDoc =
      sourceDocs.find(
        (d) => (d.topics && d.topics.length > 0) || (d.problems && d.problems.length > 0),
      ) || primary;
    if (topicDoc.problems && topicDoc.problems.length > 0) {
      suggestions.push(
        `What caused "${topicDoc.problems[0]}" in ${topicDoc.projectName} and how was it fixed?`,
      );
    } else if (topicDoc.topics && topicDoc.topics.length > 0) {
      suggestions.push(`What does "${topicDoc.title}" explain about ${topicDoc.topics[0]}?`);
    } else {
      suggestions.push(`What next steps were documented for ${topicDoc.projectName}?`);
    }

    return Array.from(new Set(suggestions)).slice(0, 3);
  }, [documents]);

  function startNewConversation() {
    setActiveConversationId(undefined);
    setMessages([]);
    setError(null);
    setShowMobileHistory(false);
  }

  function loadConversation(conv: ConversationRecord) {
    setActiveConversationId(conv.id);
    setProjectFilter(conv.projectFilter || 'ALL');
    setMessages(conv.messages || []);
    setError(null);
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
  }, [workspaceId]);

  async function submitQuestion(rawQuestion: string, overrideScope?: string) {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const effectiveScope = overrideScope ?? projectFilter;
    if (overrideScope) {
      setProjectFilter(overrideScope);
    }

    setError(null);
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
      void submitQuestion(initialQuestion, 'ALL');
      onClearInitialQuestion?.();
    }
  }, [initialQuestion]);

  function handleCitationClick(c: Citation) {
    const docMatch = documents.find((d) => d.id === c.documentId);
    if (docMatch) {
      onInspectCitation(docMatch, c.pageNumber, c.supportingExcerpt);
    }
  }

  return (
    <div className="h-[calc(100vh-140px)] min-h-[540px] flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Ask</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Ask questions about organizational knowledge using Semantic Search with clickable page
            citations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {conversations.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMobileHistory((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-white/5 border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>History ({conversations.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={startNewConversation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>New Thread</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={startNewConversation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="ask-project-scope" className="text-xs text-slate-500 dark:text-slate-400">
              Project:
            </label>
            <select
              id="ask-project-scope"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
            >
              {projects.map((p) => (
                <option key={p} value={p}>
                  {p === 'ALL' ? 'All Projects' : p}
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
                <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Saved Conversations</span>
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
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/10">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`px-3.5 py-3 flex items-start justify-between gap-2 transition-colors ${
                    conv.id === activeConversationId
                      ? 'bg-indigo-50 dark:bg-indigo-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadConversation(conv)}
                    className="flex-1 text-left min-w-0 space-y-0.5 cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {conv.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {conv.projectFilter === 'ALL' ? 'All Projects' : conv.projectFilter} ·{' '}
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
              <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-5">
                <MessageSquareText className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Ask Echo Ask about your organization&apos;s documents
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Answers cite exact pages from your uploaded Knowledge Units. If the information is
                    missing, Echo Ask tells you clearly.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  {dynamicSuggestions.length > 0 ? (
                    dynamicSuggestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void submitQuestion(q)}
                        className="w-full text-left px-4 py-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50 dark:bg-[#090A0F] dark:hover:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-700 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))
                  ) : (
                    <div className="px-4 py-3 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-dashed border-slate-300 dark:border-white/15 text-xs text-slate-500 dark:text-slate-400">
                      Upload documents or meeting notes in Echo Vault to search your team&apos;s
                      knowledge base.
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
                    className={`max-w-3xl rounded-xl p-4 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#7C3AED] text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.scopeMismatch && (
                      <div className="mb-3 flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300">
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

                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {msg.role === 'assistant' && msg.missingInformation && (
                      <p className="mt-2 text-xs text-amber-700 dark:text-amber-200/90">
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
                              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 dark:bg-indigo-600/20 dark:hover:bg-indigo-600/35 dark:border-indigo-500/40 dark:text-indigo-200 text-xs font-medium transition-colors cursor-pointer"
                            >
                              {targetScope === 'ALL'
                                ? 'Search All Projects'
                                : `Search ${targetScope}`}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-slate-200 dark:border-[#1F2436] space-y-2">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Sources
                        </p>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {msg.citations.map((c, idx) => (
                            <button
                              key={`${c.documentId}_${c.pageNumber}_${idx}`}
                              type="button"
                              onClick={() => handleCitationClick(c)}
                              className="text-left p-3 rounded-lg bg-white hover:bg-indigo-50/70 dark:bg-white/[0.03] dark:hover:bg-indigo-600/10 border border-slate-200 dark:border-[#1F2436] hover:border-indigo-300 dark:hover:border-indigo-500/40 transition-colors space-y-1 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-indigo-600 dark:text-indigo-300 truncate flex items-center gap-1.5">
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{c.documentTitle}</span>
                                </span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                  p. {c.pageNumber}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {c.projectName} · {c.contentDate}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                                &ldquo;{c.supportingExcerpt}&rdquo;
                              </p>
                            </button>
                          ))}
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
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                <span>Searching documents and checking sources...</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
                {error}
              </div>
            )}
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
              placeholder="Ask a question or follow-up about your documents..."
              className="flex-1 px-4 py-2.5 rounded-lg bg-white dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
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
