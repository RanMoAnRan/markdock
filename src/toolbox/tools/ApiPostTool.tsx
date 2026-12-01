import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  Columns2,
  Cookie,
  Copy,
  Download,
  File as FileIcon,
  FileCode2,
  FileUp,
  History,
  Info,
  Loader2,
  Minimize2,
  Plus,
  RotateCcw,
  Rows2,
  Save,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Upload,
  WrapText,
  X,
} from 'lucide-react';
import type {
  ApiBodyType,
  ApiEnvironmentId,
  ApiEnvironments,
  ApiHistoryEntry,
  ApiRequestDraft,
  FormFieldType,
  HttpMethod,
  KeyValueRow,
  SavedApiRequest,
  ToolComponentProps,
} from '../../types/toolbox';
import {
  COMMON_HEADERS,
  HTTP_METHODS,
  type ApiResponseData,
  createEmptyApiDraft,
  createRowId,
  executeApiRequest,
  findForbiddenHeaders,
  syncParamsToUrl,
  syncUrlToParams,
} from '../../core/toolbox/apiClient';
import {
  API_ENVIRONMENTS,
  ApiEnvironmentError,
  loadApiEnvironments,
  resolveApiEnvironment,
  saveApiEnvironments,
} from '../../core/toolbox/apiEnvironment';
import {
  generateCurlCommand,
  parseCurlCommand,
} from '../../core/toolbox/curlParser';
import {
  formatByteSize,
  formatJson,
  minifyJson,
  validateJson,
} from '../../core/toolbox/jsonTool';
import {
  TOOLBOX_STORAGE_KEYS,
  loadApiHistory,
  loadApiSavedRequests,
  saveApiHistory,
  saveApiSavedRequests,
} from '../../core/storage';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ApiEnvironmentDialog } from './ApiEnvironmentDialog';

const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: 'text-emerald-700 dark:text-emerald-400',
  POST: 'text-amber-700 dark:text-amber-400',
  PUT: 'text-blue-700 dark:text-blue-400',
  PATCH: 'text-violet-700 dark:text-violet-400',
  DELETE: 'text-rose-700 dark:text-rose-400',
  HEAD: 'text-cyan-700 dark:text-cyan-400',
  OPTIONS: 'text-slate-600 dark:text-slate-300',
};

const BODY_TYPE_OPTIONS: Array<{
  id: ApiBodyType;
  label: string;
  hint: string;
}> = [
  { id: 'none', label: 'none', hint: '无请求体' },
  { id: 'formdata', label: 'form-data', hint: '支持文本与文件上传' },
  {
    id: 'urlencoded',
    label: 'x-www-form-urlencoded',
    hint: '标准表单编码',
  },
  { id: 'json', label: 'JSON', hint: 'application/json' },
  { id: 'raw', label: 'raw', hint: 'XML / HTML / Text / JS / CSV' },
  { id: 'binary', label: 'binary', hint: '单文件二进制直传' },
];

const RAW_CONTENT_TYPES = [
  { value: 'text/plain', label: 'Text (text/plain)' },
  { value: 'application/json', label: 'JSON (application/json)' },
  { value: 'application/xml', label: 'XML (application/xml)' },
  { value: 'text/html', label: 'HTML (text/html)' },
  { value: 'application/javascript', label: 'JavaScript (application/javascript)' },
  { value: 'text/csv', label: 'CSV (text/csv)' },
];

const TIMEOUT_OPTIONS = [
  { value: 10_000, label: '10s' },
  { value: 30_000, label: '30s' },
  { value: 60_000, label: '60s' },
  { value: 120_000, label: '120s' },
];

function statusBadgeClass(status: number): string {
  if (status >= 200 && status < 300) {
    return 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300';
  }
  if (status >= 300 && status < 400) {
    return 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300';
  }
  if (status >= 400 && status < 500) {
    return 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300';
  }
  return 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300';
}

function cloneDraft(draft: ApiRequestDraft): ApiRequestDraft {
  return {
    ...draft,
    params: draft.params.map((r) => ({ ...r })),
    headers: draft.headers.map((r) => ({ ...r })),
    bodyForm: draft.bodyForm.map((r) => ({ ...r })),
    auth: { ...draft.auth },
  };
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function handleTabKeyIndent(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (next: string) => void,
) {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const target = e.currentTarget;
  const start = target.selectionStart;
  const end = target.selectionEnd;
  const next = `${value.slice(0, start)}  ${value.slice(end)}`;
  onChange(next);
  requestAnimationFrame(() => {
    target.selectionStart = start + 2;
    target.selectionEnd = start + 2;
  });
}

interface StructuredKvTableProps {
  rows: KeyValueRow[];
  onChange: (next: KeyValueRow[]) => void;
  keyHeader: string;
  valueHeader: string;
  keyPlaceholder: string;
  valuePlaceholder: string;
  datalistId?: string;
  supportFileType?: boolean;
  formFiles?: Record<string, File[]>;
  onSelectFiles?: (rowId: string, files: File[]) => void;
  onRemoveFile?: (rowId: string, fileIndex: number) => void;
  onClearRowFiles?: (rowId: string) => void;
}

function StructuredKvTable({
  rows,
  onChange,
  keyHeader,
  valueHeader,
  keyPlaceholder,
  valuePlaceholder,
  datalistId,
  supportFileType = false,
  formFiles = {},
  onSelectFiles,
  onRemoveFile,
  onClearRowFiles,
}: StructuredKvTableProps) {
  const allEnabled = rows.length > 0 && rows.every((r) => r.enabled);

  const handleToggleAll = (checked: boolean) => {
    onChange(rows.map((r) => ({ ...r, enabled: checked })));
  };

  const handleAdd = (fieldType: FormFieldType = 'text') => {
    onChange([
      ...rows,
      {
        id: createRowId(),
        key: '',
        value: '',
        enabled: true,
        ...(supportFileType ? { fieldType } : {}),
      },
    ]);
  };

  const handleUpdate = (
    id: string,
    patch: Partial<Pick<KeyValueRow, 'key' | 'value' | 'enabled' | 'fieldType'>>,
  ) => {
    onChange(
      rows.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if (patch.fieldType === 'text' && r.fieldType === 'file') {
          onClearRowFiles?.(id);
          next.value = '';
        }
        return next;
      }),
    );
  };

  const handleDelete = (id: string) => {
    onClearRowFiles?.(id);
    onChange(rows.filter((r) => r.id !== id));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
      {/* Table Header */}
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto_minmax(0,1.4fr)_32px] items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <div className="flex justify-center">
          <input
            type="checkbox"
            checked={allEnabled}
            disabled={rows.length === 0}
            onChange={(e) => handleToggleAll(e.target.checked)}
            title="全选 / 取消全选"
            className="h-3.5 w-3.5 rounded accent-blue-600 cursor-pointer disabled:opacity-40"
          />
        </div>
        <div>{keyHeader}</div>
        <div className={supportFileType ? 'w-20' : 'hidden'}>类型</div>
        <div>{valueHeader}</div>
        <div className="text-center">操作</div>
      </div>

      {/* Rows */}
      {rows.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {rows.map((row) => {
            const isFile = supportFileType && row.fieldType === 'file';
            const attached = isFile ? (formFiles[row.id] ?? []) : [];

            return (
              <div
                key={row.id}
                className={`grid grid-cols-[28px_minmax(0,1fr)_auto_minmax(0,1.4fr)_32px] items-center gap-2 px-2.5 py-1.5 transition-colors ${
                  row.enabled
                    ? 'bg-white dark:bg-slate-950'
                    : 'bg-slate-50/60 dark:bg-slate-900/40 opacity-65'
                }`}
              >
                <div className="flex justify-center">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) =>
                      handleUpdate(row.id, { enabled: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded accent-blue-600 cursor-pointer"
                  />
                </div>

                <input
                  type="text"
                  list={datalistId}
                  value={row.key}
                  onChange={(e) =>
                    handleUpdate(row.id, { key: e.target.value })
                  }
                  placeholder={keyPlaceholder}
                  className="w-full min-w-0 rounded-md border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/50 dark:bg-slate-900 px-2 py-1 font-mono text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none select-text"
                />

                <div className={supportFileType ? 'w-20' : 'hidden'}>
                  {supportFileType && (
                    <select
                      value={row.fieldType === 'file' ? 'file' : 'text'}
                      onChange={(e) =>
                        handleUpdate(row.id, {
                          fieldType:
                            e.target.value === 'file' ? 'file' : 'text',
                        })
                      }
                      className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none cursor-pointer"
                    >
                      <option value="text">Text</option>
                      <option value="file">File</option>
                    </select>
                  )}
                </div>

                {isFile ? (
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <label className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/60 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer transition-colors">
                      <FileUp className="h-3 w-3" />
                      <span>{attached.length > 0 ? '追加/重选' : '选择文件'}</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const picked = Array.from(e.target.files ?? []);
                          if (picked.length > 0) {
                            onSelectFiles?.(row.id, picked);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {attached.length > 0 ? (
                      attached.map((file, idx) => (
                        <span
                          key={`${file.name}-${idx}`}
                          className="inline-flex max-w-[200px] items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
                          title={`${file.name} (${formatByteSize(file.size)})`}
                        >
                          <FileIcon className="h-3 w-3 shrink-0 text-blue-500" />
                          <span className="truncate font-mono">{file.name}</span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {formatByteSize(file.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveFile?.(row.id, idx)}
                            className="rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="移除此文件"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))
                    ) : row.value ? (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 truncate">
                        上次文件：{row.value}（请重新选择）
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        未选择文件（支持多选）
                      </span>
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) =>
                      handleUpdate(row.id, { value: e.target.value })
                    }
                    placeholder={valuePlaceholder}
                    className="w-full min-w-0 rounded-md border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/50 dark:bg-slate-900 px-2 py-1 font-mono text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none select-text"
                  />
                )}

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => handleDelete(row.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"
                    title="删除该行"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Always-present left-aligned Add Row bar (sits at row 1 when empty) */}
      <div
        className={`flex flex-wrap items-center gap-2 bg-slate-50/50 dark:bg-slate-900/40 px-2.5 py-1.5 ${
          rows.length > 0
            ? 'border-t border-slate-100 dark:border-slate-800/80'
            : ''
        }`}
      >
        <button
          type="button"
          onClick={() => handleAdd('text')}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          <span>{supportFileType ? '添加文本字段' : '添加一行'}</span>
        </button>

        {supportFileType && (
          <button
            type="button"
            onClick={() => handleAdd('file')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
          >
            <FileUp className="h-3 w-3" />
            <span>添加文件字段</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function ApiPostTool({ isVisible, onNotify }: ToolComponentProps) {
  const [draft, setDraft] = useState<ApiRequestDraft>(() =>
    createEmptyApiDraft(),
  );
  // In-memory runtime file attachments (never persisted to chrome.storage.local)
  const [formFiles, setFormFiles] = useState<Record<string, File[]>>({});
  const [binaryFile, setBinaryFile] = useState<File | null>(null);
  const [binaryDragOver, setBinaryDragOver] = useState(false);

  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [reqTab, setReqTab] = useState<'params' | 'headers' | 'auth' | 'body'>(
    'body',
  );
  const [resTab, setResTab] = useState<'pretty' | 'raw' | 'headers'>('pretty');
  const [splitLayout, setSplitLayout] = useState<'vertical' | 'horizontal'>(
    'vertical',
  );
  const [timeoutMs, setTimeoutMs] = useState<number>(30_000);
  const [responseWrap, setResponseWrap] = useState(true);
  const [responseFilter, setResponseFilter] = useState('');
  const [environments, setEnvironments] = useState<ApiEnvironments | null>(null);
  const [environmentId, setEnvironmentId] = useState<ApiEnvironmentId | ''>('');
  const [environmentOpen, setEnvironmentOpen] = useState(false);
  const variables = environmentId ? environments?.[environmentId] : undefined;

  // Request execution state
  const [sending, setSending] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [response, setResponse] = useState<ApiResponseData | null>(null);
  const [binaryPreviewUrl, setBinaryPreviewUrl] = useState<string | null>(null);
  const [execWarnings, setExecWarnings] = useState<string[]>([]);
  const [execError, setExecError] = useState<{
    message: string;
    durationMs: number;
  } | null>(null);

  // Saved & History state
  const [savedList, setSavedList] = useState<SavedApiRequest[]>([]);
  const [historyList, setHistoryList] = useState<ApiHistoryEntry[]>([]);
  const historyListRef = useRef<ApiHistoryEntry[]>(historyList);
  historyListRef.current = historyList;

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<'saved' | 'history'>('saved');
  const [sidebarQuery, setSidebarQuery] = useState('');

  // Modals
  const [curlModalOpen, setCurlModalOpen] = useState(false);
  const [curlInput, setCurlInput] = useState('');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveFolder, setSaveFolder] = useState('');
  const [deleteSavedTarget, setDeleteSavedTarget] =
    useState<SavedApiRequest | null>(null);
  const [clearHistoryConfirm, setClearHistoryConfirm] = useState(false);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const formFilesRef = useRef(formFiles);
  formFilesRef.current = formFiles;
  const binaryFileRef = useRef(binaryFile);
  binaryFileRef.current = binaryFile;

  // Manage object URL for image binary response preview
  useEffect(() => {
    if (
      response?.isBinary &&
      response.binaryBlob &&
      response.contentType.toLowerCase().startsWith('image/')
    ) {
      const url = URL.createObjectURL(response.binaryBlob);
      setBinaryPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setBinaryPreviewUrl(null);
    return undefined;
  }, [response]);

  // Hydrate & cross-tab sync
  useEffect(() => {
    void loadApiSavedRequests().then(setSavedList);
    void loadApiHistory().then(setHistoryList);

    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (changes[TOOLBOX_STORAGE_KEYS.apiSaved]) {
        const next = changes[TOOLBOX_STORAGE_KEYS.apiSaved].newValue;
        setSavedList(Array.isArray(next) ? (next as SavedApiRequest[]) : []);
      }
      if (changes[TOOLBOX_STORAGE_KEYS.apiHistory]) {
        const next = changes[TOOLBOX_STORAGE_KEYS.apiHistory].newValue;
        setHistoryList(Array.isArray(next) ? (next as ApiHistoryEntry[]) : []);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  useEffect(() => {
    void loadApiEnvironments().then(setEnvironments, () => onNotify('无法读取环境配置', 'error'));
  }, [onNotify]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleUrlChange = (nextUrl: string) => {
    setDraft((prev) => ({
      ...prev,
      url: nextUrl,
      params: syncUrlToParams(nextUrl, prev.params),
    }));
  };

  const handleParamsChange = (nextParams: KeyValueRow[]) => {
    setDraft((prev) => ({
      ...prev,
      params: nextParams,
      url: syncParamsToUrl(prev.url, nextParams),
    }));
  };

  const handleSelectFormFiles = (rowId: string, picked: File[]) => {
    const merged = [...(formFilesRef.current[rowId] ?? []), ...picked];
    const names = merged.map((f) => f.name).join(', ');
    setFormFiles((prev) => ({ ...prev, [rowId]: merged }));
    setDraft((d) => ({
      ...d,
      bodyForm: d.bodyForm.map((row) =>
        row.id === rowId ? { ...row, value: names } : row,
      ),
    }));
  };

  const handleRemoveFormFile = (rowId: string, fileIndex: number) => {
    const current = formFilesRef.current[rowId] ?? [];
    const nextFiles = current.filter((_, idx) => idx !== fileIndex);
    const names = nextFiles.map((f) => f.name).join(', ');
    setFormFiles((prev) => {
      const copy = { ...prev };
      if (nextFiles.length === 0) {
        delete copy[rowId];
      } else {
        copy[rowId] = nextFiles;
      }
      return copy;
    });
    setDraft((d) => ({
      ...d,
      bodyForm: d.bodyForm.map((row) =>
        row.id === rowId ? { ...row, value: names } : row,
      ),
    }));
  };

  const handleClearRowFiles = (rowId: string) => {
    setFormFiles((prev) => {
      if (!(rowId in prev)) return prev;
      const copy = { ...prev };
      delete copy[rowId];
      return copy;
    });
  };

  const handleSelectBinaryFile = (file: File | null) => {
    setBinaryFile(file);
    setDraft((prev) => ({
      ...prev,
      binaryFileName: file?.name ?? '',
      binaryContentType: file
        ? file.type || prev.binaryContentType || 'application/octet-stream'
        : prev.binaryContentType,
    }));
  };

  const forbiddenHeaders = useMemo(
    () => findForbiddenHeaders(draft.headers),
    [draft.headers],
  );

  const manualHasAuthorization = useMemo(
    () =>
      draft.headers.some(
        (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization',
      ),
    [draft.headers],
  );

  const jsonBodyValidation = useMemo(() => {
    if (draft.bodyType !== 'json' || !draft.bodyText.trim()) return null;
    return validateJson(draft.bodyText);
  }, [draft.bodyType, draft.bodyText]);

  const appendHistoryEntry = useCallback((entry: ApiHistoryEntry) => {
    const next = [entry, ...historyListRef.current].slice(0, 50);
    setHistoryList(next);
    void saveApiHistory(next);
  }, []);

  const handleSend = useCallback(async () => {
    if (sending) {
      abortControllerRef.current?.abort();
      return;
    }

    const snapshot = cloneDraft(draftRef.current);
    let request: ApiRequestDraft;
    try {
      // Resolve only for this execution; persist the unexpanded template instead.
      request = resolveApiEnvironment(snapshot, variables ?? [], 'send').request;
    } catch (error) {
      setResponse(null);
      setExecWarnings([]);
      setExecError({ message: error instanceof ApiEnvironmentError ? error.message : '无法替换环境变量', durationMs: 0 });
      return;
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setSending(true);
    setExecError(null);
    setExecWarnings([]);
    setResponseFilter('');

    const result = await executeApiRequest(request, {
      signal: controller.signal,
      timeoutMs,
      runtimeFiles: {
        formFiles: formFilesRef.current,
        binaryFile: binaryFileRef.current,
      },
    });

    // Guard against reset/abort while in flight
    if (abortControllerRef.current !== controller) {
      return;
    }

    setSending(false);
    abortControllerRef.current = null;

    if (result.ok) {
      setResponse(result.response);
      setExecWarnings(result.warnings);
      setResTab(result.response.prettyJson ? 'pretty' : 'raw');

      appendHistoryEntry({
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        request: snapshot,
        environmentId: environmentId || undefined,
        status: result.response.status,
        durationMs: result.response.durationMs,
      });
    } else {
      setResponse(null);
      setExecError({
        message: result.error,
        durationMs: result.durationMs,
      });
      if (!result.aborted && snapshot.url.trim()) {
        appendHistoryEntry({
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          request: snapshot,
          environmentId: environmentId || undefined,
          durationMs: result.durationMs,
        });
      }
    }
  }, [sending, timeoutMs, appendHistoryEntry, environmentId, variables]);

  // Global Ctrl/Cmd + Enter shortcut to send
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (e.defaultPrevented || curlModalOpen || saveModalOpen || environmentOpen) return;
        e.preventDefault();
        void handleSend();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSend, isVisible, curlModalOpen, saveModalOpen, environmentOpen]);

  const handleImportCurl = () => {
    const res = parseCurlCommand(curlInput);
    if (!res.ok) {
      onNotify(res.error, 'error');
      return;
    }
    setDraft(res.draft);
    setFormFiles({});
    setBinaryFile(null);
    setActiveSavedId(null);
    setCurlModalOpen(false);
    setCurlInput('');
    if (res.draft.bodyType !== 'none') {
      setReqTab('body');
    }
    if (res.notices.length > 0) {
      onNotify(res.notices[0], 'info');
    } else {
      onNotify('已从 cURL 导入请求配置', 'success');
    }
  };

  const handleCopyCurl = async () => {
    try {
      const { request, unresolved } = resolveApiEnvironment(draft, variables ?? [], 'export');
      const ok = await copyToClipboard(generateCurlCommand(request));
      if (!ok) onNotify('复制失败', 'error');
      else if (unresolved.length) onNotify(`已复制 cURL；${unresolved.length} 个敏感或未配置变量保留为占位符`, 'info');
      else onNotify('已复制为 cURL 命令', 'success');
    } catch (error) {
      onNotify(error instanceof ApiEnvironmentError ? error.message : '无法导出 cURL', 'error');
    }
  };

  const handleOpenSaveModal = () => {
    const existing = activeSavedId
      ? savedList.find((s) => s.id === activeSavedId)
      : null;
    if (existing) {
      setSaveName(existing.name);
      setSaveFolder(existing.folder ?? '');
    } else {
      let defaultName = draft.url.trim();
      try {
        const u = new URL(
          /^[a-zA-Z]+:\/\//.test(defaultName)
            ? defaultName
            : `https://${defaultName}`,
        );
        defaultName = `${draft.method} ${u.pathname || '/'}`;
      } catch {
        defaultName = `${draft.method} 未命名接口`;
      }
      setSaveName(defaultName);
      setSaveFolder('');
    }
    setSaveModalOpen(true);
  };

  const handleSaveRequest = async (asNew: boolean) => {
    const name = saveName.trim();
    if (!name) {
      onNotify('请输入接口名称', 'error');
      return;
    }
    const folder = saveFolder.trim() || undefined;
    const now = Date.now();
    let nextList: SavedApiRequest[];

    if (!asNew && activeSavedId && savedList.some((s) => s.id === activeSavedId)) {
      nextList = savedList.map((item) =>
        item.id === activeSavedId
          ? { ...item, name, folder, request: cloneDraft(draft), updatedAt: now }
          : item,
      );
      onNotify(`已更新收藏「${name}」`, 'success');
    } else {
      const created: SavedApiRequest = {
        id: `api-${now}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        folder,
        request: cloneDraft(draft),
        updatedAt: now,
      };
      nextList = [created, ...savedList];
      setActiveSavedId(created.id);
      onNotify(`已收藏接口「${name}」`, 'success');
    }

    setSavedList(nextList);
    await saveApiSavedRequests(nextList);
    setSaveModalOpen(false);
  };

  const handleLoadSaved = (item: SavedApiRequest) => {
    setDraft(cloneDraft(item.request));
    setFormFiles({});
    setBinaryFile(null);
    setActiveSavedId(item.id);
    onNotify(`已加载「${item.name}」`, 'info');
  };

  const handleDuplicateSaved = async (item: SavedApiRequest) => {
    const copy: SavedApiRequest = {
      id: `api-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${item.name} (副本)`,
      folder: item.folder,
      request: cloneDraft(item.request),
      updatedAt: Date.now(),
    };
    const next = [copy, ...savedList];
    setSavedList(next);
    await saveApiSavedRequests(next);
    onNotify(`已复制收藏「${copy.name}」`, 'success');
  };

  const handleLoadHistory = (entry: ApiHistoryEntry) => {
    setDraft(cloneDraft(entry.request));
    setFormFiles({});
    setBinaryFile(null);
    setActiveSavedId(null);
  };

  const handleDeleteSaved = async () => {
    if (!deleteSavedTarget) return;
    const target = deleteSavedTarget;
    setDeleteSavedTarget(null);
    const next = savedList.filter((s) => s.id !== target.id);
    setSavedList(next);
    if (activeSavedId === target.id) setActiveSavedId(null);
    await saveApiSavedRequests(next);
    onNotify(`已删除收藏「${target.name}」`, 'info');
  };

  const handleClearHistory = async () => {
    setClearHistoryConfirm(false);
    setHistoryList([]);
    await saveApiHistory([]);
    onNotify('已清空请求历史', 'info');
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setSending(false);
    setDraft(createEmptyApiDraft());
    setFormFiles({});
    setBinaryFile(null);
    setActiveSavedId(null);
    setResponse(null);
    setExecError(null);
    setExecWarnings([]);
    setResponseFilter('');
  };

  const handleDownloadBinaryResponse = () => {
    if (!response?.binaryBlob) return;
    const url = URL.createObjectURL(response.binaryBlob);
    const ext =
      response.contentType.split('/')[1]?.split(';')[0]?.trim() || 'bin';
    const a = document.createElement('a');
    a.href = url;
    a.download = `response-${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredSaved = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return savedList;
    return savedList.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.folder?.toLowerCase().includes(q) ?? false) ||
        s.request.url.toLowerCase().includes(q),
    );
  }, [savedList, sidebarQuery]);

  const filteredHistory = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return historyList;
    return historyList.filter(
      (h) =>
        h.request.url.toLowerCase().includes(q) ||
        h.request.method.toLowerCase().includes(q),
    );
  }, [historyList, sidebarQuery]);

  const displayedResponseText = useMemo(() => {
    if (!response || response.isBinary) return '';
    const full =
      resTab === 'pretty' && response.prettyJson
        ? response.prettyJson
        : response.bodyText;
    const q = responseFilter.trim().toLowerCase();
    if (!q) return full;
    const matched = full
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q));
    return matched.length > 0
      ? matched.join('\n')
      : `（未找到包含 "${responseFilter}" 的行）`;
  }, [response, resTab, responseFilter]);

  const filteredResponseHeaders = useMemo(() => {
    if (!response) return [];
    const q = responseFilter.trim().toLowerCase();
    if (!q) return response.headers;
    return response.headers.filter(
      (h) =>
        h.key.toLowerCase().includes(q) || h.value.toLowerCase().includes(q),
    );
  }, [response, responseFilter]);

  const enabledParamsCount = draft.params.filter(
    (p) => p.enabled && p.key.trim(),
  ).length;
  const enabledHeadersCount = draft.headers.filter(
    (h) => h.enabled && h.key.trim(),
  ).length;
  const activeBodyBadge = useMemo(() => {
    if (draft.bodyType === 'none') return '';
    if (draft.bodyType === 'formdata') {
      const cnt = draft.bodyForm.filter((r) => r.enabled && r.key.trim()).length;
      return cnt > 0 ? `form ${cnt}` : 'form';
    }
    if (draft.bodyType === 'urlencoded') {
      const cnt = draft.bodyForm.filter((r) => r.enabled && r.key.trim()).length;
      return cnt > 0 ? `url ${cnt}` : 'url';
    }
    return draft.bodyType;
  }, [draft.bodyType, draft.bodyForm]);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-50/90 dark:bg-slate-900/90">
      <div className="flex items-center justify-between gap-1 border-b border-slate-200 dark:border-slate-800 px-2.5 py-2">
        <div className="inline-flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSidebarTab('saved')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer ${
              sidebarTab === 'saved'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bookmark className="h-3 w-3" />
            <span>收藏 ({savedList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('history')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer ${
              sidebarTab === 'history'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3 w-3" />
            <span>历史 ({historyList.length})</span>
          </button>
        </div>
      </div>

      <div className="p-2 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="搜索接口或分组..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 py-1 pl-7 pr-2 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
          />
        </div>
        {sidebarTab === 'history' && historyList.length > 0 && (
          <button
            type="button"
            onClick={() => setClearHistoryConfirm(true)}
            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"
            title="清空历史记录"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {sidebarTab === 'saved' ? (
          filteredSaved.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              暂无收藏接口
            </div>
          ) : (
            filteredSaved.map((item) => (
              <div
                key={item.id}
                onClick={() => handleLoadSaved(item)}
                className={`group flex items-start justify-between gap-1.5 rounded-lg px-2 py-1.5 cursor-pointer transition-colors ${
                  activeSavedId === item.id
                    ? 'bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800'
                    : 'hover:bg-white dark:hover:bg-slate-800/80 border border-transparent'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono text-[10px] font-bold shrink-0 ${METHOD_COLORS[item.request.method]}`}
                    >
                      {item.request.method}
                    </span>
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {item.folder && (
                      <span className="rounded bg-slate-200/80 dark:bg-slate-800 px-1 py-0.2 text-[9px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                        {item.folder}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-mono">
                      {item.request.url}
                    </span>
                  </div>
                </div>
                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDuplicateSaved(item);
                    }}
                    className="rounded p-1 text-slate-400 hover:text-blue-600 cursor-pointer"
                    title="复制一份"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteSavedTarget(item);
                    }}
                    className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="删除收藏"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))
          )
        ) : filteredHistory.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            暂无请求历史
          </div>
        ) : (
          filteredHistory.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => handleLoadHistory(entry)}
              className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-white dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`font-mono text-[10px] font-bold ${METHOD_COLORS[entry.request.method]}`}
                >
                  {entry.request.method}
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {entry.environmentId && `${API_ENVIRONMENTS.find(({ id }) => id === entry.environmentId)?.label ?? ''} · `}
                  {entry.status ? `${entry.status}` : '失败'}
                  {entry.durationMs !== undefined ? ` · ${entry.durationMs}ms` : ''}
                </span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-slate-700 dark:text-slate-200">
                {entry.request.url}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex flex-1 min-h-0 flex-row bg-white dark:bg-slate-950 overflow-hidden">
      <datalist id="markdock-common-headers">
        {COMMON_HEADERS.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>

      {/* Collapsible sidebar */}
      {sidebarOpen && (
        <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800">
          {sidebarContent}
        </aside>
      )}

      {/* Main request & response workspace */}
      <div className="flex flex-1 min-w-0 min-h-0 flex-col">
        {/* Top quick action bar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                sidebarOpen
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title="切换收藏与历史面板"
            >
              <History className="h-3.5 w-3.5" />
              <span>收藏/历史</span>
            </button>

            <button
              type="button"
              onClick={() => setCurlModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="粘贴 cURL 自动填充请求"
            >
              <Terminal className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>导入 cURL</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCurl()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="复制当前请求为 cURL（不展开敏感变量）"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>复制 cURL</span>
            </button>

            <button
              type="button"
              onClick={handleOpenSaveModal}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              title="保存到本地收藏"
            >
              <Save className="h-3.5 w-3.5" />
              <span>保存</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className={`inline-flex items-center rounded-lg border text-[11px] ${environmentId === 'production'
              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
              <select aria-label="请求环境" value={environmentId} disabled={!environments}
                onChange={(event) => setEnvironmentId(event.target.value as ApiEnvironmentId | '')}
                className="min-w-0 bg-transparent px-2 py-1 font-medium">
                <option value="">不使用环境</option>
                {API_ENVIRONMENTS.map(({ id, label }) => <option key={id} value={id}>{label}环境</option>)}
              </select>
              <button type="button" title="管理环境变量" aria-label="管理环境变量" aria-haspopup="dialog"
                disabled={!environments} onClick={() => setEnvironmentOpen(true)}
                className="border-l border-current/15 px-1.5 py-1 hover:text-blue-600 disabled:opacity-50">
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <label
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                draft.includeCredentials
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
              title="开启后 fetch 将使用 credentials: include 携带当前浏览器登录态 Cookie"
            >
              <input
                type="checkbox"
                checked={draft.includeCredentials}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    includeCredentials: e.target.checked,
                  }))
                }
                className="h-3 w-3 accent-amber-600 cursor-pointer"
              />
              <Cookie className="h-3 w-3" />
              <span>携带 Cookie</span>
            </label>

            <label
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
              title="请求超时时间"
            >
              <Clock className="h-3 w-3 text-slate-400" />
              <select
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                className="bg-transparent text-[11px] font-medium focus:outline-none cursor-pointer"
              >
                {TIMEOUT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() =>
                setSplitLayout((v) =>
                  v === 'vertical' ? 'horizontal' : 'vertical',
                )
              }
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-500 dark:text-slate-400 hover:text-blue-600 cursor-pointer"
              title={
                splitLayout === 'vertical'
                  ? '切换为左右分栏'
                  : '切换为上下分栏'
              }
            >
              {splitLayout === 'vertical' ? (
                <Columns2 className="h-3.5 w-3.5" />
              ) : (
                <Rows2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 cursor-pointer"
              title="重置表单并取消进行中的请求"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* URL & Send Row */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2.5 bg-white dark:bg-slate-950">
          <select
            value={draft.method}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                method: e.target.value as HttpMethod,
              }))
            }
            className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs font-bold focus:border-blue-500 focus:outline-none cursor-pointer ${METHOD_COLORS[draft.method]}`}
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={draft.url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !sending) {
                e.preventDefault();
                void handleSend();
              }
            }}
            spellCheck={false}
            placeholder={'https://api.example.com/v1/users 或 {{baseUrl}}/api'}
            className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/20 select-text"
          />

          <button
            type="button"
            onClick={() => void handleSend()}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer ${
              sending
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {sending ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                <span>取消</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>发送</span>
              </>
            )}
          </button>
        </div>

        {/* Request Config + Response Split Area */}
        <div
          className={`flex-1 min-h-0 flex ${
            splitLayout === 'horizontal'
              ? 'flex-row divide-x divide-slate-200 dark:divide-slate-800'
              : 'flex-col divide-y divide-slate-200 dark:divide-slate-800'
          }`}
        >
          {/* Request Config Pane */}
          <div className="flex flex-1 min-h-0 min-w-0 flex-col">
            <div className="flex items-center gap-1 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 px-3 pt-1 text-xs">
              {(
                [
                  {
                    id: 'params',
                    label: 'Params',
                    badge: enabledParamsCount > 0 ? String(enabledParamsCount) : '',
                  },
                  {
                    id: 'headers',
                    label: 'Headers',
                    badge:
                      enabledHeadersCount > 0 ? String(enabledHeadersCount) : '',
                  },
                  {
                    id: 'auth',
                    label: 'Auth',
                    badge: draft.auth.type !== 'none' ? draft.auth.type : '',
                  },
                  {
                    id: 'body',
                    label: 'Body',
                    badge: activeBodyBadge,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReqTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 font-medium transition-colors cursor-pointer ${
                    reqTab === tab.id
                      ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-full bg-blue-100 dark:bg-blue-950 px-1.5 py-0.2 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-3">
              {reqTab === 'params' && (
                <StructuredKvTable
                  rows={draft.params}
                  onChange={handleParamsChange}
                  keyHeader="Query 参数名"
                  valueHeader="参数值（与 URL 双向同步）"
                  keyPlaceholder="例如 page"
                  valuePlaceholder="例如 1"
                />
              )}

              {reqTab === 'headers' && (
                <div className="space-y-2.5">
                  {forbiddenHeaders.length > 0 && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        以下请求头由浏览器网络层自动托管，无需手动勾选（发送时会自动由浏览器接管）：
                        {forbiddenHeaders.join(', ')}。
                      </span>
                    </div>
                  )}
                  <StructuredKvTable
                    rows={draft.headers}
                    onChange={(headers) =>
                      setDraft((prev) => ({ ...prev, headers }))
                    }
                    keyHeader="Header 名称"
                    valueHeader="Header 值"
                    keyPlaceholder="如 Accept / X-API-Key"
                    valuePlaceholder="如 application/json"
                    datalistId="markdock-common-headers"
                  />
                </div>
              )}

              {reqTab === 'auth' && (
                <div className="space-y-3 max-w-xl">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      鉴权方式
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5 text-xs">
                      {(
                        [
                          { id: 'none', label: '无鉴权' },
                          { id: 'bearer', label: 'Bearer Token' },
                          { id: 'basic', label: 'Basic Auth' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              auth:
                                opt.id === 'bearer'
                                  ? {
                                      type: 'bearer',
                                      token:
                                        prev.auth.type === 'bearer'
                                          ? prev.auth.token
                                          : '',
                                    }
                                  : opt.id === 'basic'
                                    ? {
                                        type: 'basic',
                                        username:
                                          prev.auth.type === 'basic'
                                            ? prev.auth.username
                                            : '',
                                        password:
                                          prev.auth.type === 'basic'
                                            ? prev.auth.password
                                            : '',
                                      }
                                    : { type: 'none' },
                            }))
                          }
                          className={`rounded-md px-3 py-1 font-medium cursor-pointer transition-colors ${
                            draft.auth.type === opt.id
                              ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {manualHasAuthorization && draft.auth.type !== 'none' && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        Headers 中已手动启用 Authorization，发送时将以手动 Header 优先。
                      </span>
                    </div>
                  )}

                  {draft.auth.type === 'none' && (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center text-xs text-slate-400">
                      当前未配置自动鉴权头，也可在 Headers 中手动添加或开启顶部「携带 Cookie」。
                    </div>
                  )}

                  {draft.auth.type === 'bearer' && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        Token（发送时自动注入 <code className="font-mono">Authorization: Bearer &lt;token&gt;</code>）
                      </label>
                      <input
                        type="text"
                        value={draft.auth.token}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            auth: { type: 'bearer', token: e.target.value },
                          }))
                        }
                        placeholder="粘贴 JWT 或 API Token..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                      />
                    </div>
                  )}

                  {draft.auth.type === 'basic' && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          用户名
                        </span>
                        <input
                          type="text"
                          value={draft.auth.username}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              auth: {
                                type: 'basic',
                                username: e.target.value,
                                password:
                                  prev.auth.type === 'basic'
                                    ? prev.auth.password
                                    : '',
                              },
                            }))
                          }
                          placeholder="Username"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          密码
                        </span>
                        <input
                          type="password"
                          value={draft.auth.password}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              auth: {
                                type: 'basic',
                                username:
                                  prev.auth.type === 'basic'
                                    ? prev.auth.username
                                    : '',
                                password: e.target.value,
                              },
                            }))
                          }
                          placeholder="Password"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {reqTab === 'body' && (
                <div className="flex h-full flex-col gap-3">
                  {(draft.method === 'GET' || draft.method === 'HEAD') && (
                    <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                      <span>
                        当前请求方法为 <strong>{draft.method}</strong>，发送时浏览器会自动忽略请求体；如需传 Body 请切换为 POST / PUT / PATCH。
                      </span>
                    </div>
                  )}

                  {/* Body Type Selector Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-2.5 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {BODY_TYPE_OPTIONS.map((opt) => {
                        const active = draft.bodyType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                bodyType: opt.id,
                              }))
                            }
                            title={opt.hint}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition-all ${
                              active
                                ? 'bg-blue-600 text-white shadow-2xs'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                active
                                  ? 'bg-white'
                                  : 'bg-slate-300 dark:bg-slate-600'
                              }`}
                            />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Context-specific right actions */}
                    <div className="flex items-center gap-1.5">
                      {draft.bodyType === 'json' && (
                        <>
                          {jsonBodyValidation &&
                            (jsonBodyValidation.valid ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>
                                  {formatByteSize(jsonBodyValidation.byteSize)}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                                <AlertCircle className="h-3.5 w-3.5" />
                                <span>
                                  {jsonBodyValidation.line
                                    ? `第 ${jsonBodyValidation.line} 行语法错误`
                                    : '语法错误'}
                                </span>
                              </span>
                            ))}
                          <button
                            type="button"
                            onClick={() => {
                              const res = formatJson(draft.bodyText, 2);
                              if (!res.ok) {
                                onNotify(res.error.message, 'error');
                                return;
                              }
                              setDraft((prev) => ({
                                ...prev,
                                bodyText: res.output,
                              }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>美化</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const res = minifyJson(draft.bodyText);
                              if (!res.ok) {
                                onNotify(res.error.message, 'error');
                                return;
                              }
                              setDraft((prev) => ({
                                ...prev,
                                bodyText: res.output,
                              }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Minimize2 className="h-3 w-3" />
                            <span>压缩</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, bodyText: '' }))
                            }
                            className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="清空 JSON"
                          >
                            清空
                          </button>
                        </>
                      )}

                      {draft.bodyType === 'raw' && (
                        <>
                          <select
                            value={draft.rawContentType}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                rawContentType: e.target.value,
                              }))
                            }
                            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none cursor-pointer"
                          >
                            {RAW_CONTENT_TYPES.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, bodyText: '' }))
                            }
                            className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            清空
                          </button>
                        </>
                      )}

                      {draft.bodyType === 'formdata' && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          multipart/form-data（自动生成 boundary）
                        </span>
                      )}

                      {draft.bodyType === 'urlencoded' && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          application/x-www-form-urlencoded
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Body Editor Content by Type */}
                  {draft.bodyType === 'none' && (
                    <div className="flex flex-1 min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/20 text-xs text-slate-400 dark:text-slate-500">
                      <FileCode2 className="h-6 w-6 opacity-40" />
                      <span>该请求不包含 Body，可在上方切换 JSON / form-data / binary 等请求体类型</span>
                    </div>
                  )}

                  {draft.bodyType === 'formdata' && (
                    <StructuredKvTable
                      rows={draft.bodyForm}
                      onChange={(bodyForm) =>
                        setDraft((prev) => ({ ...prev, bodyForm }))
                      }
                      keyHeader="字段名 (Key)"
                      valueHeader="字段值 / 上传文件"
                      keyPlaceholder="例如 file / username"
                      valuePlaceholder="输入文本值"
                      supportFileType={true}
                      formFiles={formFiles}
                      onSelectFiles={handleSelectFormFiles}
                      onRemoveFile={handleRemoveFormFile}
                      onClearRowFiles={handleClearRowFiles}
                    />
                  )}

                  {draft.bodyType === 'urlencoded' && (
                    <StructuredKvTable
                      rows={draft.bodyForm}
                      onChange={(bodyForm) =>
                        setDraft((prev) => ({ ...prev, bodyForm }))
                      }
                      keyHeader="表单字段名"
                      valueHeader="表单字段值"
                      keyPlaceholder="例如 grant_type"
                      valuePlaceholder="例如 client_credentials"
                    />
                  )}

                  {draft.bodyType === 'json' && (
                    <div className="flex flex-1 min-h-[140px] flex-col gap-1.5">
                      <textarea
                        value={draft.bodyText}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            bodyText: e.target.value,
                          }))
                        }
                        onKeyDown={(e) =>
                          handleTabKeyIndent(e, draft.bodyText, (bodyText) =>
                            setDraft((prev) => ({ ...prev, bodyText })),
                          )
                        }
                        spellCheck={false}
                        placeholder={'{\n  "name": "MarkDock",\n  "enabled": true\n}'}
                        className="flex-1 min-h-[140px] w-full resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/80 p-3 font-mono text-xs leading-5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/15 select-text"
                      />
                      {jsonBodyValidation && !jsonBodyValidation.valid && (
                        <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {jsonBodyValidation.line
                              ? `第 ${jsonBodyValidation.line} 行，第 ${jsonBodyValidation.column ?? 1} 列：`
                              : ''}
                            {jsonBodyValidation.message}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {draft.bodyType === 'raw' && (
                    <textarea
                      value={draft.bodyText}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, bodyText: e.target.value }))
                      }
                      onKeyDown={(e) =>
                        handleTabKeyIndent(e, draft.bodyText, (bodyText) =>
                          setDraft((prev) => ({ ...prev, bodyText })),
                        )
                      }
                      spellCheck={false}
                      placeholder={`输入 ${draft.rawContentType} 原始请求体内容...`}
                      className="flex-1 min-h-[140px] w-full resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/80 p-3 font-mono text-xs leading-5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/15 select-text"
                    />
                  )}

                  {draft.bodyType === 'binary' && (
                    <div className="space-y-3">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setBinaryDragOver(true);
                        }}
                        onDragLeave={() => setBinaryDragOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setBinaryDragOver(false);
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) handleSelectBinaryFile(dropped);
                        }}
                        className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-6 transition-colors ${
                          binaryDragOver
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40'
                        }`}
                      >
                        {binaryFile ? (
                          <div className="flex w-full max-w-lg items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3 shadow-2xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                                <FileIcon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  {binaryFile.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatByteSize(binaryFile.size)} ·{' '}
                                  {binaryFile.type || 'application/octet-stream'}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 cursor-pointer">
                                更换
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleSelectBinaryFile(f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => handleSelectBinaryFile(null)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"
                                title="移除文件"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <Upload className="h-7 w-7 text-slate-400" />
                            <div className="text-center space-y-1">
                              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                拖拽任意本地文件到此处，或点击下方选择文件直传
                              </p>
                              {draft.binaryFileName && (
                                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                  上次记录文件：{draft.binaryFileName}（安全限制无法自动读取本地磁盘，请重新选择）
                                </p>
                              )}
                            </div>
                            <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer transition-colors">
                              <FileUp className="h-3.5 w-3.5" />
                              <span>选择二进制文件</span>
                              <input
                                type="file"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleSelectBinaryFile(f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 max-w-md">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                          Content-Type：
                        </span>
                        <input
                          type="text"
                          value={draft.binaryContentType ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              binaryContentType: e.target.value,
                            }))
                          }
                          placeholder="留空自动识别（默认 application/octet-stream）"
                          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none select-text"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Response Pane */}
          <div className="flex flex-1 min-h-0 min-w-0 flex-col bg-slate-50/40 dark:bg-slate-900/30">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  响应
                </span>
                {response && (
                  <>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${statusBadgeClass(response.status)}`}
                    >
                      {response.status} {response.statusText}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {response.durationMs} ms
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {formatByteSize(response.sizeBytes)}
                    </span>
                  </>
                )}
              </div>

              {response && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={responseFilter}
                      onChange={(e) => setResponseFilter(e.target.value)}
                      placeholder="过滤响应行..."
                      className="w-32 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 py-0.5 pl-6 pr-2 text-[11px] text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none select-text"
                    />
                  </div>

                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setResTab('pretty')}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        resTab === 'pretty'
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      格式化
                    </button>
                    <button
                      type="button"
                      onClick={() => setResTab('raw')}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        resTab === 'raw'
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      原始
                    </button>
                    <button
                      type="button"
                      onClick={() => setResTab('headers')}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        resTab === 'headers'
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      响应头 ({response.headers.length})
                    </button>
                  </div>

                  {!response.isBinary && (
                    <>
                      <button
                        type="button"
                        onClick={() => setResponseWrap((v) => !v)}
                        className={`rounded-lg border p-1 cursor-pointer transition-colors ${
                          responseWrap
                            ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500'
                        }`}
                        title={responseWrap ? '当前自动换行（点击关闭）' : '点击开启自动换行'}
                      >
                        <WrapText className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const text =
                            resTab === 'pretty' && response.prettyJson
                              ? response.prettyJson
                              : response.bodyText;
                          const ok = await copyToClipboard(text);
                          onNotify(
                            ok ? '已复制响应体' : '复制失败',
                            ok ? 'success' : 'error',
                          );
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
                        title="复制响应体"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {execWarnings.length > 0 && (
              <div className="border-b border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                {execWarnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-auto p-3">
              {sending ? (
                <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  <span>正在请求接口...</span>
                </div>
              ) : execError ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                  <div className="font-semibold">请求未完成</div>
                  <div>{execError.message}</div>
                  <div className="text-[11px] opacity-75">
                    耗时 {execError.durationMs} ms
                  </div>
                </div>
              ) : !response ? (
                <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center text-xs text-slate-400 dark:text-slate-500">
                  <Send className="h-6 w-6 opacity-35" />
                  <p>输入接口地址点击「发送」（或按 Cmd/Ctrl+Enter），支持免跨域与文件上传调试</p>
                </div>
              ) : resTab === 'headers' ? (
                <div className="space-y-1 font-mono text-xs select-text">
                  {filteredResponseHeaders.map((h, idx) => (
                    <div
                      key={`${h.key}-${idx}`}
                      className="flex gap-2 rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1.5 border border-slate-100 dark:border-slate-800"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                        {h.key}:
                      </span>
                      <span className="text-slate-600 dark:text-slate-400 break-all">
                        {h.value}
                      </span>
                    </div>
                  ))}
                </div>
              ) : response.isBinary ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        二进制响应内容
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Content-Type: {response.contentType || '未知'} ·{' '}
                        {formatByteSize(response.sizeBytes)}
                      </div>
                    </div>
                    {response.binaryBlob && (
                      <button
                        type="button"
                        onClick={handleDownloadBinaryResponse}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>下载文件</span>
                      </button>
                    )}
                  </div>
                  {binaryPreviewUrl && (
                    <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex justify-center">
                      <img
                        src={binaryPreviewUrl}
                        alt="响应图片预览"
                        className="max-h-64 max-w-full rounded object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <pre
                  className={`${
                    responseWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                  } font-mono text-xs leading-5 text-slate-800 dark:text-slate-100 select-text`}
                >
                  {displayedResponseText || '(空响应体)'}
                </pre>
              )}
            </div>
          </div>
        </div>
      </div>

      {environmentOpen && environments && (
        <ApiEnvironmentDialog
          initialEnvironment={environmentId || 'local'}
          environments={environments}
          onClose={() => setEnvironmentOpen(false)}
          onSave={async (next) => {
            setEnvironments(await saveApiEnvironments(next));
            onNotify('已保存环境配置', 'success');
          }}
        />
      )}

      {/* Import cURL Modal */}
      {curlModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCurlModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                导入 cURL 命令
              </h3>
              <button
                type="button"
                onClick={() => setCurlModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                支持从 Chrome / Edge DevTools「复制为 cURL (bash)」粘贴导入，支持 <code className="font-mono">-F file=@...</code> 与 <code className="font-mono">--data-binary @...</code>。
              </p>
              <textarea
                value={curlInput}
                onChange={(e) => setCurlInput(e.target.value)}
                rows={7}
                spellCheck={false}
                placeholder={`curl 'https://api.example.com/v1/items' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"hello":"world"}'`}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setCurlModalOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleImportCurl}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                解析并填充
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Request Modal */}
      {saveModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSaveModalOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                收藏当前接口
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  接口名称
                </span>
                <input
                  type="text"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="例如：上传用户头像"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  分组标签（可选）
                </span>
                <input
                  type="text"
                  value={saveFolder}
                  onChange={(e) => setSaveFolder(e.target.value)}
                  placeholder="例如：本地联调 / 生产排查"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                取消
              </button>
              {activeSavedId && (
                <button
                  type="button"
                  onClick={() => void handleSaveRequest(true)}
                  className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 cursor-pointer"
                >
                  另存为新收藏
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveRequest(false)}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                {activeSavedId ? '覆盖保存' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteSavedTarget !== null}
        title="删除收藏接口"
        description={`确定删除「${deleteSavedTarget?.name ?? ''}」吗？`}
        confirmText="删除"
        variant="danger"
        onConfirm={() => void handleDeleteSaved()}
        onCancel={() => setDeleteSavedTarget(null)}
      />

      <ConfirmDialog
        open={clearHistoryConfirm}
        title="清空请求历史"
        description="确定清空所有本地请求历史记录吗？收藏的接口不受影响。"
        confirmText="清空"
        variant="danger"
        onConfirm={() => void handleClearHistory()}
        onCancel={() => setClearHistoryConfirm(false)}
      />
    </div>
  );
}
