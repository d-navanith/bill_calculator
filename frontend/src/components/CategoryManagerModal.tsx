import { useEffect, useRef, useState } from "react";
import { Plus, Tag, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import { CATEGORY_COLORS, type CategoryItem } from "../types/bill";
import { useToast } from "./ToastProvider";

interface CategoryManagerModalProps {
  open: boolean;
  categories: CategoryItem[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}

const COLOR_KEYS = Object.keys(CATEGORY_COLORS);

export function CategoryManagerModal({
  open,
  categories,
  onClose,
  onChanged,
}: CategoryManagerModalProps) {
  const toast = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("emerald");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.createCategory(name.trim(), color);
      toast.success("Category Created", `"${name.trim()}" added.`);
      setName("");
      await onChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add category";
      setError(msg);
      toast.error("Add Category Failed", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await api.deleteCategory(id);
      toast.warning("Category Deleted", "Custom category removed.");
      await onChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not delete category";
      setError(msg);
      toast.error("Delete Failed", msg);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cat-manager-title"
      style={{ maxWidth: "min(560px, 94vw)" }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="surface-card rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="bg-[#1f2937] text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-[#2bb673]">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-sky-400" />
            <h1 id="cat-manager-title" className="text-sm font-bold">
              Manage Bill Categories
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close category manager"
            className="text-white/80 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div className="bg-rose-500/15 border border-rose-500/30 text-rose-600 px-3 py-2 rounded">
              {error}
            </div>
          )}

          {/* Add Custom Category Form */}
          <form onSubmit={handleAdd} className="space-y-3 p-3.5 rounded-lg border theme-border surface-subtle">
            <div className="font-semibold text-primary-theme">Add New Company Bill Category</div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Generator Fuel, CCTV Maintenance, Courier..."
                className="flex-1 px-2.5 py-1.5 rounded theme-input outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 btn-lime rounded-lg text-xs disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-theme mr-1">Badge Color:</span>
              {COLOR_KEYS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c}
                  onClick={() => setColor(c)}
                  className={`w-5 h-5 rounded-full ${CATEGORY_COLORS[c].dot} cursor-pointer transition ${
                    color === c ? "ring-2 ring-offset-2 ring-sky-500 scale-110" : "opacity-70 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
          </form>

          {/* Existing Categories List */}
          <div className="space-y-1.5">
            <div className="font-semibold text-secondary-theme">
              Active Categories ({categories.length})
            </div>
            <div className="divide-y theme-divider border theme-border rounded-lg overflow-hidden">
              {categories.map((cat) => {
                const dot = CATEGORY_COLORS[cat.color]?.dot ?? "bg-slate-500";
                return (
                  <div
                    key={cat.id}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                      <span className="font-medium text-primary-theme">{cat.name}</span>
                      {cat.is_default && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded surface-subtle border theme-border text-muted-theme">
                          Built-in
                        </span>
                      )}
                    </div>
                    {!cat.is_default && (
                      <button
                        type="button"
                        onClick={() => handleDelete(cat.id)}
                        title="Delete custom category"
                        className="text-muted-theme hover:text-rose-500 p-1 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
