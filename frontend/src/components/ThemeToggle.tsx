import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";
const THEME_KEY = "nagari_theme";

function readTheme(): Theme {
  try { return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; }
  catch { return "light"; }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#101612" : "#f7f6f0");
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  const toggle = () => {
    const next: Theme = theme === "light" ? "dark" : "light";
    try { window.localStorage.setItem(THEME_KEY, next); } catch { /* Theme still changes for this page. */ }
    setTheme(next);
  };
  const nextTheme = theme === "light" ? "dark" : "light";
  return <button className="theme-toggle" type="button" onClick={toggle} aria-label={`Switch to ${nextTheme} theme`} title={`Switch to ${nextTheme} theme`}><span className="theme-toggle-icon" aria-hidden="true">{theme === "light" ? <Moon size={16} /> : <Sun size={16} />}</span><span>{theme === "light" ? "Dark" : "Light"}</span></button>;
}
