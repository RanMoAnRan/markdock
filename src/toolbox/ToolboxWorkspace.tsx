import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Monitor, Moon, Sun, Wrench, X } from 'lucide-react';
import type { SidebarTheme } from '../core/storage';
import { TOOLBOX_TOOLS, getToolboxToolById } from './registry';

export interface ToolboxWorkspaceProps {
  activeToolId: string;
  onSelectTool: (toolId: string) => void;
  onClosePage?: () => void;
  themeMode?: SidebarTheme;
  onSelectTheme?: (theme: SidebarTheme) => void;
}

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'info' | 'error';
}

export function ToolboxWorkspace({
  activeToolId,
  onSelectTool,
  onClosePage,
  themeMode = 'system',
  onSelectTheme,
}: ToolboxWorkspaceProps) {
  const activeTool = useMemo(
    () => getToolboxToolById(activeToolId),
    [activeToolId],
  );

  // Keep-alive mounted tool IDs so switching between tools preserves unsaved work
  const [mountedToolIds, setMountedToolIds] = useState<string[]>([
    activeTool.id,
  ]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMountedToolIds((prev) =>
      prev.includes(activeTool.id) ? prev : [...prev, activeTool.id],
    );
  }, [activeTool.id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleNotify = useCallback(
    (message: string, type: 'success' | 'info' | 'error' = 'info') => {
      const id = Date.now();
      setToast({ id, message, type });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 2800);
    },
    [],
  );

  const ActiveIcon = activeTool.icon;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Navigation Sidebar */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-200/80 dark:border-slate-800 px-4 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs">
            <Wrench className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              MarkDock 工具箱
            </div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
              纯本地开发工具集
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {TOOLBOX_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = tool.id === activeTool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-200/80 dark:ring-blue-800/80'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {tool.name}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2">
                    {tool.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 dark:border-slate-800 px-4 py-2.5 text-[11px] text-slate-400 dark:text-slate-500">
          纯本地运行 · 零数据上传
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 min-w-0 min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-5 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <ActiveIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeTool.name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeTool.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSelectTheme && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5">
                {(
                  [
                    { value: 'light', label: '浅色', icon: Sun },
                    { value: 'dark', label: '深色', icon: Moon },
                    { value: 'system', label: '跟随系统', icon: Monitor },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = themeMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onSelectTheme(opt.value)}
                      title={opt.label}
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
            )}

            {onClosePage && (
              <button
                type="button"
                onClick={onClosePage}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-rose-200 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                title="关闭工具箱页面"
              >
                <X className="h-3.5 w-3.5" />
                <span>关闭</span>
              </button>
            )}
          </div>
        </header>

        <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden">
          {TOOLBOX_TOOLS.filter((tool) => activeTool.id === tool.id || (
            tool.keepAlive !== false && mountedToolIds.includes(tool.id)
          )).map(
            (tool) => {
              const ToolComp = tool.component;
              return (
                <div
                  key={tool.id}
                  className={
                    activeTool.id === tool.id
                      ? 'flex flex-1 min-h-0 flex-col'
                      : 'hidden'
                  }
                >
                  <Suspense fallback={<p className="p-4 text-xs text-slate-500">正在加载…</p>}>
                    <ToolComp
                      isVisible={activeTool.id === tool.id}
                      onNotify={handleNotify}
                    />
                  </Suspense>
                </div>
              );
            },
          )}

          {toast && (
            <div className="pointer-events-none fixed bottom-4 right-4 z-50 max-w-xs">
              <div
                className={`rounded-xl px-3.5 py-2 text-xs font-medium shadow-lg border backdrop-blur-sm ${
                  toast.type === 'error'
                    ? 'bg-rose-600/95 text-white border-rose-500'
                    : toast.type === 'success'
                      ? 'bg-emerald-600/95 text-white border-emerald-500'
                      : 'bg-slate-900/95 dark:bg-slate-800/95 text-white border-slate-700'
                }`}
              >
                {toast.message}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
