import { useState } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { api, setStoredToken } from "../api/client";
import type { UserAccount } from "../types/bill";
import { useToast } from "./ToastProvider";

interface LoginViewProps {
  onLogin: (user: UserAccount) => void;
  sessionNotice?: string | null;
}

export function LoginView({ onLogin, sessionNotice }: LoginViewProps) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setStoredToken(res.access_token);
      toast.success("Welcome back!", `Signed in as ${res.user.full_name}`);
      onLogin(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Login failed";
      setError(msg);
      toast.error("Sign In Failed", msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh chrome-bar flex items-center justify-center p-4">
      <div className="surface-card w-full max-w-md rounded-2xl shadow-lg p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src="/logo.png"
            alt="Bill Calculator"
            className="h-14 sm:h-16 w-auto object-contain"
          />
          <p className="text-xs text-muted-theme">
            HTSK Company Bill Store &amp; Expense Automation (LKR)
          </p>
        </div>

        {sessionNotice && !error && (
          <div className="badge-amber px-3.5 py-2.5 rounded-lg text-xs font-semibold">
            {sessionNotice}
          </div>
        )}

        {error && (
          <div className="badge-rose px-3.5 py-2.5 rounded-lg text-xs font-semibold">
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
                autoComplete="email"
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
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl soft-input text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-theme hover:text-primary-theme transition cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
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

        <div
          className="text-center text-xs font-bold tracking-wider pt-2 border-t theme-divider"
          style={{ color: "var(--brand-teal)" }}
        >
          B 1.0.0 - ALPHA
        </div>
      </div>
    </div>
  );
}
