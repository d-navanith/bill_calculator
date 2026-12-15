import { useState } from "react";
import { Lock, Mail, ShieldCheck } from "lucide-react";
import { api, setStoredToken } from "../api/client";
import type { UserAccount } from "../types/bill";

interface LoginViewProps {
  onLogin: (user: UserAccount) => void;
}

export function LoginView({ onLogin }: LoginViewProps) {
  const [email, setEmail] = useState("superadmin@htsk.lk");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setStoredToken(res.access_token);
      onLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen chrome-bar flex items-center justify-center p-4">
      <div className="surface-card w-full max-w-md rounded-2xl shadow-lg p-8 space-y-6">
        <div className="text-center space-y-1">
          <h1
            className="text-3xl font-extrabold tracking-tight"
            style={{ color: "var(--brand-emerald)" }}
          >
            Bill Calculator
          </h1>
          <p className="text-xs text-muted-theme">
            HTSK Company Bill Store &amp; Expense Automation (LKR)
          </p>
        </div>

        {error && (
          <div className="bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 rounded-lg text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-bold text-secondary-theme mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-muted-theme absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl soft-input text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary-theme mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-muted-theme absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl soft-input text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl btn-lime text-sm uppercase tracking-wide cursor-pointer disabled:opacity-60"
          >
            {loading ? "Signing In..." : "Sign In"}
          </button>
        </form>

        {/* Quick Fill Demo Accounts */}
        <div className="pt-4 border-t theme-divider space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-theme">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Default Accounts (click to fill):
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEmail("superadmin@htsk.lk");
                setPassword("SuperAdmin@123");
              }}
              className="px-3 py-2 rounded-lg surface-panel hover:opacity-85 text-left cursor-pointer"
            >
              <div className="font-bold text-primary-theme">S. Admin</div>
              <div className="text-[10px] text-muted-theme truncate">superadmin@htsk.lk</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail("terance@htsk.lk");
                setPassword("Admin@123");
              }}
              className="px-3 py-2 rounded-lg surface-panel hover:opacity-85 text-left cursor-pointer"
            >
              <div className="font-bold text-primary-theme">Terance (Admin)</div>
              <div className="text-[10px] text-muted-theme truncate">terance@htsk.lk</div>
            </button>
          </div>
        </div>

        <div
          className="text-center text-xs font-bold tracking-wider pt-1"
          style={{ color: "var(--brand-teal)" }}
        >
          B 1.0.0 - ALPHA
        </div>
      </div>
    </div>
  );
}
