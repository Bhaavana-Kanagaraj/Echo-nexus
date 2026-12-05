import { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  Bell,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type {
  NotificationPreferences,
  ThemeMode,
  Workspace,
} from '../types/echo.ts';
import {
  fetchAiStatusApi,
  testAiConnectionApi,
  type AiConnectionTestResponse,
  type AiStatusResponse,
} from '../services/apiService.ts';
import { saveUserPreferences } from '../services/workspaceService.ts';
import { isLocalSessionUser } from '../lib/localFallback.ts';

interface SettingsModuleProps {
  user: User;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  notificationPreferences: NotificationPreferences;
  onChangeNotificationPreferences: (prefs: NotificationPreferences) => Promise<void>;
  onUserProfileUpdated: () => Promise<void>;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onLoadNexoraDemo: () => Promise<void>;
  seedingDemo: boolean;
  seedProgress: { current: number; total: number; title: string } | null;
}

export function SettingsModule({
  user,
  workspaces,
  activeWorkspace,
  theme,
  onChangeTheme,
  notificationPreferences,
  onChangeNotificationPreferences,
  onUserProfileUpdated,
  onSelectWorkspace,
  onCreateWorkspace,
  onLoadNexoraDemo,
  seedingDemo,
  seedProgress,
}: SettingsModuleProps) {
  // Profile
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password change
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Notifications
  const [savingNotifs, setSavingNotifs] = useState(false);

  // Workspaces
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // AI Status & Live Connection Test
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user.displayName || '');
  }, [user.displayName]);

  useEffect(() => {
    let active = true;
    setLoadingStatus(true);
    fetchAiStatusApi(user)
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch((err) => {
        if (active) setAiError(err instanceof Error ? err.message : 'Unable to check AI services.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      setProfileError('Please enter your full name.');
      return;
    }
    setSavingProfile(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      if (!isLocalSessionUser(user)) {
        await updateProfile(user, { displayName: clean });
      }
      await saveUserPreferences(user, { displayName: clean });
      await onUserProfileUpdated();
      setProfileNotice('Your name has been updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (!user.email) {
      setPasswordError('Account email unavailable for verification.');
      return;
    }

    setSavingPassword(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordNotice('Your password has been changed.');
    } catch (err) {
      setPasswordError(
        err instanceof Error
          ? err.message
          : 'Could not update password. Double-check your current password.',
      );
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleToggleNotif(key: 'smartDiscoveries' | 'documentUploads' | 'conflictAlerts') {
    setSavingNotifs(true);
    try {
      await onChangeNotificationPreferences({
        ...notificationPreferences,
        [key]: !notificationPreferences[key],
      });
    } finally {
      setSavingNotifs(false);
    }
  }

  async function handleCreateWorkspaceSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = newWorkspaceName.trim();
    if (!clean) return;
    setCreatingWorkspace(true);
    setWorkspaceError(null);
    try {
      await onCreateWorkspace(clean);
      setNewWorkspaceName('');
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Could not create workspace.');
    } finally {
      setCreatingWorkspace(false);
    }
  }

  async function handleTestAiConnection() {
    setTestingAi(true);
    setAiError(null);
    try {
      const result = await testAiConnectionApi(user, 'all');
      setTestResult(result);
      setAiStatus(result.status);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not run AI connection test.');
    } finally {
      setTestingAi(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage your profile, password, appearance, notifications, workspaces, and live AI service
          connections.
        </p>
      </div>

      {/* Profile Settings */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <UserIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Profile</h2>
        </div>

        {profileError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
            {profileError}
          </div>
        )}
        {profileNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200">
            {profileNotice}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="grid sm:grid-cols-2 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Full Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={120}
              className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Email Address
            </label>
            <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-[#1F2436] text-sm text-slate-600 dark:text-slate-300">
              <span className="truncate">{user.email}</span>
              {user.emailVerified && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                  Verified
                </span>
              )}
            </div>
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{savingProfile ? 'Saving...' : 'Save Name'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Password & Security */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Password &amp; Security
          </h2>
        </div>

        {!hasPasswordProvider ? (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            You signed in using Google. Password management and two-step verification are handled
            through your Google Account security settings.
          </p>
        ) : (
          <form onSubmit={handleChangePassword} className="space-y-4">
            {passwordError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
                {passwordError}
              </div>
            )}
            {passwordNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200">
                {passwordNotice}
              </div>
            )}
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/15 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingPassword ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Theme & Notification Preferences */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Theme &amp; Notifications
            </h2>
          </div>
          {savingNotifs && <span className="text-xs text-slate-400">Saving...</span>}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1F2436]">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">Color Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dark mode is the default workspace appearance. Switch anytime.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] self-start">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {[
            {
              key: 'smartDiscoveries' as const,
              title: 'Echo Radar Alerts',
              desc: 'Show notifications when new documents match historical solutions in Echo Radar.',
            },
            {
              key: 'conflictAlerts' as const,
              title: 'Echo Guardian Alerts',
              desc: 'Notify when newer decisions may conflict with earlier team records.',
            },
            {
              key: 'documentUploads' as const,
              title: 'Echo Vault Upload Updates',
              desc: 'Notify when newly uploaded files finish Knowledge Ingestion and indexing.',
            },
          ].map((pref) => {
            const enabled = notificationPreferences[pref.key];
            return (
              <div key={pref.key} className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {pref.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{pref.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => void handleToggleNotif(pref.key)}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                    enabled ? 'bg-[#7C3AED]' : 'bg-slate-300 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Workspaces */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Workspaces</h2>

        {workspaceError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
            {workspaceError}
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-white/10 border border-slate-200 dark:border-[#1F2436] rounded-lg overflow-hidden">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className="px-4 py-3 bg-slate-50/50 dark:bg-[#090A0F] flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {ws.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {ws.isDemo ? 'Sample Demo Workspace' : 'Team Workspace'}
                </p>
              </div>

              {ws.id === activeWorkspace?.id ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Active</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                >
                  Switch
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateWorkspaceSubmit} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={100}
            value={newWorkspaceName}
            onChange={(e) => setNewWorkspaceName(e.target.value)}
            placeholder="Create a new workspace (e.g., Operations Team)"
            className="flex-1 px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] focus:border-indigo-500 focus:outline-none text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={creatingWorkspace || !newWorkspaceName.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/15 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            {creatingWorkspace ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>Create Workspace</span>
          </button>
        </form>
      </section>

      {/* Sample Demo Workspace Initializer */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Nexora Technologies — Sample Demo Workspace
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Creates a sample workspace with 4 historical documents across Projects Atlas, Nova,
              and Orion. Afterwards, upload the sample incident note in Echo Vault to watch Echo
              Radar discover a historical solution live.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLoadNexoraDemo()}
            disabled={seedingDemo}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seedingDemo ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{seedingDemo ? 'Setting Up Demo...' : 'Create Sample Demo Workspace'}</span>
          </button>
        </div>

        {seedProgress && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-1">
            <p className="text-xs text-indigo-600 dark:text-indigo-300 font-mono tabular-nums">
              Uploading document {seedProgress.current} of {seedProgress.total}...
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              {seedProgress.title}
            </p>
          </div>
        )}
      </section>

      {/* Live AI Services Status & Verification */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                AI Services Status
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live server-side connectivity for Gemini and Adaption AI. API keys are never shown in
                the browser.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleTestAiConnection()}
            disabled={testingAi}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap self-start cursor-pointer"
          >
            {testingAi ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{testingAi ? 'Testing...' : 'Test Connection'}</span>
          </button>
        </div>

        {aiError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200">
            {aiError}
          </div>
        )}

        {loadingStatus ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Checking AI services...</p>
        ) : aiStatus ? (
          <div className="grid md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Google Gemini (RAG &amp; Summaries)
                </span>
                <span
                  className={`font-medium ${
                    aiStatus.gemini.configured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {aiStatus.gemini.configured ? 'Configured' : 'API Key Missing'}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 font-mono">
                Chat &amp; Summaries: {aiStatus.gemini.generationModel}
              </p>
              <p className="text-slate-500 dark:text-slate-400 font-mono">
                Search Index: {aiStatus.gemini.embeddingModel}
              </p>
              {testResult?.gemini && (
                <p
                  className={`pt-1 font-medium ${
                    testResult.gemini.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-300'
                  }`}
                >
                  Test: {testResult.gemini.message}
                </p>
              )}
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Adaption AI (Discovery Review)
                </span>
                <span
                  className={`font-medium ${
                    aiStatus.adaption.available
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : aiStatus.adaption.configured && aiStatus.adaption.enabled
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {!aiStatus.adaption.enabled
                    ? 'Disabled'
                    : !aiStatus.adaption.configured
                      ? 'Not Configured'
                      : aiStatus.adaption.available
                        ? 'Connected'
                        : 'Ready / Unverified'}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 font-mono">
                Model: {aiStatus.adaption.resolvedModel || aiStatus.adaption.configuredModel || 'auto'}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Stateless review mode (`store: false`, `agentic_memory: false`)
              </p>
              {aiStatus.adaption.lastError && (
                <p className="text-rose-600 dark:text-rose-300">{aiStatus.adaption.lastError}</p>
              )}
              {testResult?.adaption && (
                <p
                  className={`pt-1 font-medium ${
                    testResult.adaption.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-300'
                  }`}
                >
                  Test: {testResult.adaption.message}
                </p>
              )}
            </div>
          </div>
        ) : null}

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <p>
            Every workspace is isolated per authenticated account via Firebase Authentication and
            Firestore security rules, and all AI calls run exclusively on the Cloud Run backend
            listening on <code className="font-mono text-indigo-600 dark:text-indigo-300">0.0.0.0:$PORT</code>.
          </p>
        </div>
      </section>
    </div>
  );
}
