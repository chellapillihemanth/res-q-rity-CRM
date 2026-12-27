// Light / dark switch. The choice is remembered in this browser; public/theme.js applies it on load.
import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));

  function choose(next) {
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem('crm-theme', next);
    } catch {
      /* storage blocked: the choice lasts until the page is reloaded */
    }
  }

  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
          <Icon size={14} strokeWidth={1.5} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
