import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";

export function ThemeToggleButton() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      data-testid="button-theme-toggle"
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
    >
      {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
      <span>{theme === "dark" ? "Light theme" : "Dark theme"}</span>
    </button>
  );
}

export function ThemeFooter({ section }: { section: string }) {
  return (
    <footer className="flex flex-col items-center justify-between gap-3 border-t border-border/80 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:px-9 lg:px-[7vw]">
      <span>
        Tech Sponsor Network <span className="px-2">·</span> {section}
      </span>
      <ThemeToggleButton />
    </footer>
  );
}
