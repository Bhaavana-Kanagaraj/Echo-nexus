import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, Loader2, Plus, Server, Sparkles } from 'lucide-react';
import type { Workspace } from '../types/echo.ts';

interface SettingsModuleProps {
  user: User;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onLoadNexoraDemo: () => Promise<void>;
  seedingDemo: boolean;
  seedProgress: { current: number; total: number; title: string } | null;
}

interface HealthResponse {
  status: string;
  service: string;
  geminiConfigured: boolean;
  models: {
    generation: string;
    reasoning: string;
    embedding: string;
    embeddingDimensions: number;
  };
  timestamp: string;
}

export function SettingsModule({
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onLoadNexoraDemo,
  seedingDemo,
  seedProgress,
}: SettingsModuleProps) {
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [creating, setCreating] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: HealthResponse) => setHealth(data))
      .catch(() => setHealth(null));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const clean = newWorkspaceName.trim();
    if (!clean) return;
    setCreating(true);
    setError(null);
    try {
      await onCreateWorkspace(clean);
      setNewWorkspaceName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-white">Settings &amp; Workspace Setup</h1>
        <p className="text-sm text-slate-400">
          Manage organizational workspaces, initialize the synthetic Nexora Technologies demo, and
          verify server runtime configuration.
        </p>
      </div>

      {/* Workspace Management */}
      <section className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-5">
        <h2 className="text-base font-semibold text-white">Workspaces</h2>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className="px-4 py-3 bg-[#070B16] flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">{ws.name}</p>
                <p className="text-xs text-slate-400 font-mono truncate">
                  {ws.id} {ws.isDemo ? '· Synthetic Demo' : '· Production Workspace'}
                </p>
              </div>

              {ws.id === activeWorkspace?.id ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Active</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 cursor-pointer shrink-0"
                >
                  Switch
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={100}
            value={newWorkspaceName}
            onChange={(e) => setNewWorkspaceName(e.target.value)}
            placeholder="Create new workspace (e.g., Platform Engineering)"
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#070B16] border border-white/10 focus:border-violet-500/60 focus:outline-none text-sm text-white"
          />
          <button
            type="submit"
            disabled={creating || !newWorkspaceName.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Create Workspace</span>
          </button>
        </form>
      </section>

      {/* Synthetic Demo Workspace Initializer */}
      <section className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              Nexora Technologies — Synthetic Demo Workspace
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
              Creates a clearly labeled synthetic demo workspace with 4 historical documents across
              Projects Atlas, Nova, and Orion. Final Echo Radar alerts are not pre-generated—upload
              the sample Nova incident transcript in Echo Vault to watch Echo Radar discover the
              Atlas solution live.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLoadNexoraDemo()}
            disabled={seedingDemo}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seedingDemo ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{seedingDemo ? 'Indexing Demo...' : 'Create Nexora Demo Workspace'}</span>
          </button>
        </div>

        {seedProgress && (
          <div className="p-3.5 rounded-lg bg-[#070B16] border border-white/10 space-y-1">
            <p className="text-xs text-violet-300 font-mono tabular-nums">
              Indexing document {seedProgress.current} of {seedProgress.total}...
            </p>
            <p className="text-xs text-slate-300 truncate">{seedProgress.title}</p>
          </div>
        )}
      </section>

      {/* Runtime & Cloud Run Architecture */}
      <section className="p-6 rounded-xl bg-[#0D1326] border border-white/10 space-y-4">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-violet-400" />
          <h2 className="text-base font-semibold text-white">Server Runtime &amp; Cloud Run Setup</h2>
        </div>

        {health ? (
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#070B16] border border-white/10 space-y-1">
              <p className="text-slate-400">API Health (/api/health)</p>
              <p className="text-emerald-400 font-mono">
                {health.status.toUpperCase()} · {health.service}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070B16] border border-white/10 space-y-1">
              <p className="text-slate-400">Reasoning &amp; RAG Model</p>
              <p className="text-slate-200 font-mono">{health.models.generation}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070B16] border border-white/10 space-y-1">
              <p className="text-slate-400">Semantic Embeddings</p>
              <p className="text-slate-200 font-mono">
                {health.models.embedding} ({health.models.embeddingDimensions}d)
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">Checking backend health endpoint...</p>
        )}

        <div className="p-4 rounded-lg bg-[#070B16] border border-white/10 space-y-2 text-xs text-slate-300 leading-relaxed">
          <p className="font-medium text-white">Server-Side AI &amp; Cloud Run Binding</p>
          <p>
            All Gemini generation and embedding operations execute exclusively on the Node.js
            server via <code className="text-violet-300">/api/documents/upload</code>,{' '}
            <code className="text-violet-300">/api/ask</code>, and{' '}
            <code className="text-violet-300">/api/radar</code>.
          </p>
          <p>
            The server binds to <code className="text-violet-300">0.0.0.0:$PORT</code> and
            enforces Firebase ID token verification and Firestore workspace isolation on every
            request.
          </p>
        </div>
      </section>
    </div>
  );
}
