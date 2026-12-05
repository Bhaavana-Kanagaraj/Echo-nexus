import {
  AlertTriangle,
  Clock,
  FolderOpen,
  HelpCircle,
  Info,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/echo.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  unreadDiscoveriesCount: number;
  openConflictsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSignOut: () => void;
}

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'vault', label: 'Echo Vault', icon: FolderOpen },
  { id: 'ask', label: 'Echo Ask', icon: MessageSquareText },
  { id: 'radar', label: 'Echo Radar', icon: Sparkles },
  { id: 'timeline', label: 'Echo Timeline', icon: Clock },
  { id: 'nexus', label: 'Echo Nexus', icon: Network },
  { id: 'conflicts', label: 'Echo Guardian', icon: AlertTriangle },
  { id: 'about', label: 'About ECHO NEXUS', icon: Info },
];

const SECONDARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: typeof Settings;
}> = [
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & Support', icon: HelpCircle },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  unreadDiscoveriesCount,
  openConflictsCount,
  mobileOpen,
  onCloseMobile,
  onSignOut,
}: SidebarProps) {
  function handleNavClick(section: NavSection) {
    onSelectSection(section);
    onCloseMobile();
  }

  function renderNavButton(
    item: { id: NavSection; label: string; icon: typeof LayoutDashboard },
    isCollapsed: boolean,
  ) {
    const Icon = item.icon;
    const isActive = activeSection === item.id;
    const badgeCount =
      item.id === 'radar'
        ? unreadDiscoveriesCount
        : item.id === 'conflicts'
          ? openConflictsCount
          : 0;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavClick(item.id)}
        title={isCollapsed ? item.label : undefined}
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
          isActive
            ? 'bg-violet-50 text-violet-700 border border-violet-200 dark:bg-[#7C3AED]/15 dark:text-violet-200 dark:border-[#7C3AED]/40'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/5'
        } ${isCollapsed ? 'justify-center px-0' : ''}`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 ${
            isActive
              ? 'text-[#7C3AED] dark:text-violet-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        />
        {!isCollapsed && (
          <span className="flex-1 text-left whitespace-nowrap truncate">{item.label}</span>
        )}
        {!isCollapsed && badgeCount > 0 && (
          <span
            className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
              item.id === 'conflicts'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                : 'bg-violet-100 text-violet-700 dark:bg-[#7C3AED]/25 dark:text-violet-200'
            }`}
          >
            {badgeCount}
          </span>
        )}
      </button>
    );
  }

  const sidebarContent = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;
    return (
      <div className="h-full flex flex-col bg-white dark:bg-[#11131D] border-r border-slate-200 dark:border-[#1F2436]">
        <div className="h-16 px-4 border-b border-slate-200 dark:border-[#1F2436] flex items-center justify-between shrink-0">
          {isCollapsed ? (
            <div className="mx-auto">
              <BrandLogo size="sm" showText={false} />
            </div>
          ) : (
            <BrandLogo size="sm" showText />
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : !isCollapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {!isMobileDrawer && isCollapsed && (
          <div className="px-2 pt-3 flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
          {PRIMARY_NAV.map((item) => renderNavButton(item, isCollapsed))}

          <div className="pt-3 mt-3 border-t border-slate-200 dark:border-[#1F2436] space-y-1">
            {SECONDARY_NAV.map((item) => renderNavButton(item, isCollapsed))}
          </div>
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-[#1F2436] space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onSignOut();
            }}
            title={isCollapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-500/10 transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span>Sign Out</span>}
          </button>
          {!isCollapsed && (
            <p className="px-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Never solve the same problem twice.
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent(true)}</aside>
        </div>
      )}
    </>
  );
}
