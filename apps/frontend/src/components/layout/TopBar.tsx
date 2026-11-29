import { useEffect, useState } from 'react';
import { Menu, LogOut, Zap, Clock } from 'lucide-react';
import type { HealthStatus } from '@ptrm/shared';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../lib/api';
import { formatISTTime } from '../../lib/formatters';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function TopBar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { user, logout } = useAuth();
  const [istTime, setIstTime] = useState(() => formatISTTime());
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setIstTime(formatISTTime());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const fetchHealth = async () => {
      try {
        const res = await apiClient.get<HealthStatus>('/health');
        if (active) setHealth(res);
      } catch {
        if (active) setHealth(null);
      }
    };
    void fetchHealth();
    const interval = setInterval(() => void fetchHealth(), 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const dbConnected = Boolean(health?.database.connected);
  const dbStatusLabel = health ? (dbConnected ? 'ONLINE' : 'DEGRADED') : 'OFFLINE';

  return (
    <header className="z-10 flex h-14 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-4 lg:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span className="font-bold tracking-tight">PAPER MODE</span>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span className="hidden font-normal text-emerald-700 sm:inline">
            Live Execution &amp; AI Orders Disabled
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div
          className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono-nums text-xs font-medium text-slate-600 md:flex"
          title={dbConnected ? 'MySQL Connected' : 'MySQL Disconnected / Degraded'}
        >
          <Zap className={`h-3.5 w-3.5 ${dbConnected ? 'text-emerald-500' : 'text-amber-500'}`} />
          <span>DB:</span>
          <span className={`font-semibold ${dbConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
            {dbStatusLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono-nums text-xs text-slate-700">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-semibold">{istTime}</span>
          <span className="text-[10px] text-slate-400">IST</span>
        </div>

        {user && (
          <>
            <div className="hidden h-4 w-px bg-slate-200 sm:block" />
            <div className="flex items-center gap-2.5 pl-0.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-slate-700 to-slate-900 text-xs font-semibold text-white ring-2 ring-slate-100">
                {getInitials(user.fullName)}
              </div>
              <div className="hidden flex-col text-left md:flex">
                <span className="text-xs font-semibold leading-tight text-slate-900">
                  {user.fullName}
                </span>
                <span className="font-mono-nums text-[11px] leading-none text-slate-500">
                  {user.email}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out"
                aria-label="Sign out"
                className="ml-1 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
