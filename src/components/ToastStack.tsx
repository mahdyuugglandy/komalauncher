import React from 'react';
import { X, CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';

export const ToastStack = React.memo(function ToastStack() {
  const { notifications, dismissNotification } = useLauncher();

  if (notifications.length === 0) return null;

  return (
    <div className="fixed bottom-4 end-4 z-50 flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
      {notifications.map((n) => {
        const Icon =
          n.type === 'success'
            ? CheckCircle2
            : n.type === 'warning'
            ? AlertTriangle
            : n.type === 'error'
            ? XCircle
            : Info;
        const color =
          n.type === 'success'
            ? 'text-emerald-400 border-emerald-500/30'
            : n.type === 'warning'
            ? 'text-amber-400 border-amber-500/30'
            : n.type === 'error'
            ? 'text-red-400 border-red-500/30'
            : 'text-purple-400 border-purple-500/30';

        return (
          <div
            key={n.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl bg-[#13131F] border shadow-lg ${color}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-white">{n.title}</div>
              <div className="text-[11px] text-slate-300 mt-0.5 break-words">{n.message}</div>
            </div>
            <button
              type="button"
              onClick={() => dismissNotification(n.id)}
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
});
