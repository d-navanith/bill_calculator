import { useRef, useState } from "react";
import { Camera, CheckCircle2, Database, Eye, EyeOff, HardDrive, Loader2, ShieldCheck, Sparkles, Tag, Trash2, User } from "lucide-react";
import { api } from "../api/client";
import type { CategoryItem, HealthStatus, UserAccount } from "../types/bill";
import { AutomationView } from "./AutomationView";
import { ThemeToggle } from "./ThemeToggle";
import { useToast } from "./ToastProvider";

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
  const toast = useToast();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const isSuperAdmin = user.role === "super_admin";

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const updated = await api.uploadAvatar(file);
      onProfileUpdated(updated);
      toast.success("Profile Photo Updated", "Your new profile photo is now live.");
    } catch (err) {
      toast.error("Upload Failed", err instanceof Error ? err.message : "Could not upload photo");
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleAvatarRemove = async () => {
    setUploadingAvatar(true);
    try {
      const updated = await api.removeAvatar();
      onProfileUpdated(updated);
      toast.warning("Profile Photo Removed", "Reverted back to your initials avatar.");
    } catch (err) {
      toast.error("Remove Failed", err instanceof Error ? err.message : "Could not remove photo");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const initials = user.full_name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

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
      toast.success("Profile Saved", "Your account settings have been updated.");
      setTimeout(() => setSuccess(null), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update profile";
      setError(msg);
      toast.error("Profile Update Failed", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Settings (Available to BOTH Admin & Super Admin) */}
      <div className="surface-card rounded-2xl p-5 w-full space-y-4">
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

        {/* Profile Photo Uploader */}
        <div className="surface-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  className="w-16 h-16 rounded-full object-cover border-2 border-[#2bb673]"
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-extrabold text-white"
                  style={{ backgroundColor: isSuperAdmin ? "#1f2937" : "var(--brand-emerald)" }}
                >
                  {initials}
                </div>
              )}
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Upload profile photo"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full btn-lime flex items-center justify-center shadow cursor-pointer"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div>
              <div className="text-sm font-bold text-primary-theme">Profile Photo</div>
              <div className="text-xs text-muted-theme">
                JPG, PNG, or WebP (max 5 MB). Displayed in the top header bar.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => handleAvatarUpload(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-sky text-xs cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              {user.avatar_url ? "Change Photo" : "Upload Photo"}
            </button>
            {user.avatar_url && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleAvatarRemove}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl btn-coral text-xs cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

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
              <div className="relative">
                <input
                  type={showCurrentPwd ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full px-3 pr-9 py-2.5 rounded-lg soft-input"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((v) => !v)}
                  aria-label={showCurrentPwd ? "Hide current password" : "Show current password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-theme hover:text-primary-theme cursor-pointer"
                >
                  {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block font-bold text-secondary-theme mb-1">New Password</label>
              <div className="relative">
                <input
                  type={showNewPwd ? "text" : "password"}
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="w-full px-3 pr-9 py-2.5 rounded-lg soft-input"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((v) => !v)}
                  aria-label={showNewPwd ? "Hide new password" : "Show new password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-theme hover:text-primary-theme cursor-pointer"
                >
                  {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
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
