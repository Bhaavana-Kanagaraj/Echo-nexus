import { FileText, MessageSquareText, X } from 'lucide-react';
import type { VaultDocument } from '../types/echo.ts';

interface DocumentModalProps {
  document: VaultDocument | null;
  highlightPage?: number;
  highlightExcerpt?: string;
  onClose: () => void;
  onAskQuestion?: (question: string) => void;
}

export function DocumentModal({
  document,
  highlightPage,
  highlightExcerpt,
  onClose,
  onAskQuestion,
}: DocumentModalProps) {
  if (!document) return null;

  const problems = Array.isArray(document.problems) ? document.problems : [];
  const solutions = Array.isArray(document.solutions) ? document.solutions : [];
  const topics = Array.isArray(document.topics) ? document.topics : [];
  const keyPoints = Array.isArray(document.keyPoints) ? document.keyPoints : [];
  const suggestedQuestions = Array.isArray(document.suggestedQuestions)
    ? document.suggestedQuestions
    : [];
  const summary = typeof document.summary === 'string' ? document.summary : '';
  const extractedText = typeof document.extractedText === 'string' ? document.extractedText : '';
  const pageCount = Math.max(1, Number(document.pageCount || 1));

  const statusBanner =
    document.processingStatus === 'awaiting_ai'
      ? document.statusNote ||
        'Document text is saved and searchable in Echo Ask. Automated summary and Echo Radar discovery scan are waiting for retry.'
      : document.processingStatus === 'failed'
        ? document.statusNote || 'Document upload had an issue. Try again from Echo Vault.'
        : document.radarStatus === 'skipped_quota'
          ? document.statusNote ||
            'Document is saved and searchable, while Echo Radar scanning was deferred due to rate limits.'
          : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={document.title}
    >
      <div className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1F2436] flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {document.projectName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{(document.documentType || 'other').replace('_', ' ')}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{document.contentDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {pageCount} {pageCount === 1 ? 'page' : 'pages'}
              </span>
              {highlightPage ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-indigo-600 dark:text-indigo-300 font-mono tabular-nums">
                    Cited p. {highlightPage}
                  </span>
                </>
              ) : null}
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {document.title}
            </h2>
            {document.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{document.description}</p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close document preview"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {statusBanner && (
            <div
              className={`p-3.5 rounded-lg border text-xs leading-relaxed ${
                document.processingStatus === 'failed'
                  ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200'
                  : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200'
              }`}
            >
              {statusBanner}
            </div>
          )}

          {highlightExcerpt && (
            <div className="p-4 rounded-lg bg-indigo-50 border border-indigo-200 dark:bg-indigo-600/10 dark:border-indigo-500/30 space-y-1">
              <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                Matched Excerpt {highlightPage ? `(Page ${highlightPage})` : ''}
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {highlightExcerpt}
              </p>
            </div>
          )}

          {summary && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Summary
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{summary}</p>
            </div>
          )}

          {keyPoints.length > 0 && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-[#1F2436] space-y-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Key Points
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {keyPoints.map((kp, i) => (
                  <li key={i}>{kp}</li>
                ))}
              </ul>
            </div>
          )}

          {suggestedQuestions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Suggested Questions
              </h3>
              <div className="flex flex-wrap gap-2">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      onAskQuestion?.(q);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 text-left px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 dark:border-indigo-500/30 dark:text-indigo-200 text-xs transition-colors cursor-pointer"
                  >
                    <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                    <span>{q}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(problems.length > 0 || solutions.length > 0) && (
            <div className="grid sm:grid-cols-2 gap-4">
              {problems.length > 0 && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-[#1F2436] space-y-2">
                  <h3 className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Problems Mentioned
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {problems.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
              {solutions.length > 0 && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-[#1F2436] space-y-2">
                  <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Documented Solutions
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {solutions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {topics.length > 0 && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              <span className="text-slate-700 dark:text-slate-300 font-medium mr-2">Topics:</span>
              {topics.join(' · ')}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Full Document Text</span>
              <span className="font-mono">{document.sourceName}</span>
            </div>
            <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed font-mono max-h-[340px] overflow-y-auto">
              {extractedText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
