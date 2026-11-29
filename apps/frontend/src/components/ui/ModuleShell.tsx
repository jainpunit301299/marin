import { Construction, Lock } from 'lucide-react';
import { Card } from './Card';
import { Badge } from './Badge';

export function ModuleShell({
  title,
  category,
  description,
  plannedFeatures,
  dependencies,
}: {
  title: string;
  category: string;
  description: string;
  plannedFeatures: string[];
  dependencies: string[];
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-slate-900 uppercase">{title}</h1>
            <Badge variant="warning">Shell Module</Badge>
            <Badge variant="info">Paper Phase Only</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {category} — {description}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Module Status" className="lg:col-span-2">
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <Construction className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-amber-900">Planned Phase 4 Capability</p>
              <p className="text-amber-800">
                This module is intentionally scoped as a structural shell. No synthetic P&amp;L,
                fake order execution, or simulated market feeds are rendered here.
              </p>
            </div>
          </div>

          <div className="mt-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Planned Capabilities
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {plannedFeatures.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card title="Architectural Guardrails">
          <div className="space-y-3 text-xs text-slate-700">
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              <Lock className="h-3.5 w-3.5 text-emerald-600" />
              <span className="font-medium">Paper Mode Enforced on Backend</span>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Foundation Dependencies
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-600">
                {dependencies.map((dep) => (
                  <li key={dep} className="font-mono-nums text-[11px]">
                    • {dep}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
