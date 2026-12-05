import {
  Clock,
  FolderArchive,
  LayoutDashboard,
  MessageSquareText,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Settings,
} from 'lucide-react';
import type { NavSection } from '../types/echo.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  unreadDiscoveriesCount: number;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'vault', label: 'Echo Vault', icon: FolderArchive },
  { id: 'ask', label: 'Echo Ask', icon: MessageSquareText },
  { id: 'radar', label: 'Echo Radar', icon: Radar },
  { id: 'timeline', label: 'Echo Timeline', icon: Clock },
  { id: 'nexus', label: 'Echo Nexus', icon: Network },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  unreadDiscoveriesCount,
}: SidebarProps) {
  return (
    <aside
      className={`shrink-0 bg-[#0A1020] border-r border-white/10 flex flex-col transition-all duration-200 ${
        collapsed ? 'w-[72px]' : 'w-[248px]'
      }`}
    >
      <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-600/20 border border-violet-500/40 flex items-center justify-center shrink-0">
              <Radar className="w-4 h-4 text-violet-400" />
            </div>
            <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap truncate">
              Echo Nexus
            </span>
          </div>
        )}
        {collapsed && (
          <div className="w-8 h-8 rounded-lg bg-violet-600/20 border border-violet-500/40 flex items-center justify-center mx-auto">
            <Radar className="w-4 h-4 text-violet-400" />
          </div>
        )}
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="px-2 pt-3 flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-violet-600/15 text-white border border-violet-500/35'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-violet-400' : ''}`} />
              {!collapsed && (
                <span className="flex-1 text-left whitespace-nowrap truncate">{item.label}</span>
              )}
              {!collapsed && item.id === 'radar' && unreadDiscoveriesCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-violet-300">
                  {unreadDiscoveriesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="p-4 border-t border-white/10">
          <p className="text-xs text-slate-400 leading-relaxed">
            Never solve the same problem twice.
          </p>
        </div>
      )}
    </aside>
  );
}
