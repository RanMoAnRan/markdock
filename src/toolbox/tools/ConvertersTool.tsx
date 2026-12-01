import { useState } from 'react';
import { ArrowRight, Copy, Eraser } from 'lucide-react';
import { convertText, MAX_CONVERSION_BYTES, type ConversionOperation } from '../../core/toolbox/converters';
import type { ToolComponentProps } from '../../types/toolbox';

const MODES = [
  { label: '时间戳', hint: '秒和毫秒明确区分；未输入时区的日期按系统本地时间解析。', operations: [
    { id: 'seconds', label: 'Unix 秒 → 日期', placeholder: '例如 1767225600' },
    { id: 'milliseconds', label: 'Unix 毫秒 → 日期', placeholder: '例如 1767225600123' },
    { id: 'date', label: '日期 → Unix 时间戳', placeholder: '例如 2026-12-01T09:30:00+08:00' },
  ] },
  { label: 'URL 编解码', hint: '按 URL 组件处理；解码保留原样的 +，不把它视为空格。', operations: [
    { id: 'urlEncode', label: '编码', placeholder: '例如 搜索词 & 标签' },
    { id: 'urlDecode', label: '解码', placeholder: '例如 a%20%26%20b' },
  ] },
  { label: 'Base64', hint: '以 UTF-8 处理文本；解码支持标准 Base64 和 Base64URL。', operations: [
    { id: 'base64Encode', label: '编码', placeholder: '输入 UTF-8 文本，例如 你好 MarkDock' },
    { id: 'base64Decode', label: '解码', placeholder: '例如 5L2g5aW9' },
  ] },
] as const;

const editor = 'min-h-36 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 font-mono text-sm leading-6 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

export default function ConvertersTool({ onNotify }: ToolComponentProps) {
  const [modeIndex, setModeIndex] = useState(0);
  const [operation, setOperation] = useState<ConversionOperation>('seconds');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState('');
  const mode = MODES[modeIndex];

  const clearResult = () => { setOutput(null); setError(''); };

  const convert = () => {
    clearResult();
    try { setOutput(convertText(operation, input)); }
    catch (err) { setError(err instanceof Error ? err.message : '转换失败'); }
  };

  return (
    <section className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-900" role="group" aria-label="转换类型">
          {MODES.map((item, index) => (
            <button key={item.label} type="button" aria-pressed={modeIndex === index}
              onClick={() => { setModeIndex(index); setOperation(item.operations[0].id); clearResult(); }}
              className={`rounded-lg px-3 py-1.5 font-medium ${modeIndex === index ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300' : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {item.label}
            </button>
          ))}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); convert(); }} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2 font-semibold">
              转换方向
              <select value={operation} onChange={(event) => { setOperation(event.target.value as ConversionOperation); clearResult(); }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-normal dark:border-slate-700 dark:bg-slate-900">
                {mode.operations.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <span className="text-slate-500 dark:text-slate-400">上限 64 KiB · 不保存输入或结果</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{mode.hint}</p>
          <div className="grid gap-3 lg:grid-cols-2">
            <label className="block min-w-0 space-y-1.5 text-xs font-semibold">
              输入
              <textarea value={input} onChange={(event) => { setInput(event.target.value); clearResult(); }}
                placeholder={mode.operations.find((item) => item.id === operation)?.placeholder}
                maxLength={MAX_CONVERSION_BYTES} spellCheck={false} className={`${editor} block font-normal`} />
            </label>
            <label className="block min-w-0 space-y-1.5 text-xs font-semibold">
              转换结果
              <textarea value={output ?? ''} readOnly placeholder="结果显示在这里" spellCheck={false} className={`${editor} block font-normal`} />
            </label>
          </div>
          {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex flex-wrap gap-2 text-xs">
            <button type="submit" disabled={input.length === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              转换 <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button type="button" disabled={output === null} onClick={async () => {
              try { await navigator.clipboard.writeText(output ?? ''); onNotify('已复制转换结果', 'success'); }
              catch { onNotify('复制失败，可手动选中结果复制', 'error'); }
            }} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 hover:border-blue-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900">
              <Copy className="h-3.5 w-3.5" /> 复制结果
            </button>
            <button type="button" onClick={() => { setInput(''); clearResult(); }} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-slate-500 hover:text-rose-600 dark:text-slate-400">
              <Eraser className="h-3.5 w-3.5" /> 清空
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
