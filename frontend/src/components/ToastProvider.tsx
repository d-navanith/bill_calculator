import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastType = "success" | "warning" | "error" | "info";

interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  notify: (type: ToastType, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastType, title: string, message?: string) => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-4), { id, type, title, message }]);
      const duration = type === "error" || type === "warning" ? 6000 : 4200;
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    },
    []
  );

  const value: ToastContextValue = {
    notify,
    success: (title, msg) => notify("success", title, msg),
    warning: (title, msg) => notify("warning", title, msg),
    error: (title, msg) => notify("error", title, msg),
    info: (title, msg) => notify("info", title, msg),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Global Toast Notification Stack */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[60] flex flex-col gap-2.5 pointer-events-none"
      >
        {toasts.map((t) => {
          const badgeClass =
            t.type === "success"
              ? "badge-emerald"
              : t.type === "warning"
              ? "badge-amber"
              : t.type === "error"
              ? "badge-rose"
              : "badge-sky";

          const Icon =
            t.type === "success"
              ? CheckCircle2
              : t.type === "warning"
              ? AlertTriangle
              : t.type === "error"
              ? AlertCircle
              : Info;

          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto rounded-xl px-4 py-3 shadow-lg flex items-start gap-3 text-xs backdrop-blur-md transition-all ${badgeClass}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="font-extrabold leading-snug">{t.title}</div>
                {t.message && (
                  <div className="mt-0.5 opacity-90 leading-snug break-words">{t.message}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
