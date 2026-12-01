import { useEffect, useState } from 'react';
import {
  loadSidebarTheme,
  loadToolboxActiveTool,
  saveSidebarTheme,
  saveToolboxActiveTool,
  type SidebarTheme,
} from '../core/storage';
import { DEFAULT_TOOL_ID, isValidToolboxToolId } from './registry';
import { ToolboxWorkspace } from './ToolboxWorkspace';

function readHashToolId(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return isValidToolboxToolId(raw) ? raw : null;
}

export default function ToolboxPage() {
  const [activeToolId, setActiveToolId] = useState<string>(
    () => readHashToolId() ?? DEFAULT_TOOL_ID,
  );
  const [themeMode, setThemeMode] = useState<SidebarTheme>('system');
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    void loadSidebarTheme().then(setThemeMode);

    const hashTool = readHashToolId();
    if (hashTool) {
      setActiveToolId(hashTool);
      void saveToolboxActiveTool(hashTool);
    } else {
      void loadToolboxActiveTool().then((stored) => {
        const resolved = isValidToolboxToolId(stored)
          ? stored
          : DEFAULT_TOOL_ID;
        setActiveToolId(resolved);
        window.history.replaceState(null, '', `#${resolved}`);
      });
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const hashTool = readHashToolId();
      if (hashTool) {
        setActiveToolId(hashTool);
        void saveToolboxActiveTool(hashTool);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName === 'local' && changes.bcp_sidebar_theme) {
        const nextTheme = changes.bcp_sidebar_theme.newValue;
        if (
          nextTheme === 'light' ||
          nextTheme === 'dark' ||
          nextTheme === 'system'
        ) {
          setThemeMode(nextTheme);
        }
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  const handleSelectTool = (toolId: string) => {
    if (!isValidToolboxToolId(toolId)) return;
    setActiveToolId(toolId);
    window.history.replaceState(null, '', `#${toolId}`);
    void saveToolboxActiveTool(toolId);
  };

  const handleSelectTheme = (next: SidebarTheme) => {
    setThemeMode(next);
    void saveSidebarTheme(next);
  };

  const handleClosePage = () => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.getCurrent) {
      chrome.tabs.getCurrent((tab) => {
        if (tab?.id !== undefined) {
          void chrome.tabs.remove(tab.id);
        } else {
          window.close();
        }
      });
    } else {
      window.close();
    }
  };

  return (
    <ToolboxWorkspace
      activeToolId={activeToolId}
      onSelectTool={handleSelectTool}
      themeMode={themeMode}
      onSelectTheme={handleSelectTheme}
      onClosePage={handleClosePage}
    />
  );
}
