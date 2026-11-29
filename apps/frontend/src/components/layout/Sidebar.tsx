import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  ArrowUpDown,
  Layers,
  ShieldAlert,
  ShieldCheck,
  BookOpen,
  BarChart3,
  Dna,
  Bot,
  History,
  Cable,
  Cpu,
  FileSearch,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  status: 'active' | 'shell';
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Terminal',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, status: 'active' },
      { to: '/trading-plans', label: 'Trading Plans', icon: ClipboardList, status: 'active' },
      { to: '/trade-entry', label: 'Trade Entry', icon: ArrowUpDown, status: 'active' },
      { to: '/positions', label: 'Positions', icon: Layers, status: 'active' },
    ],
  },
  {
    title: 'Risk & Protection',
    items: [
      { to: '/risk-manager', label: 'Risk Manager', icon: ShieldAlert, status: 'active' },
      { to: '/profit-protection', label: 'Profit Protection', icon: ShieldCheck, status: 'active' },
    ],
  },
  {
    title: 'Intelligence',
    items: [
      { to: '/journal', label: 'Journal', icon: BookOpen, status: 'active' },
      { to: '/analytics', label: 'Analytics', icon: BarChart3, status: 'active' },
      { to: '/trading-dna', label: 'Trading DNA', icon: Dna, status: 'active' },
      { to: '/ai-coach', label: 'AI Coach', icon: Bot, status: 'active' },
      { to: '/backtesting', label: 'Backtesting', icon: History, status: 'shell' },
    ],
  },
  {
    title: 'System & Integrations',
    items: [
      { to: '/settings/brokers', label: 'Broker Connections', icon: Cable, status: 'active' },
      { to: '/settings/ai-providers', label: 'AI Provider Settings', icon: Cpu, status: 'active' },
      { to: '/audit-logs', label: 'Audit Logs', icon: FileSearch, status: 'active' },
    ],
  },
];

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between border-r border-slate-200/80 bg-white shadow-[1px_0_4px_rgba(0,0,0,0.02)] select-none">
      <div className="flex flex-1 flex-col overflow-y-auto">
        {/* Brand Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-100 px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 font-bold text-white shadow-sm shadow-blue-500/30">
                <span className="text-sm tracking-tighter">P</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-bold tracking-tight text-slate-900">PTRM</span>
                <span className="font-mono-nums text-[11px] font-medium text-slate-400">v0.1</span>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 lg:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {collapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <ChevronsLeft className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 space-y-5 p-3" aria-label="Primary Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              {!collapsed && (
                <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `group flex items-center justify-between rounded-md px-3 py-2 text-[13px] transition-colors ${
                          isActive
                            ? 'border border-blue-200/70 bg-blue-50/75 font-semibold text-blue-700 shadow-2xs'
                            : 'border border-transparent font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex items-center gap-2.5 truncate">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive
                                  ? 'text-blue-600'
                                  : 'text-slate-400 group-hover:text-slate-600'
                              }`}
                            />
                            {!collapsed && <span className="truncate">{item.label}</span>}
                          </span>
                          {!collapsed && item.status === 'shell' && (
                            <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold uppercase text-slate-500">
                              SHELL
                            </span>
                          )}
                          {!collapsed && isActive && item.status !== 'shell' && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Execution Status Footer */}
      {!collapsed && (
        <div className="border-t border-slate-100 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <span className="font-medium text-slate-500">Execution:</span>
            <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono-nums text-[10px] font-bold tracking-wide text-emerald-700">
              PAPER ONLY
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className={`hidden shrink-0 lg:block ${collapsed ? 'w-16' : 'w-64'}`}>
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onCloseMobile} />
          <aside className="relative z-50 w-64">{sidebarBody}</aside>
        </div>
      )}
    </>
  );
}
