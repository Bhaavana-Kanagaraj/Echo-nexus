import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  History,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Send,
  Trash2,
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
    suggestions.push(
      `Summarize the key findings, decisions, and solutions in "${primary.title}".`,
    );

    const uniqueProjects = Array.from(
      new Set(sourceDocs.map((d) => d.projectName).filter(Boolean)),
    );
    if (uniqueProjects.length >= 2) {
      suggestions.push(
        `Compare key decisions and engineering approaches between ${uniqueProjects[0]} and ${uniqueProjects[1]}.`,
      );
    } else if (sourceDocs.length >= 2) {
      suggestions.push(
        `What decisions or changes occurred between "${sourceDocs[1].title}" and "${sourceDocs[0].title}"?`,
      );
    }

    const topicDoc =
      sourceDocs.find(
        (d) => (d.topics && d.topics.length > 0) || (d.problems && d.problems.length > 0),
      ) || primary;
    if (topicDoc.problems && topicDoc.problems.length > 0) {
      suggestions.push(
        `What caused "${topicDoc.problems[0]}" in ${topicDoc.projectName} and how was it addressed?`,
      );
    } else if (topicDoc.topics && topicDoc.topics.length > 0) {
      suggestions.push(`What does "${topicDoc.title}" specify about ${topicDoc.topics[0]}?`);
    } else {
      suggestions.push(
        `What key actions or recommendations were documented for ${topicDoc.projectName}?`,
      );
    }

    return Array.from(new Set(suggestions)).slice(0, 3);
  }, [documents]);

  function startNewConversation() {
    setActiveConversationId(undefined);
    setMessages([]);
    setError(null);
  }

  function loadConversation(conv: ConversationRecord) {
    setActiveConversationId(conv.id);
    setProjectFilter(conv.projectFilter || 'ALL');
    setMessages(conv.messages || []);
    setError(null);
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
        content: data.answer || 'No response received.',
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
      setError(err instanceof Error ? err.message : 'Unable to query organizational memory.');
    } finally {
      setLoading(false);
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
          <h1 className="text-2xl font-semibold text-white">Echo Ask</h1>
          <p className="text-sm text-slate-400">
            Evidence-grounded conversational retrieval across stored organizational knowledge.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={startNewConversation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-violet-400" />
            <span>New Thread</span>
          </button>

          <div className="flex items-center gap-2">
            <label htmlFor="ask-project-scope" className="text-xs text-slate-400">
              Scope:
            </label>
            <select
              id="ask-project-scope"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#0D1326] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500/60"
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

      {/* Main Split: Optional Saved Threads + Active Conversation */}
      <div className="flex-1 grid lg:grid-cols-12 gap-4 min-h-0">
        {conversations.length > 0 && (
          <aside className="hidden lg:flex lg:col-span-3 rounded-xl bg-[#0D1326] border border-white/10 flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2 text-xs font-medium text-slate-300">
              <History className="w-3.5 h-3.5 text-violet-400" />
              <span>Saved Conversations</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/10">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`px-3.5 py-3 flex items-start justify-between gap-2 transition-colors ${
                    conv.id === activeConversationId ? 'bg-violet-600/15' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadConversation(conv)}
                    className="flex-1 text-left min-w-0 space-y-0.5 cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-200 truncate">{conv.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {conv.projectFilter} · {conv.messages?.length || 0} msgs
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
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
          } rounded-xl bg-[#0D1326] border border-white/10 flex flex-col overflow-hidden`}
        >
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-5">
                <MessageSquareText className="w-8 h-8 text-violet-400" />
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-white">
                    Query historical architecture, postmortems, and decisions
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Every answer is grounded in verified chunks from Echo Vault with clickable page
                    citations. If evidence is missing, Echo Ask states that clearly.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  {dynamicSuggestions.length > 0 ? (
                    dynamicSuggestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void submitQuestion(q)}
                        className="w-full text-left px-4 py-2.5 rounded-lg bg-[#070B16] hover:bg-white/[0.04] border border-white/10 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))
                  ) : (
                    <div className="px-4 py-3 rounded-lg bg-[#070B16] border border-dashed border-white/15 text-xs text-slate-400">
                      Upload documents or meeting transcripts in Echo Vault to search your
                      organization&apos;s knowledge base.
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
                        ? 'bg-violet-600/20 border border-violet-500/35 text-white'
                        : 'bg-[#070B16] border border-white/10 text-slate-200'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.scopeMismatch && (
                      <div className="mb-3 flex items-center gap-2 text-xs text-violet-300">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          Scope mismatch — currently filtering by{' '}
                          <strong className="text-white">{msg.scopeMismatch.selectedProject}</strong>
                        </span>
                      </div>
                    )}

                    {msg.role === 'assistant' &&
                      !msg.scopeMismatch &&
                      msg.evidenceStatus === 'partial' && (
                        <div className="mb-3 flex items-center gap-2 text-xs text-amber-300">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Partial evidence — supported facts are shown below; missing details are
                            noted
                          </span>
                        </div>
                      )}

                    {msg.role === 'assistant' &&
                      !msg.scopeMismatch &&
                      msg.hasSufficientEvidence === false &&
                      msg.evidenceStatus !== 'partial' && (
                        <div className="mb-3 flex items-center gap-2 text-xs text-amber-300">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>Insufficient verified evidence in organizational memory</span>
                        </div>
                      )}

                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {msg.role === 'assistant' && msg.missingInformation && (
                      <p className="mt-2 text-xs text-amber-200/90">
                        Missing from records: {msg.missingInformation}
                      </p>
                    )}

                    {msg.role === 'assistant' && msg.scopeMismatch && (
                      <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-2">
                        {msg.scopeMismatch.suggestedScopes.map((targetScope) => {
                          const prevQuestion = messages[msgIdx - 1]?.content || '';
                          return (
                            <button
                              key={targetScope}
                              type="button"
                              disabled={loading || !prevQuestion}
                              onClick={() => void submitQuestion(prevQuestion, targetScope)}
                              className="px-3 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-xs font-medium text-violet-200 transition-colors cursor-pointer"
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
                      <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                        <p className="text-xs font-medium text-slate-400">
                          Verified Source Citations
                        </p>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {msg.citations.map((c, idx) => (
                            <button
                              key={`${c.documentId}_${c.pageNumber}_${idx}`}
                              type="button"
                              onClick={() => handleCitationClick(c)}
                              className="text-left p-3 rounded-lg bg-white/[0.03] hover:bg-violet-600/10 border border-white/10 hover:border-violet-500/40 transition-colors space-y-1 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-violet-300 truncate flex items-center gap-1.5">
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{c.documentTitle}</span>
                                </span>
                                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                                  {c.sourceId ? `${c.sourceId} · ` : ''}p. {c.pageNumber}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400">
                                {c.projectName} · {c.contentDate}
                              </p>
                              <p className="text-xs text-slate-300 line-clamp-2">
                                &ldquo;{c.supportingExcerpt}&rdquo;
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                <span>Retrieving semantic evidence and validating citations...</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(input);
            }}
            className="p-4 border-t border-white/10 bg-[#0A1020] flex gap-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question or follow-up about your organization's projects..."
              className="flex-1 px-4 py-2.5 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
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
