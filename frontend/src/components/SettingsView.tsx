import { useState } from "react";
import { CheckCircle2, Database, HardDrive, ShieldCheck, Sparkles, Tag, User } from "lucide-react";
import { api } from "../api/client";
import type { CategoryItem, HealthStatus, UserAccount } from "../types/bill";
import { AutomationView } from "./AutomationView";
import { ThemeToggle } from "./ThemeToggle";

interface SettingsViewProps {
  user: UserAccount;
  health: HealthStatus | null;
  categories: CategoryItem[];
  onProfileUpdated: (user: UserAccount) => void;
  onOpenCategories: () => void;
  onBillsUpdated: () => Promise<void>;
}

export function SettingsView({
  user,
  health,
  categories,
  onProfileUpdated,
  onOpenCategories,
  onBillsUpdated,
}: SettingsViewProps) {
  const isSuperAdmin = user.role === "super_admin";

  const [fullName, setFullName] = useState(user.full_name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const updated = await api.updateProfile({
        full_name: fullName,
        email,
        current_password: currentPassword || undefined,
        new_password: newPassword || undefined,
      });
      onProfileUpdated(updated);
      setCurrentPassword("");
      setNewPassword("");
      setSuccess("Profile updated successfully!");
      setTimeout(() => setSuccess(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Settings (Available to BOTH Admin & Super Admin) */}
      <div className="surface-card rounded-2xl p-6 max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
            <User className="w-4 h-4 text-emerald-500" />
            Profile &amp; Security Settings
          </div>
          <ThemeToggle />
        </div>

        {error && (
          <div className="bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg text-xs font-semibold">
            {error}
          </div>
        )}
        {success && (
          <div className="flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3 py-2 rounded-lg text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            {success}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-secondary-theme mb-1">Profile Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg soft-input"
              />
            </div>
            <div>
              <label className="block font-bold text-secondary-theme mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg soft-input"
              />
            </div>
          </div>

          <div className="pt-2 border-t theme-divider grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-secondary-theme mb-1">
                Current Password (only to change password)
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3 py-2.5 rounded-lg soft-input"
              />
            </div>
            <div>
              <label className="block font-bold text-secondary-theme mb-1">New Password</label>
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="w-full px-3 py-2.5 rounded-lg soft-input"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl btn-lime uppercase tracking-wide cursor-pointer disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </div>

      {/* Super Admin Only: System Maintenance, Categories & Playwright Automation */}
      {isSuperAdmin && (
        <div className="space-y-5">
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Super Admin — System Maintenance &amp; Integrations
              </div>
              <button
                type="button"
                onClick={onOpenCategories}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-lime text-xs cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" />
                Manage Categories ({categories.length})
              </button>
            </div>

            {health && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="surface-panel rounded-xl p-3.5 flex items-center gap-3">
                  <Database className="w-5 h-5 text-sky-500" />
                  <div>
                    <div className="font-bold text-primary-theme">Database</div>
                    <div className="text-muted-theme">
                      {health.database === "postgresql" ? "PostgreSQL 18 Connected" : "SQLite Dev"}
                    </div>
                  </div>
                </div>
                <div className="surface-panel rounded-xl p-3.5 flex items-center gap-3">
                  <HardDrive className="w-5 h-5 text-emerald-500" />
                  <div>
                    <div className="font-bold text-primary-theme">Bill File Vault</div>
                    <div className="text-muted-theme">
                      {health.storage === "google_drive" ? "Google Drive Connected" : "Local Vault + Drive Sync"}
                    </div>
                  </div>
                </div>
                <div className="surface-panel rounded-xl p-3.5 flex items-center gap-3">
                  <Sparkles className="w-5 h-5 text-amber-500" />
                  <div>
                    <div className="font-bold text-primary-theme">Gemini AI Engine</div>
                    <div className="text-muted-theme">
                      {health.gemini_ai_configured ? `${health.gemini_model} Ready` : "API Key Needed"}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <AutomationView onBillsUpdated={onBillsUpdated} />
        </div>
      )}
    </div>
  );
}
