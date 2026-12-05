import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2, Radar } from 'lucide-react';
import { auth } from './lib/firebase.ts';
import type { NavSection, VaultDocument, Workspace } from './types/echo.ts';
import {
  createWorkspace,
  ensureUserAndWorkspaces,
  loadWorkspaceData,
  seedNexoraDemoWorkspace,
  setDefaultWorkspace,
  type WorkspaceSnapshotData,
} from './services/workspaceService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { OverviewModule } from './components/OverviewModule.tsx';
import { VaultModule } from './components/VaultModule.tsx';
import { AskModule } from './components/AskModule.tsx';
import { RadarModule } from './components/RadarModule.tsx';
import { TimelineModule } from './components/TimelineModule.tsx';
import { NexusModule } from './components/NexusModule.tsx';
import { SettingsModule } from './components/SettingsModule.tsx';
import { DocumentModal } from './components/DocumentModal.tsx';

const EMPTY_DATA: WorkspaceSnapshotData = {
  documents: [],
  knowledgeUnitCount: 0,
  decisions: [],
  contradictions: [],
  discoveries: [],
  conversations: [],
  graphNodes: [],
  graphEdges: [],
  activities: [],
};

function EchoNexusApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [workspaceData, setWorkspaceData] = useState<WorkspaceSnapshotData>(EMPTY_DATA);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickAskPrompt, setQuickAskPrompt] = useState<string>('');
  const [radarBanner, setRadarBanner] = useState<string | null>(null);

  const [inspectedDoc, setInspectedDoc] = useState<{
    doc: VaultDocument;
    page?: number;
    excerpt?: string;
  } | null>(null);

  const [seedingDemo, setSeedingDemo] = useState(false);
  const [seedProgress, setSeedProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspaceData = useCallback(
    async (wsId: string) => {
      if (!wsId) return;
      setLoadingWorkspace(true);
      setAppError(null);
      try {
        const data = await loadWorkspaceData(wsId, user || undefined);
        setWorkspaceData(data);
      } catch (err) {
        setAppError(err instanceof Error ? err.message : 'Unable to load workspace data.');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [user],
  );

  const initializeWorkspaces = useCallback(async () => {
    if (!authReady || !user) return;
    setLoadingWorkspace(true);
    setAppError(null);
    try {
      const res = await ensureUserAndWorkspaces(user);
      setWorkspaces(res.workspaces);
      setActiveWorkspaceId(res.defaultWorkspaceId);
      if (res.defaultWorkspaceId) {
        const data = await loadWorkspaceData(res.defaultWorkspaceId, user);
        setWorkspaceData(data);
      }
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Workspace initialization failed.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    void initializeWorkspaces();
  }, [initializeWorkspaces]);

  async function handleSelectWorkspace(wsId: string) {
    if (!user || wsId === activeWorkspaceId) return;
    setActiveWorkspaceId(wsId);
    setRadarBanner(null);
    await setDefaultWorkspace(user.uid, wsId, user);
    await refreshWorkspaceData(wsId);
  }

  async function handleCreateWorkspace(name: string) {
    if (!user) return;
    const created = await createWorkspace(user, name, false);
    setWorkspaces((prev) => [...prev, created]);
    setActiveWorkspaceId(created.id);
    setWorkspaceData(EMPTY_DATA);
  }

  async function handleLoadNexoraDemo() {
    if (!user || seedingDemo) return;
    setSeedingDemo(true);
    setAppError(null);
    setSeedProgress({ current: 0, total: 4, title: 'Initializing Nexora Technologies workspace...' });
    try {
      const demoWs = await seedNexoraDemoWorkspace(user, (current, total, title) => {
        setSeedProgress({ current, total, title });
      });
      setWorkspaces((prev) => [...prev, demoWs]);
      setActiveWorkspaceId(demoWs.id);
      await refreshWorkspaceData(demoWs.id);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Failed to initialize Nexora Demo.');
    } finally {
      setSeedingDemo(false);
      setSeedProgress(null);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070B16] text-slate-200 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const unreadDiscoveriesCount = workspaceData.discoveries.filter((d) => !d.acknowledged).length;

  return (
    <div className="min-h-screen bg-[#070B16] text-slate-100 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        unreadDiscoveriesCount={unreadDiscoveriesCount}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          user={user}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          onSelectWorkspace={(wsId) => void handleSelectWorkspace(wsId)}
          onSignOut={() => void signOut(auth)}
          discoveries={workspaceData.discoveries}
          onNavigate={setActiveSection}
          activeSection={activeSection}
        />

        <main className="flex-1 p-6 lg:p-8 max-w-[1380px] w-full mx-auto space-y-5">
          {radarBanner && (
            <div className="p-4 rounded-xl bg-violet-600/15 border border-violet-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-violet-100">
                <Radar className="w-4 h-4 text-violet-300 shrink-0" />
                <span>{radarBanner}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setRadarBanner(null);
                    setActiveSection('radar');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white cursor-pointer"
                >
                  View in Echo Radar
                </button>
                <button
                  type="button"
                  onClick={() => setRadarBanner(null)}
                  className="text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {appError && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="break-words">
                {(() => {
                  try {
                    const parsed = JSON.parse(appError) as {
                      error?: string;
                      operationType?: string;
                      path?: string;
                    };
                    if (parsed.error) {
                      return `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'workspace'})`;
                    }
                  } catch {
                    // plain string error
                  }
                  return appError;
                })()}
              </span>
              <button
                type="button"
                onClick={() =>
                  void (activeWorkspaceId
                    ? refreshWorkspaceData(activeWorkspaceId)
                    : initializeWorkspaces())
                }
                disabled={loadingWorkspace}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-medium text-rose-100 shrink-0 cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          )}

          {seedingDemo && seedProgress && activeSection !== 'settings' && (
            <div className="p-4 rounded-xl bg-[#0D1326] border border-violet-500/30 flex items-center gap-3 text-xs text-slate-200">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400 shrink-0" />
              <span>
                Indexing Nexora Technologies demo ({seedProgress.current}/{seedProgress.total}):{' '}
                {seedProgress.title}
              </span>
            </div>
          )}

          {activeSection === 'overview' && (
            <OverviewModule
              workspaceName={activeWorkspace?.name || 'Organization Memory'}
              isDemoWorkspace={Boolean(activeWorkspace?.isDemo)}
              documents={workspaceData.documents}
              knowledgeUnitCount={workspaceData.knowledgeUnitCount}
              decisions={workspaceData.decisions}
              edgesCount={workspaceData.graphEdges.length}
              discoveries={workspaceData.discoveries}
              activities={workspaceData.activities}
              loading={loadingWorkspace}
              onQuickAsk={(q) => {
                setQuickAskPrompt(q);
                setActiveSection('ask');
              }}
              onNavigate={setActiveSection}
              onInspectDocument={(doc) => setInspectedDoc({ doc })}
              onLoadDemo={() => void handleLoadNexoraDemo()}
              seedingDemo={seedingDemo}
            />
          )}

          {activeSection === 'vault' && activeWorkspaceId && (
            <VaultModule
              user={user}
              workspaceId={activeWorkspaceId}
              documents={workspaceData.documents}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(doc) => setInspectedDoc({ doc })}
              onDiscoveryTriggered={(count, contradictionsCount) => {
                const parts: string[] = [];
                if (count > 0) {
                  parts.push(
                    `Echo Radar uncovered ${count} historical solution${count > 1 ? 's' : ''}`,
                  );
                }
                if (contradictionsCount > 0) {
                  parts.push(
                    `Echo Guardian flagged ${contradictionsCount} potential decision tension${contradictionsCount > 1 ? 's' : ''}`,
                  );
                }
                if (parts.length > 0) {
                  setRadarBanner(`${parts.join(' · ')}.`);
                }
              }}
            />
          )}

          {activeSection === 'ask' && activeWorkspaceId && (
            <AskModule
              user={user}
              workspaceId={activeWorkspaceId}
              documents={workspaceData.documents}
              conversations={workspaceData.conversations}
              initialQuestion={quickAskPrompt}
              onClearInitialQuestion={() => setQuickAskPrompt('')}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectCitation={(doc, page, excerpt) =>
                setInspectedDoc({ doc, page, excerpt })
              }
            />
          )}

          {activeSection === 'radar' && activeWorkspaceId && (
            <RadarModule
              user={user}
              workspaceId={activeWorkspaceId}
              discoveries={workspaceData.discoveries}
              documents={workspaceData.documents}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(doc, page, excerpt) =>
                setInspectedDoc({ doc, page, excerpt })
              }
              onGoToVault={() => setActiveSection('vault')}
            />
          )}

          {activeSection === 'timeline' && activeWorkspaceId && (
            <TimelineModule
              workspaceId={activeWorkspaceId}
              decisions={workspaceData.decisions}
              contradictions={workspaceData.contradictions}
              documents={workspaceData.documents}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(doc, page, excerpt) =>
                setInspectedDoc({ doc, page, excerpt })
              }
            />
          )}

          {activeSection === 'nexus' && (
            <NexusModule
              graphNodes={workspaceData.graphNodes}
              graphEdges={workspaceData.graphEdges}
              documents={workspaceData.documents}
              onInspectDocument={(doc) => setInspectedDoc({ doc })}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsModule
              user={user}
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              onSelectWorkspace={(wsId) => void handleSelectWorkspace(wsId)}
              onCreateWorkspace={handleCreateWorkspace}
              onLoadNexoraDemo={handleLoadNexoraDemo}
              seedingDemo={seedingDemo}
              seedProgress={seedProgress}
            />
          )}
        </main>
      </div>

      <DocumentModal
        document={inspectedDoc?.doc || null}
        highlightPage={inspectedDoc?.page}
        highlightExcerpt={inspectedDoc?.excerpt}
        onClose={() => setInspectedDoc(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EchoNexusApp />
    </ErrorBoundary>
  );
}
