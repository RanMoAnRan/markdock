import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownAZ,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Columns2,
  Copy,
  FileJson,
  Minimize2,
  Quote,
  Sparkles,
  Trash2,
  TreePine,
} from 'lucide-react';
import type { ToolComponentProps } from '../../types/toolbox';
import {
  SAMPLE_JSON,
  buildJsonPath,
  escapeJsonString,
  formatByteSize,
  formatJson,
  minifyJson,
  sortJsonKeys,
  unescapeJsonString,
  validateJson,
} from '../../core/toolbox/jsonTool';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface JsonTreeNodeProps {
  label?: string | number;
  value: unknown;
  path: Array<string | number>;
  depth: number;
  expandAllSignal: { mode: 'default' | 'expand' | 'collapse'; version: number };
  onCopyValue: (val: unknown) => void;
  onCopyPath: (pathStr: string) => void;
}

function JsonTreeNode({
  label,
  value,
  path,
  depth,
  expandAllSignal,
  onCopyValue,
  onCopyPath,
}: JsonTreeNodeProps) {
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === 'object' && !isArray;
  const isContainer = isArray || isObject;

  const [expanded, setExpanded] = useState<boolean>(depth < 2);

  useEffect(() => {
    if (expandAllSignal.mode === 'expand') {
      setExpanded(true);
    } else if (expandAllSignal.mode === 'collapse') {
      setExpanded(depth === 0);
    }
  }, [expandAllSignal, depth]);

  const pathStr = useMemo(() => buildJsonPath(path), [path]);

  const entries = useMemo(() => {
    if (isArray) {
      return (value as unknown[]).map((v, idx) => [idx, v] as const);
    }
    if (isObject) {
      return Object.entries(value as Record<string, unknown>);
    }
    return [];
  }, [isArray, isObject, value]);

  const renderPrimitive = (val: unknown) => {
    if (val === null) {
      return <span className="text-slate-400 italic">null</span>;
    }
    if (typeof val === 'string') {
      return (
        <span className="text-emerald-700 dark:text-emerald-400 break-all">
          &quot;{val}&quot;
        </span>
      );
    }
    if (typeof val === 'number') {
      return (
        <span className="text-blue-600 dark:text-blue-400 tabular-nums">
          {String(val)}
        </span>
      );
    }
    if (typeof val === 'boolean') {
      return (
        <span className="text-violet-600 dark:text-violet-400 font-medium">
          {String(val)}
        </span>
      );
    }
    return <span>{String(val)}</span>;
  };

  return (
    <div className="font-mono text-xs leading-5 select-text">
      <div
        className="group flex items-start gap-1 rounded px-1 py-0.5 hover:bg-slate-100/90 dark:hover:bg-slate-800/70"
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
      >
        {isContainer ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-0.5 shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            aria-label={expanded ? '折叠节点' : '展开节点'}
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <div className="flex-1 min-w-0">
          {label !== undefined && (
            <>
              <span className="text-rose-700 dark:text-rose-300 font-medium">
                {typeof label === 'number' ? `[${label}]` : `"${label}"`}
              </span>
              <span className="text-slate-400 mr-1">:</span>
            </>
          )}
          {isContainer ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              {isArray
                ? expanded
                  ? `[ (${entries.length})`
                  : `[ ${entries.length} 项 ]`
                : expanded
                  ? `{ (${entries.length})`
                  : `{ ${entries.length} 键 }`}
            </button>
          ) : (
            renderPrimitive(value)
          )}
        </div>

        <div className="hidden group-hover:flex items-center gap-1 shrink-0 ml-1">
          <button
            type="button"
            onClick={() => onCopyValue(value)}
            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-sans text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
            title="复制此节点值"
          >
            值
          </button>
          <button
            type="button"
            onClick={() => onCopyPath(pathStr)}
            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-sans text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
            title={`复制路径 ${pathStr}`}
          >
            路径
          </button>
        </div>
      </div>

      {isContainer && expanded && (
        <div>
          {entries.map(([k, v]) => (
            <JsonTreeNode
              key={String(k)}
              label={k}
              value={v}
              path={[...path, k]}
              depth={depth + 1}
              expandAllSignal={expandAllSignal}
              onCopyValue={onCopyValue}
              onCopyPath={onCopyPath}
            />
          ))}
          <div
            className="text-slate-400 select-none"
            style={{ paddingLeft: `${depth * 14 + 22}px` }}
          >
            {isArray ? ']' : '}'}
          </div>
        </div>
      )}
    </div>
  );
}

export function JsonFormatterTool({ onNotify }: ToolComponentProps) {
  const [input, setInput] = useState<string>('');
  const [indent, setIndent] = useState<2 | 4>(2);
  const [viewMode, setViewMode] = useState<'source' | 'tree' | 'split'>('split');
  const [expandAllSignal, setExpandAllSignal] = useState<{
    mode: 'default' | 'expand' | 'collapse';
    version: number;
  }>({ mode: 'default', version: 0 });

  const validation = useMemo(() => validateJson(input), [input]);

  const handleFormat = (nextIndent = indent) => {
    const res = formatJson(input, nextIndent);
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    setInput(res.output);
    onNotify(`已按 ${nextIndent} 空格美化`, 'success');
  };

  const handleMinify = () => {
    const res = minifyJson(input);
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    setInput(res.output);
    onNotify('已压缩为单行 JSON', 'success');
  };

  const handleSortKeys = () => {
    const res = sortJsonKeys(input, indent);
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    setInput(res.output);
    onNotify('已按 Key 递归排序', 'success');
  };

  const handleEscape = () => {
    if (!input.trim()) {
      onNotify('请先输入内容', 'info');
      return;
    }
    setInput(escapeJsonString(input));
    onNotify('已转义为字符串内容', 'success');
  };

  const handleUnescape = () => {
    const res = unescapeJsonString(input);
    if (!res.ok) {
      onNotify(res.error, 'error');
      return;
    }
    if (res.isJson) {
      const formatted = formatJson(res.output, indent);
      setInput(formatted.ok ? formatted.output : res.output);
      onNotify('已去转义并自动格式化 JSON', 'success');
    } else {
      setInput(res.output);
      onNotify('已去转义', 'success');
    }
  };

  const handleCopyAll = async () => {
    if (!input) {
      onNotify('当前内容为空', 'info');
      return;
    }
    const ok = await copyText(input);
    onNotify(ok ? '已复制到剪贴板' : '复制失败', ok ? 'success' : 'error');
  };

  const handleCopyNodeValue = useCallback(
    async (val: unknown) => {
      const text =
        typeof val === 'string'
          ? val
          : typeof val === 'object' && val !== null
            ? JSON.stringify(val, null, indent)
            : String(val);
      const ok = await copyText(text);
      onNotify(ok ? '已复制节点值' : '复制失败', ok ? 'success' : 'error');
    },
    [indent, onNotify],
  );

  const handleCopyNodePath = useCallback(
    async (pathStr: string) => {
      const ok = await copyText(pathStr);
      onNotify(
        ok ? `已复制路径：${pathStr}` : '复制失败',
        ok ? 'success' : 'error',
      );
    },
    [onNotify],
  );

  const showSource = viewMode === 'source' || viewMode === 'split';
  const showTree = viewMode === 'tree' || viewMode === 'split';

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-white dark:bg-slate-950">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => handleFormat()}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer"
            title="格式化美化 JSON"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>美化</span>
          </button>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 text-[11px]">
            {([2, 4] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  setIndent(sp);
                  if (input.trim() && validation.valid) {
                    const res = formatJson(input, sp);
                    if (res.ok) setInput(res.output);
                  }
                }}
                className={`rounded px-1.5 py-0.5 font-medium transition-colors cursor-pointer ${
                  indent === sp
                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title={`${sp} 空格缩进`}
              >
                {sp}空
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleMinify}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="压缩为单行"
          >
            <Minimize2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>压缩</span>
          </button>

          <button
            type="button"
            onClick={handleSortKeys}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="按 Key 字母序递归排序"
          >
            <ArrowDownAZ className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>排序</span>
          </button>

          <button
            type="button"
            onClick={handleEscape}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="转义 JSON 字符串"
          >
            <Quote className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>转义</span>
          </button>

          <button
            type="button"
            onClick={handleUnescape}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="去除转义字符"
          >
            <span>去转义</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {/* View mode switcher */}
          <div className="inline-flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('source')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                viewMode === 'source'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="源码视图"
            >
              <Code2 className="h-3 w-3" />
              <span>源码</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                viewMode === 'tree'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="树形视图"
            >
              <TreePine className="h-3 w-3" />
              <span>树形</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="左右双栏视图"
            >
              <Columns2 className="h-3 w-3" />
              <span>分栏</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setInput(SAMPLE_JSON)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="填入示例 JSON"
          >
            示例
          </button>
          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            title="复制全部"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setInput('')}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            title="清空"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Live Status / Error Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 px-3 py-1.5 text-[11px]">
        {!input.trim() ? (
          <span className="inline-flex items-center gap-1.5 text-slate-400 dark:text-slate-500">
            <FileJson className="h-3.5 w-3.5" />
            <span>粘贴 JSON 后实时校验，支持树形展开与节点路径复制</span>
          </span>
        ) : validation.valid ? (
          <div className="flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <span className="inline-flex items-center gap-1 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>JSON 合法</span>
            </span>
            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-600 dark:text-slate-300 font-mono">
              {validation.topLevelType}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {validation.topLevelType === 'object'
                ? `${validation.itemCount} 键`
                : validation.topLevelType === 'array'
                  ? `${validation.itemCount} 项`
                  : '1 值'}
            </span>
            <span className="text-slate-400 dark:text-slate-500 tabular-nums">
              {formatByteSize(validation.byteSize)}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 min-w-0">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium" title={validation.message}>
              {validation.line !== undefined
                ? `第 ${validation.line} 行，第 ${validation.column ?? 1} 列：`
                : ''}
              {validation.message}
            </span>
          </div>
        )}

        {showTree && validation.valid && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                setExpandAllSignal((s) => ({
                  mode: 'expand',
                  version: s.version + 1,
                }))
              }
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              title="全部展开"
            >
              <ChevronsUpDown className="h-3 w-3" />
              <span>展开</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setExpandAllSignal((s) => ({
                  mode: 'collapse',
                  version: s.version + 1,
                }))
              }
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              title="全部折叠"
            >
              <ChevronsDownUp className="h-3 w-3" />
              <span>折叠</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div
        className={`flex-1 min-h-0 flex ${
          viewMode === 'split'
            ? 'flex-row divide-x divide-slate-200 dark:divide-slate-800'
            : 'flex-col'
        }`}
      >
        {showSource && (
          <div className="flex-1 min-h-0 min-w-0 flex flex-col">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              placeholder='在此粘贴 JSON 字符串，例如 {"name": "MarkDock", "ok": true}'
              className="flex-1 min-h-0 w-full resize-none bg-white dark:bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none select-text"
            />
          </div>
        )}

        {showTree && (
          <div className="flex-1 min-h-0 min-w-0 overflow-auto bg-slate-50/40 dark:bg-slate-900/30 p-2.5">
            {validation.valid ? (
              <JsonTreeNode
                value={validation.value}
                path={[]}
                depth={0}
                expandAllSignal={expandAllSignal}
                onCopyValue={(val) => void handleCopyNodeValue(val)}
                onCopyPath={(p) => void handleCopyNodePath(p)}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-slate-400 dark:text-slate-500 px-4">
                <TreePine className="h-7 w-7 opacity-40" />
                <p>
                  {input.trim()
                    ? '当前 JSON 存在语法错误，修复后即可展示可折叠树形结构'
                    : '输入合法 JSON 后在此展示可折叠树形结构'}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
