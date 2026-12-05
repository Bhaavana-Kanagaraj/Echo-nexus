import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Loader2,
  Radar,
  RefreshCw,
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
}

export function RadarModule({
  user,
  workspaceId,
  discoveries,
  documents,
  onRefresh,
  onInspectDocument,
  onGoToVault,
}: RadarModuleProps) {
  const [selectedDocId, setSelectedDocId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'new' | 'reviewed' | 'dismissed'>('all');

  const getStatus = (d: RadarDiscovery): 'new' | 'reviewed' | 'dismissed' =>
    d.alertStatus || (d.acknowledged ? 'reviewed' : 'new');

  const filtered = discoveries.filter((d) => {
    const status = getStatus(d);
    if (filterMode === 'all') return true;
    return status === filterMode;
  });

  async function handleStatusChange(
    d: RadarDiscovery,
    nextStatus: 'new' | 'reviewed' | 'dismissed',
  ) {
    await updateDiscoveryStatus(workspaceId, d.id, nextStatus);
    await onRefresh();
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
          ? `Echo Radar discovered ${added} new historical match${added > 1 ? 'es' : ''} for "${docTarget.title}".`
          : `Scan complete for "${docTarget.title}" — no new unrecorded historical matches exceeded the usefulness threshold.`,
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
          <h1 className="text-2xl font-semibold text-white">Echo Radar</h1>
          <p className="text-sm text-slate-400">
            Proactive cross-project intelligence that detects when a new problem resembles a
            previously solved organizational incident.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1326] border border-white/10 self-start">
          {(['all', 'new', 'reviewed', 'dismissed'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                filterMode === mode ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* On-demand Re-Scan Control */}
      {documents.length >= 2 && (
        <div className="p-4 rounded-xl bg-[#0D1326] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <FileSearch className="w-4 h-4 text-violet-400 shrink-0" />
            <select
              value={selectedDocId || documents[0]?.id || ''}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="flex-1 max-w-md px-3 py-2 rounded-lg bg-[#070B16] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500/60"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.projectName} — {d.title} ({d.contentDate})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleManualScan}
            disabled={scanning}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            {scanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{scanning ? 'Evaluating Historical Context...' : 'Scan Selected Document'}</span>
          </button>
        </div>
      )}

      {scanMessage && (
        <div className="p-3.5 rounded-lg bg-violet-600/10 border border-violet-500/30 text-xs text-violet-200">
          {scanMessage}
        </div>
      )}

      {/* Proactive Discovery Cards */}
      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#0D1326] border border-white/10 text-center space-y-3">
          <Radar className="w-9 h-9 text-violet-400 mx-auto" />
          <h2 className="text-base font-semibold text-white">No proactive discoveries yet</h2>
          <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
            Echo Radar runs automatically whenever you upload a new document or meeting transcript
            into Echo Vault, comparing its problems against prior organizational history.
          </p>
          <button
            type="button"
            onClick={onGoToVault}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <span>Upload Transcript in Echo Vault</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const status = getStatus(item);
            return (
              <article
                key={item.id}
                className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <Radar className="w-4 h-4 text-violet-400 shrink-0" />
                    <span className="text-white font-medium">{item.sourceProjectName}</span>
                    <span aria-hidden="true">&rarr;</span>
                    <span className="text-violet-300 font-medium">
                      Historical Solution in {item.historicalProjectName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Cosine cue {item.similarityScore.toFixed(2)} · Relevance verified
                    </span>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        status === 'reviewed'
                          ? 'text-emerald-400'
                          : status === 'dismissed'
                            ? 'text-slate-500'
                            : 'text-violet-400'
                      }`}
                    />
                    <select
                      aria-label="Discovery alert status"
                      value={status}
                      onChange={(e) =>
                        void handleStatusChange(
                          item,
                          e.target.value as 'new' | 'reviewed' | 'dismissed',
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#070B16] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-violet-500/60"
                    >
                      <option value="new">New</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                  </div>
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-amber-300">Current Problem</p>
                      <p className="text-sm text-white leading-relaxed">{item.currentProblem}</p>
                      <button
                        type="button"
                        onClick={() => openDocById(item.sourceDocumentId)}
                        className="text-xs text-slate-400 hover:text-violet-300 transition-colors cursor-pointer"
                      >
                        Source: {item.sourceDocumentTitle}
                      </button>
                    </div>

                    {item.historicalProblem && (
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-slate-400">
                          Historical Problem ({item.historicalProjectName})
                        </p>
                        <p className="text-sm text-slate-200 leading-relaxed">
                          {item.historicalProblem}
                        </p>
                      </div>
                    )}

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-slate-400">Why This Applies</p>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {item.relevanceExplanation}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-violet-300">
                        Recommended Investigation
                      </p>
                      <p className="text-sm text-slate-200 leading-relaxed">
                        {item.recommendedInvestigation}
                      </p>
                    </div>
                  </div>

                  <div className="p-5 rounded-lg bg-[#070B16] border border-white/10 space-y-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-emerald-300">
                          Previously Documented Solution ({item.historicalProjectName})
                        </p>
                        <p className="text-sm text-slate-100 leading-relaxed">
                          {item.documentedSolution}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-white/10 space-y-1">
                        <p className="text-xs text-slate-400">
                          Supporting Excerpt (p.{' '}
                          <span className="font-mono tabular-nums">
                            {item.historicalPageNumber}
                          </span>
                          )
                        </p>
                        <p className="text-xs text-slate-300 italic leading-relaxed">
                          &ldquo;{item.supportingExcerpt}&rdquo;
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        openDocById(
                          item.historicalDocumentId,
                          item.historicalPageNumber,
                          item.supportingExcerpt,
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 cursor-pointer pt-2"
                    >
                      <span>Open Historical Source: {item.historicalDocumentTitle}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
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
