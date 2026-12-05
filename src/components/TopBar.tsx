import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronDown,
  FileText,
  HelpCircle,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  DecisionContradiction,
  NavSection,
  NotificationPreferences,
  RadarDiscovery,
  ThemeMode,
  VaultDocument,
  Workspace,
} from '../types/echo.ts';

interface TopBarProps {
  user: User;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onSignOut: () => void;
  discoveries: RadarDiscovery[];
  documents: VaultDocument[];
  contradictions: DecisionContradiction[];
  notificationPreferences: NotificationPreferences;
  onMarkAllNotificationsRead: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (section: NavSection) => void;
  activeSection: NavSection;
}

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Dashboard',
  vault: 'Echo Vault',
  ask: 'Echo Ask',
  radar: 'Echo Radar',
  timeline: 'Echo Timeline',
  nexus: 'Echo Nexus',
  conflicts: 'Echo Guardian',
  about: 'About ECHO NEXUS',
  settings: 'Settings',
  help: 'Help & Support',
};

interface NotificationItem {
  id: string;
  kind: 'discovery' | 'conflict' | 'document';
  title: string;
  detail: string;
  target: NavSection;
}

function toTimestampMs(val: unknown): number {
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function TopBar({
  user,
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onSignOut,
  discoveries,
  documents,
  contradictions,
  notificationPreferences,
  onMarkAllNotificationsRead,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNavigate,
  activeSection,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);

  const lastReadMs = notificationPreferences.lastNotificationsReadAt
    ? Date.parse(notificationPreferences.lastNotificationsReadAt) || 0
    : 0;

  const notificationItems: NotificationItem[] = [];

  if (notificationPreferences.smartDiscoveries) {
    for (const d of discoveries.filter((x) => !x.acknowledged)) {
      const itemMs = toTimestampMs(d.createdAt);
      if (!lastReadMs || itemMs === 0 || itemMs > lastReadMs) {
        notificationItems.push({
          id: `disc_${d.id}`,
          kind: 'discovery',
          title: `Echo Radar discovery: ${d.sourceProjectName} & ${d.historicalProjectName}`,
          detail: d.currentProblem,
          target: 'radar',
        });
      }
    }
  }

  if (notificationPreferences.conflictAlerts) {
    for (const c of contradictions.filter((x) => x.status === 'open')) {
      const itemMs = toTimestampMs(c.createdAt);
      if (!lastReadMs || itemMs === 0 || itemMs > lastReadMs) {
        notificationItems.push({
          id: `conf_${c.id}`,
          kind: 'conflict',
          title: `Echo Guardian alert: ${c.decisionATitle}`,
          detail: c.explanation,
          target: 'conflicts',
        });
      }
    }
  }

  if (notificationPreferences.documentUploads) {
    for (const docItem of documents.slice(0, 6)) {
      if (docItem.isDemoSeed) continue;
      const itemMs = toTimestampMs(docItem.createdAt);
      if (itemMs > lastReadMs && docItem.processingStatus === 'completed') {
        notificationItems.push({
          id: `doc_${docItem.id}`,
          kind: 'document',
          title: `Document ready: ${docItem.title}`,
          detail: `${docItem.projectName} · ${docItem.contentDate}`,
          target: 'vault',
        });
      }
    }
  }

  return (
    <header className="h-16 shrink-0 px-4 sm:px-6 border-b border-slate-200 dark:border-[#1F2436] bg-white/95 dark:bg-[#11131D]/95 backdrop-blur-md flex items-center justify-between gap-4 relative z-20">
      {/* Left: Mobile Menu + Workspace Switcher + Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setWsOpen((v) => !v);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-sm text-slate-900 dark:bg-[#090A0F] dark:hover:bg-white/5 dark:border-[#1F2436] dark:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <span className="font-medium truncate max-w-[200px] sm:max-w-[340px]">
              {activeWorkspace?.name || 'Workspace'}
            </span>
            {activeWorkspace?.isDemo && (
              <span className="text-xs text-violet-600 dark:text-violet-300 font-medium">
                · Demo
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {wsOpen && (
            <div className="absolute left-0 mt-2 w-80 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-lg py-1.5 z-30">
              <div className="px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#1F2436]">
                Workspaces
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {workspaces.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      onSelectWorkspace(ws.id);
                      setWsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between transition-colors cursor-pointer ${
                      ws.id === activeWorkspace?.id
                        ? 'bg-violet-50 text-violet-700 font-medium dark:bg-[#7C3AED]/15 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    {ws.isDemo && (
                      <span className="text-xs text-violet-600 dark:text-violet-300 shrink-0 ml-2">
                        Demo
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-100 dark:border-[#1F2436] pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setWsOpen(false);
                    onNavigate('settings');
                  }}
                  className="w-full text-left px-2 py-1.5 text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200 rounded-md hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Manage or create workspace in Settings
                </button>
              </div>
            </div>
          )}
        </div>

        <span className="hidden sm:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
          /
        </span>
        <span className="hidden sm:inline text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {SECTION_TITLES[activeSection]}
        </span>
      </div>

      {/* Right: Theme Toggle + Notifications + Profile */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5 dark:border-[#1F2436] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
              setWsOpen(false);
            }}
            aria-label="Notifications"
            className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5 dark:border-[#1F2436] transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {notificationItems.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7C3AED] text-white text-[11px] font-mono tabular-nums flex items-center justify-center">
                {notificationItems.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-lg p-3 z-30 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-[#1F2436]">
                <div>
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Notifications
                  </span>
                  <span className="ml-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {notificationItems.length} unread
                  </span>
                </div>
                {notificationItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onMarkAllNotificationsRead();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-300 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              {notificationItems.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  You&apos;re all caught up. New Echo Radar discoveries, Echo Guardian alerts, and
                  completed uploads appear here.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {notificationItems.slice(0, 7).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigate(item.target);
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 dark:bg-[#090A0F] dark:hover:bg-white/5 dark:border-[#1F2436] transition-colors space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium">
                        {item.kind === 'discovery' && (
                          <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0" />
                        )}
                        {item.kind === 'conflict' && (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                        )}
                        {item.kind === 'document' && (
                          <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300 shrink-0" />
                        )}
                        <span className="text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.detail}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
              setWsOpen(false);
            }}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 border border-slate-200 dark:bg-[#090A0F] dark:hover:bg-white/5 dark:border-[#1F2436] transition-colors cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-violet-100 border border-violet-200 text-xs font-semibold text-violet-700 dark:bg-[#7C3AED]/30 dark:border-[#7C3AED]/50 dark:text-violet-200 flex items-center justify-center">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="hidden md:inline text-sm font-medium text-slate-700 dark:text-slate-200 max-w-[140px] truncate">
              {user.displayName || user.email}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-lg p-2 z-30 space-y-1">
              <div className="px-2.5 py-2 border-b border-slate-100 dark:border-[#1F2436]">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user.displayName || 'Team Member'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onNavigate('settings');
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4 text-slate-400" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onNavigate('help');
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-slate-400" />
                <span>Help &amp; Support</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 dark:text-slate-300 dark:hover:text-rose-300 dark:hover:bg-rose-500/10 dark:border-[#1F2436] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </header>
  );
}
