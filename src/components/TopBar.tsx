import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, ChevronDown, LogOut, Radar } from 'lucide-react';
import type { NavSection, RadarDiscovery, Workspace } from '../types/echo.ts';

interface TopBarProps {
  user: User;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onSignOut: () => void;
  discoveries: RadarDiscovery[];
  onNavigate: (section: NavSection) => void;
  activeSection: NavSection;
}

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Overview',
  vault: 'Echo Vault',
  ask: 'Echo Ask',
  radar: 'Echo Radar',
  timeline: 'Echo Timeline',
  nexus: 'Echo Nexus',
  settings: 'Settings',
};

export function TopBar({
  user,
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onSignOut,
  discoveries,
  onNavigate,
  activeSection,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);

  const unread = discoveries.filter((d) => !d.acknowledged);

  return (
    <header className="h-16 shrink-0 px-6 border-b border-white/10 bg-[#0A1020]/80 backdrop-blur-md flex items-center justify-between gap-8 relative z-20">
      {/* Zone 1: Active Workspace & View Context */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setWsOpen((v) => !v);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-sm text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <span className="font-medium truncate max-w-[220px]">
              {activeWorkspace?.name || 'Workspace'}
            </span>
            {activeWorkspace?.isDemo && (
              <span className="text-xs text-violet-300 font-normal">· Demo</span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {wsOpen && (
            <div className="absolute left-0 mt-2 w-72 rounded-xl bg-[#0D1326] border border-white/15 py-1.5 z-30">
              <div className="px-3 py-1.5 text-xs text-slate-400 border-b border-white/10">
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
                        ? 'bg-violet-600/15 text-white'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    {ws.isDemo && <span className="text-xs text-violet-300 shrink-0 ml-2">Synthetic</span>}
                  </button>
                ))}
              </div>
              <div className="border-t border-white/10 pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setWsOpen(false);
                    onNavigate('settings');
                  }}
                  className="w-full text-left px-2 py-1.5 text-xs text-violet-300 hover:text-violet-200 rounded-md hover:bg-white/5 cursor-pointer"
                >
                  Manage or create workspace in Settings
                </button>
              </div>
            </div>
          )}
        </div>

        <span className="hidden sm:inline text-slate-600" aria-hidden="true">
          /
        </span>
        <span className="hidden sm:inline text-sm text-slate-300 whitespace-nowrap">
          {SECTION_TITLES[activeSection]}
        </span>
      </div>

      {/* Zone 2 & 3: Notifications + User Profile */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
              setWsOpen(false);
            }}
            aria-label="Echo Radar notifications"
            className="relative p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 border border-white/10 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-violet-600 text-white text-[11px] font-mono tabular-nums flex items-center justify-center">
                {unread.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#0D1326] border border-white/15 p-3 z-30 space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <span className="text-xs font-semibold text-white">Echo Radar Alerts</span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {unread.length} unread
                </span>
              </div>
              {unread.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  No unread proactive discoveries. Upload a new document to trigger Echo Radar.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {unread.slice(0, 5).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigate('radar');
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-violet-300">
                        <Radar className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {d.sourceProjectName} &rarr; {d.historicalProjectName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 line-clamp-2">{d.currentProblem}</p>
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
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-white/5 border border-white/10 transition-colors cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-violet-600/30 border border-violet-500/40 text-xs font-medium text-violet-200 flex items-center justify-center">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="hidden md:inline text-sm text-slate-200 max-w-[140px] truncate">
              {user.displayName || user.email}
            </span>
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0D1326] border border-white/15 p-2 z-30 space-y-1">
              <div className="px-2.5 py-2 border-b border-white/10">
                <p className="text-sm font-medium text-white truncate">
                  {user.displayName || 'Workspace Member'}
                </p>
                <p className="text-xs text-slate-400 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
