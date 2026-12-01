import { useEffect, useId, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  API_ENVIRONMENTS,
  MAX_ENV_VALUE_LENGTH,
  MAX_ENV_VARIABLES,
} from '../../core/toolbox/apiEnvironment';
import type { ApiEnvironmentId, ApiEnvironments, ApiEnvironmentVariable } from '../../types/toolbox';

const inputClass = 'min-w-0 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950';

interface Props {
  initialEnvironment: ApiEnvironmentId;
  environments: ApiEnvironments;
  onSave: (next: ApiEnvironments) => Promise<void>;
  onClose: () => void;
}

export function ApiEnvironmentDialog({ initialEnvironment, environments, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [activeId, setActiveId] = useState(initialEnvironment);
  const [draft, setDraft] = useState(environments);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const rows = draft[activeId];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const changeRows = (next: ApiEnvironmentVariable[]) => setDraft({ ...draft, [activeId]: next });
  const edit = (index: number, patch: Partial<ApiEnvironmentVariable>) =>
    changeRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法保存环境配置，请重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
      className="m-auto max-h-[85vh] w-[min(40rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <form autoComplete="off" className="space-y-3 p-4 text-xs" onSubmit={(event) => { event.preventDefault(); if (!saving) void save(); }}>
        <div className="flex items-center justify-between gap-2">
          <h2 id={title} className="text-sm font-semibold">管理环境变量</h2>
          <button type="button" disabled={saving} onClick={onClose} aria-label="关闭环境配置" className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-slate-500 dark:text-slate-400">
          在请求里使用 <code className="font-mono text-blue-700 dark:text-blue-300">{'{{baseUrl}}/api'}</code>。敏感值仅保留在当前工具箱页面，刷新或关闭后需重新输入。
        </p>
        <div aria-label="选择要编辑的环境" role="group" className="inline-flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {API_ENVIRONMENTS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={activeId === id} disabled={saving} onClick={() => setActiveId(id)}
              className={`rounded-md px-3 py-1 ${activeId === id ? 'bg-white font-semibold text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="space-y-1.5" key={activeId}>
          {rows.map((row, index) => (
            <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto] items-center gap-2">
              <input aria-label={`变量名称 ${index + 1}`} value={row.name} maxLength={64} spellCheck={false} placeholder="变量名称" disabled={saving}
                onChange={(event) => edit(index, { name: event.target.value })} className={inputClass} />
              <input aria-label={`变量值 ${index + 1}`} value={row.value} maxLength={MAX_ENV_VALUE_LENGTH} spellCheck={false} disabled={saving}
                type={row.secret ? 'password' : 'text'} autoComplete={row.secret ? 'new-password' : 'off'}
                placeholder={row.name === 'baseUrl' ? 'https://api.example.com' : '变量值'}
                onChange={(event) => edit(index, { value: event.target.value })} className={inputClass} />
              <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <input type="checkbox" aria-label={`敏感变量 ${index + 1}`} checked={row.secret} disabled={saving}
                  className="accent-blue-600" onChange={(event) => edit(index, { secret: event.target.checked, ...(row.secret ? { value: '' } : {}) })} />
                敏感
              </label>
              <button type="button" aria-label={`删除变量 ${index + 1}`} disabled={saving} onClick={() => changeRows(rows.filter((_, i) => i !== index))}
                className="rounded p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
        <button type="button" disabled={saving || rows.length >= MAX_ENV_VARIABLES} onClick={() => changeRows([...rows, { name: '', value: '', secret: true }])}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:text-blue-300">
          <Plus className="h-3.5 w-3.5" /> 添加变量 <span className="text-slate-500">{rows.length}/{MAX_ENV_VARIABLES}</span>
        </button>
        {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <button type="button" disabled={saving} onClick={onClose} className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">取消</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">保存环境</button>
        </div>
      </form>
    </dialog>
  );
}
