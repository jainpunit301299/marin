import { X, CheckCircle2, AlertTriangle, Info, AlertOctagon } from 'lucide-react';
import { useNotifications, type ToastVariant } from '../../context/NotificationContext';

const STYLES: Record<ToastVariant, { border: string; icon: typeof Info; color: string }> = {
  success: { border: 'border-emerald-200', icon: CheckCircle2, color: 'text-emerald-600' },
  error: { border: 'border-rose-200', icon: AlertOctagon, color: 'text-rose-600' },
  warning: { border: 'border-amber-200', icon: AlertTriangle, color: 'text-amber-600' },
  info: { border: 'border-blue-200', icon: Info, color: 'text-blue-600' },
};

export function ToastContainer() {
  const { toasts, dismiss } = useNotifications();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2">
      {toasts.map((toast) => {
        const cfg = STYLES[toast.variant];
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-2.5 rounded-xl border bg-white p-3.5 shadow-lg ${cfg.border}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.color}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[11px] text-slate-500">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
