'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useMe } from '@/lib/me';
import { setThemeCookie, themeScript, type ThemePref } from '@/lib/theme';
import { createContext, useContext } from 'react';

const ThemeCtx = createContext<{ pref: ThemePref; setPref: (p: ThemePref) => void }>({ pref: 'system', setPref: () => undefined });
export const useTheme = () => useContext(ThemeCtx);

/** Local user settings + theme for everything under /app. The editor forces dark while it is open. */
export function AppRoot({ themePref, children }: { themePref: ThemePref; children: ReactNode }) {
  const { load } = useMe();
  const [pref, setPrefState] = useState(themePref);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', pref === 'dark' || (pref === 'system' && mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);

  const setPref = (p: ThemePref) => {
    setThemeCookie(p);
    setPrefState(p);
  };

  return (
    <ThemeCtx.Provider value={{ pref, setPref }}>
      <div id="app-root" className="min-h-screen bg-bg text-fg">
        <script dangerouslySetInnerHTML={{ __html: themeScript(themePref) }} />
        {children}
      </div>
    </ThemeCtx.Provider>
  );
}
