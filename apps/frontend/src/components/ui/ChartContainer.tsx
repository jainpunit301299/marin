import React from 'react';
import { Card } from './Card';
import { Badge } from './Badge';

export function ChartContainer({
  title,
  subtitle,
  isEmpty = true,
  emptyMessage = 'Chart telemetry awaits closed paper executions.',
  children,
}: {
  title: string;
  subtitle?: string;
  isEmpty?: boolean;
  emptyMessage?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={<Badge variant="neutral">Telemetry</Badge>}
    >
      {isEmpty ? (
        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500">
          {emptyMessage}
        </div>
      ) : (
        <div className="h-48 w-full">{children}</div>
      )}
    </Card>
  );
}
