import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2, Sparkles } from 'lucide-react';
import { auth } from './lib/firebase.ts';
import {
  clearLocalSessionUser,
  isLocalSessionUser,
  readLocalSessionUser,
} from './lib/localFallback.ts';
import type {
  NavSection,
  NotificationPreferences,
  ThemeMode,
  VaultDocument,
  Workspace,
} from './types/echo.ts';
import {
  createWorkspace,
  DEFAULT_NOTIFICATION_PREFS,
  ensureUserAndWorkspaces,
  loadUserPreferences,
  loadWorkspaceData,
  saveUserPreferences,
  seedNexoraDemoWorkspace,
  setDefaultWorkspace,
  type WorkspaceSnapshotData,
} from './services/workspaceService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate, VerifyEmailGate } from './components/AuthGate.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { OverviewModule } from './components/OverviewModule.tsx';
import { VaultModule } from './components/VaultModule.tsx';
import { AskModule } from './components/AskModule.tsx';
import { RadarModule } from './components/RadarModule.tsx';
import { TimelineModule } from './components/TimelineModule.tsx';
import { NexusModule } from './components/NexusModule.tsx';
import { ConflictsModule } from './components/ConflictsModule.tsx';
import { SettingsModule } from './components/SettingsModule.tsx';
import { HelpModule } from './components/HelpModule.tsx';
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

const THEME_STORAGE_KEY = 'echo_nexus_theme_v2';

function readInitialTheme(): ThemeMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(THEME_STORAGE_KEY) === 'light') {
      return 'light';
    }
  } catch {
    // ignore storage restriction
  }
  return 'dark';
}

function applyThemeToDocument(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

function readInitialSectionFromPath(): NavSection {
  return 'overview';
}

function EchoNexusApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [verificationTick, setVerificationTick] = useState(0);

  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFS,
  );

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [workspaceData, setWorkspaceData] = useState<WorkspaceSnapshotData>(EMPTY_DATA);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>(readInitialSectionFromPath);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickAskPrompt, setQuickAskPrompt] = useState<string>('');
  const [quickAskScope, setQuickAskScope] = useState<string>('ALL');
  const [discoveryBanner, setDiscoveryBanner] = useState<string | null>(null);
  const [nexusFilter, setNexusFilter] = useState<{ project?: string; search?: string } | null>(
    null,
  );
  const [vaultFilter, setVaultFilter] = useState<{ search?: string; project?: string } | null>(null);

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
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage restriction
    }
  }, [theme]);

  useEffect(() => {
    clearLocalSessionUser();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setWorkspaces([]);
        setActiveWorkspaceId('');
        setWorkspaceData(EMPTY_DATA);
      }
    });
    return unsub;
  }, []);

  const isEmailVerified = Boolean(user?.emailVerified);

  const handleSelectSection = useCallback((section: NavSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
  }, []);

  useEffect(() => {
    if (!authReady || typeof window === 'undefined') return;
    if (!user) {
      if (window.location.pathname === '/about') {
        window.history.replaceState(null, '', '/signin');
      }
      setActiveSection('overview');
      return;
    }
    if (
      isEmailVerified &&
      (window.location.pathname === '/signin' || window.location.pathname === '/about')
    ) {
      window.history.replaceState(null, '', '/');
      setActiveSection('overview');
    }
  }, [authReady, user, isEmailVerified]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (!user) {
        if (window.location.pathname === '/about') {
          window.history.replaceState(null, '', '/signin');
        }
        setActiveSection('overview');
        return;
      }
      if (window.location.pathname === '/about') {
        window.history.replaceState(null, '', '/');
      }
      setActiveSection('overview');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user]);

  const refreshWorkspaceData = useCallback(
    async (wsId: string) => {
      if (!wsId || !user || !user.emailVerified) return;
      setLoadingWorkspace(true);
      setAppError(null);
      try {
        const data = await loadWorkspaceData(wsId, user);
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
    if (!authReady || !user || !user.emailVerified) return;
    setLoadingWorkspace(true);
    setAppError(null);
    try {
      const [res, prefs] = await Promise.all([
        ensureUserAndWorkspaces(user),
        loadUserPreferences(user),
      ]);
      if (prefs.themePreference === 'light' || prefs.themePreference === 'dark') {
        setTheme(prefs.themePreference);
      }
      setNotificationPrefs(prefs.notificationPreferences);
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
  }, [authReady, user, verificationTick]);

  useEffect(() => {
    void initializeWorkspaces();
  }, [initializeWorkspaces]);

  function handleChangeTheme(nextTheme: ThemeMode) {
    setTheme(nextTheme);
    if (user && user.emailVerified) {
      void saveUserPreferences(user, { themePreference: nextTheme }).catch(() => undefined);
    }
  }

  function handleToggleTheme() {
    handleChangeTheme(theme === 'dark' ? 'light' : 'dark');
  }

  async function handleChangeNotificationPreferences(nextPrefs: NotificationPreferences) {
    setNotificationPrefs(nextPrefs);
    if (user && user.emailVerified) {
      await saveUserPreferences(user, { notificationPreferences: nextPrefs });
    }
  }

  async function handleMarkAllNotificationsRead() {
    const nextPrefs: NotificationPreferences = {
      ...notificationPrefs,
      lastNotificationsReadAt: new Date().toISOString(),
    };
    setNotificationPrefs(nextPrefs);
    if (user && user.emailVerified) {
      await saveUserPreferences(user, { notificationPreferences: nextPrefs }).catch(() => undefined);
    }
  }

  async function handleRefreshVerificationStatus() {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    setVerificationTick((t) => t + 1);
  }

  async function handleProfileUpdated() {
    if (isLocalSessionUser(user)) {
      const updated = readLocalSessionUser();
      if (updated) setUser(updated);
      setVerificationTick((t) => t + 1);
      return;
    }
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser(auth.currentUser);
    setVerificationTick((t) => t + 1);
  }

  async function handleSelectWorkspace(wsId: string) {
    if (!user || wsId === activeWorkspaceId) return;
    setActiveWorkspaceId(wsId);
    setDiscoveryBanner(null);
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
    setSeedProgress({
      current: 0,
      total: 4,
      title: 'Setting up Nexora Technologies demo workspace...',
    });
    try {
      const demoWs = await seedNexoraDemoWorkspace(user, (current, total, title) => {
        setSeedProgress({ current, total, title });
      });
      setWorkspaces((prev) => [...prev, demoWs]);
      setActiveWorkspaceId(demoWs.id);
      await refreshWorkspaceData(demoWs.id);
    } catch (err) {
      setAppError(err instanceof Error ? err.message : 'Failed to create Nexora Demo workspace.');
    } finally {
      setSeedingDemo(false);
      setSeedProgress(null);
    }
  }

  async function handleSignOut() {
    clearLocalSessionUser();
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId('');
    setWorkspaceData(EMPTY_DATA);
    setActiveSection('overview');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    await signOut(auth).catch(() => undefined);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090A0F] text-slate-200 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate initialMode="login" />;
  }

  if (!isEmailVerified) {
    return (
      <VerifyEmailGate
        user={user}
        onRefreshStatus={handleRefreshVerificationStatus}
        onSignOut={handleSignOut}
      />
    );
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const unreadDiscoveriesCount = workspaceData.discoveries.filter((d) => !d.acknowledged).length;
  const openConflictsCount = workspaceData.contradictions.filter((c) => c.status === 'open').length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090A0F] text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        unreadDiscoveriesCount={unreadDiscoveriesCount}
        openConflictsCount={openConflictsCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          user={user}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          onSelectWorkspace={(wsId) => void handleSelectWorkspace(wsId)}
          onSignOut={() => void handleSignOut()}
          discoveries={workspaceData.discoveries}
          documents={workspaceData.documents}
          contradictions={workspaceData.contradictions}
          notificationPreferences={notificationPrefs}
          onMarkAllNotificationsRead={() => void handleMarkAllNotificationsRead()}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={handleSelectSection}
          activeSection={activeSection}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1380px] w-full mx-auto space-y-5">
          {discoveryBanner && (
            <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 dark:bg-[#7C3AED]/15 dark:border-[#7C3AED]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-violet-950 dark:text-violet-100">
                <Sparkles className="w-4 h-4 text-[#7C3AED] dark:text-violet-300 shrink-0" />
                <span>{discoveryBanner}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDiscoveryBanner(null);
                    handleSelectSection('radar');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-medium text-white cursor-pointer"
                >
                  View Echo Radar
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoveryBanner(null)}
                  className="text-xs text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {appError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                className="px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 border border-rose-300 dark:border-rose-400/40 text-xs font-medium dark:text-rose-100 shrink-0 cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          )}

          {seedingDemo && seedProgress && activeSection !== 'settings' && (
            <div className="p-4 rounded-xl bg-white dark:bg-[#11131D] border border-violet-200 dark:border-[#1F2436] flex items-center gap-3 text-xs text-slate-700 dark:text-slate-200">
              <Loader2 className="w-4 h-4 animate-spin text-[#7C3AED] dark:text-violet-400 shrink-0" />
              <span>
                Setting up sample demo ({seedProgress.current}/{seedProgress.total}):{' '}
                {seedProgress.title}
              </span>
            </div>
          )}

          {activeSection === 'overview' && (
            <OverviewModule
              user={user}
              workspaceId={activeWorkspaceId}
              workspaceName={activeWorkspace?.name || 'Organization Memory'}
              isDemoWorkspace={Boolean(activeWorkspace?.isDemo)}
              documents={workspaceData.documents}
              knowledgeUnitCount={workspaceData.knowledgeUnitCount}
              decisions={workspaceData.decisions}
              discoveries={workspaceData.discoveries}
              edgesCount={workspaceData.graphEdges.length}
              activities={workspaceData.activities}
              loading={loadingWorkspace}
              onQuickAsk={(q) => {
                setQuickAskPrompt(q);
                handleSelectSection('ask');
              }}
              onNavigate={handleSelectSection}
              onInspectDocument={(docItem, page, excerpt) =>
                setInspectedDoc({ doc: docItem, page, excerpt })
              }
              onLoadDemo={() => void handleLoadNexoraDemo()}
              seedingDemo={seedingDemo}
            />
          )}

          {activeSection === 'vault' && activeWorkspaceId && (
            <VaultModule
              user={user}
              workspaceId={activeWorkspaceId}
              documents={workspaceData.documents}
              initialFilter={vaultFilter}
              onClearInitialFilter={() => setVaultFilter(null)}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(docItem) => setInspectedDoc({ doc: docItem })}
              onDiscoveryTriggered={(count, contradictionsCount) => {
                const parts: string[] = [];
                if (count > 0) {
                  parts.push(
                    `Echo Radar found ${count} related past solution${count > 1 ? 's' : ''}`,
                  );
                }
                if (contradictionsCount > 0) {
                  parts.push(
                    `Echo Guardian flagged ${contradictionsCount} possible decision conflict${contradictionsCount > 1 ? 's' : ''}`,
                  );
                }
                if (parts.length > 0) {
                  setDiscoveryBanner(`${parts.join(' · ')}.`);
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
              initialScope={quickAskScope}
              onClearInitialQuestion={() => {
                setQuickAskPrompt('');
                setQuickAskScope('ALL');
              }}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectCitation={(docItem, page, excerpt) =>
                setInspectedDoc({ doc: docItem, page, excerpt })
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
              onInspectDocument={(docItem, page, excerpt) =>
                setInspectedDoc({ doc: docItem, page, excerpt })
              }
              onGoToVault={() => handleSelectSection('vault')}
              onExploreKnowledge={(projName) => {
                setNexusFilter({ project: projName || 'ALL', search: '' });
                handleSelectSection('nexus');
              }}
            />
          )}

          {activeSection === 'timeline' && activeWorkspaceId && (
            <TimelineModule
              workspaceId={activeWorkspaceId}
              decisions={workspaceData.decisions}
              contradictions={workspaceData.contradictions}
              documents={workspaceData.documents}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(docItem, page, excerpt) =>
                setInspectedDoc({ doc: docItem, page, excerpt })
              }
              onNavigateConflicts={() => handleSelectSection('conflicts')}
            />
          )}

          {activeSection === 'conflicts' && activeWorkspaceId && (
            <ConflictsModule
              workspaceId={activeWorkspaceId}
              user={user}
              contradictions={workspaceData.contradictions}
              documents={workspaceData.documents}
              onRefresh={() => refreshWorkspaceData(activeWorkspaceId)}
              onInspectDocument={(docItem, page, excerpt) =>
                setInspectedDoc({ doc: docItem, page, excerpt })
              }
              onNavigateTimeline={() => handleSelectSection('timeline')}
            />
          )}

          {activeSection === 'nexus' && (
            <NexusModule
              user={user}
              workspaceId={activeWorkspaceId}
              graphNodes={workspaceData.graphNodes}
              graphEdges={workspaceData.graphEdges}
              documents={workspaceData.documents}
              decisions={workspaceData.decisions}
              discoveries={workspaceData.discoveries}
              theme={theme}
              initialFilter={nexusFilter}
              onClearInitialFilter={() => setNexusFilter(null)}
              onInspectDocument={(docItem) => setInspectedDoc({ doc: docItem })}
              onOpenInVault={(docItem, query, projName) => {
                setVaultFilter({
                  search: docItem?.title || query || '',
                  project: docItem ? 'ALL' : projName || 'ALL',
                });
                handleSelectSection('vault');
              }}
              onAskAboutNode={(question, projName) => {
                setQuickAskScope(projName || 'ALL');
                setQuickAskPrompt(question);
                handleSelectSection('ask');
              }}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsModule
              user={user}
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              theme={theme}
              onChangeTheme={handleChangeTheme}
              notificationPreferences={notificationPrefs}
              onChangeNotificationPreferences={handleChangeNotificationPreferences}
              onUserProfileUpdated={handleProfileUpdated}
              onSelectWorkspace={(wsId) => void handleSelectWorkspace(wsId)}
              onCreateWorkspace={handleCreateWorkspace}
              onLoadNexoraDemo={handleLoadNexoraDemo}
              seedingDemo={seedingDemo}
              seedProgress={seedProgress}
            />
          )}

          {activeSection === 'help' && <HelpModule onNavigate={handleSelectSection} />}
        </main>
      </div>

      <DocumentModal
        document={inspectedDoc?.doc || null}
        highlightPage={inspectedDoc?.page}
        highlightExcerpt={inspectedDoc?.excerpt}
        onClose={() => setInspectedDoc(null)}
        onAskQuestion={(q) => {
          setQuickAskPrompt(q);
          handleSelectSection('ask');
        }}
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
