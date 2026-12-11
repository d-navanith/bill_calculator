import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemeMode = "system" | "light" | "dark";

function readStoredTheme(): ThemeMode {
  try {
    const val = localStorage.getItem("color-scheme");
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage access errors
  }
  return "system";
}

function applyTheme(mode: ThemeMode) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = mode === "system" ? "light dark" : mode;
  }
  try {
    if (mode === "system") {
      localStorage.removeItem("color-scheme");
    } else {
      localStorage.setItem("color-scheme", mode);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>(readStoredTheme);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMqChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onMqChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        const next = readStoredTheme();
        setMode(next);
        const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
        if (meta) meta.content = next === "system" ? "light dark" : next;
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const handleSelect = (next: ThemeMode) => {
    setMode(next);
    applyTheme(next);
  };

  const options: { key: ThemeMode; label: string; title: string; icon: typeof Monitor }[] = [
    {
      key: "system",
      label: "System",
      title: `Follow System Theme (Currently ${systemDark ? "Dark" : "Light"})`,
      icon: Monitor,
    },
    { key: "light", label: "Light", title: "Light Theme", icon: Sun },
    { key: "dark", label: "Dark", title: "Dark Theme", icon: Moon },
  ];

  return (
    <div
      role="group"
      aria-label="Theme selection"
      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border theme-border surface-subtle"
    >
      {options.map(({ key, label, title, icon: Icon }) => {
        const active = mode === key;
        return (
          <button
            key={key}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => handleSelect(key)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
              active
                ? "bg-[#0f2544] text-white shadow-xs"
                : "text-secondary-theme hover:opacity-80"
            }`}
          >
            <Icon className="w-3 h-3" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
