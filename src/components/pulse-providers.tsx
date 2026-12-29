"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import type { PulseUser } from "@/lib/types";

type Theme = "dark" | "light";
type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

interface PulseContextValue {
  theme: Theme;
  toggleTheme: () => void;
  user: PulseUser | null;
  loadingUser: boolean;
  setUser: (user: PulseUser | null) => void;
  refreshUser: () => Promise<void>;
  toast: (message: string, type?: ToastType) => void;
}

const THEME_KEY = "pulse_theme";

const PulseContext = createContext<PulseContextValue>({
  theme: "dark",
  toggleTheme: () => {},
  user: null,
  loadingUser: true,
  setUser: () => {},
  refreshUser: async () => {},
  toast: () => {},
});

export function usePulse() {
  return useContext(PulseContext);
}

export function PulseProviders({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [user, setUser] = useState<PulseUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, type: ToastType = "success") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user?: PulseUser | null };
        setUser(data.user ?? null);
      }
    } catch {
      // noop
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      const next: Theme = saved === "light" ? "light" : "dark";
      setTheme(next);
      document.documentElement.setAttribute("data-theme", next);
    } catch {
      // noop
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    void refreshUser();
  }, [refreshUser]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // noop
      }
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      toggleTheme,
      user,
      loadingUser,
      setUser,
      refreshUser,
      toast,
    }),
    [theme, toggleTheme, user, loadingUser, refreshUser, toast]
  );

  return (
    <PulseContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)] shadow-xl"
          >
            {t.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
            ) : t.type === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--status-danger-text)]" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            )}
            <span>{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              aria-label="Fechar"
              className="ml-auto text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </PulseContext.Provider>
  );
}
