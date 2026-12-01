import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ToolComponentProps,
  TotpAccount,
  TotpAlgorithm,
} from '../../types/toolbox';
import {
  decodeBase32,
  formatTotpCode,
  generateTotp,
  getTotpCounter,
  getTotpRemainingSeconds,
  mergeImportedTotpAccounts,
  normalizeBase32Secret,
  parseTotpInput,
} from '../../core/toolbox/totp';
import {
  TOOLBOX_STORAGE_KEYS,
  loadTotpAccounts,
  saveTotpAccounts,
} from '../../core/storage';
import { ConfirmDialog } from '../../components/ConfirmDialog';

type SortField = 'name' | 'createdAt';
type SortDir = 'asc' | 'desc';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function getAccountDisplayName(acc: TotpAccount): string {
  const issuer = acc.issuer.trim();
  const account = acc.account.trim();
  if (issuer && account && issuer !== account) {
    return `${issuer} (${account})`;
  }
  return issuer || account || '未命名账号';
}

function formatDateTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '-';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function maskSecret(secret: string): string {
  if (secret.length <= 6) return '••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export function TotpTool({ isVisible, onNotify }: ToolComponentProps) {
  // Quick parser state
  const [rawInput, setRawInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [digits, setDigits] = useState<6 | 8>(6);
  const [period, setPeriod] = useState<number>(30);
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>('SHA-1');

  const [quickCode, setQuickCode] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Saved local accounts
  const [accounts, setAccounts] = useState<TotpAccount[]>([]);
  const [codesMap, setCodesMap] = useState<Record<string, string>>({});
  const codesCacheRef = useRef<Map<string, { sig: string; code: string }>>(
    new Map(),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showSecrets, setShowSecrets] = useState(true);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSecret, setEditSecret] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editSecretError, setEditSecretError] = useState<string | null>(null);

  // Modals
  const [deleteTarget, setDeleteTarget] = useState<TotpAccount | null>(null);
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Hydrate & cross-tab sync
  useEffect(() => {
    void loadTotpAccounts().then(setAccounts);

    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (changes[TOOLBOX_STORAGE_KEYS.totpAccounts]) {
        const next = changes[TOOLBOX_STORAGE_KEYS.totpAccounts].newValue;
        setAccounts(Array.isArray(next) ? (next as TotpAccount[]) : []);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  // Prune stale selections when accounts list changes
  useEffect(() => {
    const valid = new Set(accounts.map((a) => a.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [accounts]);

  // Parse quick input whenever rawInput changes
  const parsedQuick = useMemo(() => {
    if (!rawInput.trim()) return null;
    return parseTotpInput(rawInput);
  }, [rawInput]);

  const lastSourceRef = useRef<'uri' | 'secret' | null>(null);

  useEffect(() => {
    if (!parsedQuick) {
      setQuickError(null);
      setQuickCode(null);
      if (lastSourceRef.current === 'uri') {
        setNameInput('');
        setDigits(6);
        setPeriod(30);
        setAlgorithm('SHA-1');
      }
      lastSourceRef.current = null;
      return;
    }
    if (!parsedQuick.ok) {
      setQuickError(parsedQuick.error);
      setQuickCode(null);
      return;
    }
    setQuickError(null);
    if (parsedQuick.data.source === 'uri') {
      const combined =
        parsedQuick.data.issuer &&
        parsedQuick.data.account &&
        parsedQuick.data.issuer !== parsedQuick.data.account
          ? `${parsedQuick.data.issuer} (${parsedQuick.data.account})`
          : parsedQuick.data.issuer || parsedQuick.data.account || '';
      setNameInput(combined);
      setDigits(parsedQuick.data.digits);
      setPeriod(parsedQuick.data.period);
      setAlgorithm(parsedQuick.data.algorithm);
    } else if (lastSourceRef.current === 'uri') {
      setNameInput('');
      setDigits(6);
      setPeriod(30);
      setAlgorithm('SHA-1');
    }
    lastSourceRef.current = parsedQuick.data.source;
  }, [parsedQuick]);

  // Visibility-aware 1s ticker
  useEffect(() => {
    if (!isVisible) return;

    const tick = () => {
      if (document.visibilityState === 'visible') {
        setNowTick(Date.now());
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowTick(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isVisible]);

  const quickCounter = getTotpCounter(period, nowTick);
  const quickRemaining = getTotpRemainingSeconds(period, nowTick);

  // Recompute quick preview code only when params or time-step counter change
  useEffect(() => {
    if (!isVisible || !parsedQuick || !parsedQuick.ok) return;
    let cancelled = false;
    const safePeriod = period > 0 ? Math.floor(period) : 30;
    void generateTotp({
      secret: parsedQuick.data.secret,
      digits,
      period: safePeriod,
      algorithm,
      timestampMs: quickCounter * safePeriod * 1000,
    })
      .then((res) => {
        if (!cancelled) {
          setQuickCode(res.code);
          setQuickError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuickError(err instanceof Error ? err.message : '计算验证码失败');
          setQuickCode(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isVisible, parsedQuick, digits, period, algorithm, quickCounter]);

  const accountsCounterKey = useMemo(
    () =>
      accounts
        .map(
          (acc) =>
            `${acc.id}:${acc.secret}:${acc.digits}:${acc.period}:${acc.algorithm}:${getTotpCounter(acc.period, nowTick)}`,
        )
        .join('|'),
    [accounts, nowTick],
  );

  // Recompute saved account codes only for accounts whose time-step or params changed
  useEffect(() => {
    if (!isVisible) return;
    if (accounts.length === 0) {
      codesCacheRef.current.clear();
      setCodesMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }

    let cancelled = false;
    const activeIds = new Set(accounts.map((a) => a.id));
    for (const id of codesCacheRef.current.keys()) {
      if (!activeIds.has(id)) {
        codesCacheRef.current.delete(id);
      }
    }

    const work = accounts.map(async (acc) => {
      const safePeriod = acc.period > 0 ? Math.floor(acc.period) : 30;
      const counter = getTotpCounter(safePeriod, nowTick);
      const sig = `${acc.secret}:${acc.digits}:${safePeriod}:${acc.algorithm}:${counter}`;
      const cached = codesCacheRef.current.get(acc.id);
      if (cached && cached.sig === sig) {
        return [acc.id, cached.code] as const;
      }
      try {
        const res = await generateTotp({
          secret: acc.secret,
          digits: acc.digits,
          period: safePeriod,
          algorithm: acc.algorithm,
          timestampMs: counter * safePeriod * 1000,
        });
        codesCacheRef.current.set(acc.id, { sig, code: res.code });
        return [acc.id, res.code] as const;
      } catch {
        codesCacheRef.current.set(acc.id, { sig, code: '------' });
        return [acc.id, '------'] as const;
      }
    });

    void Promise.all(work).then((entries) => {
      if (!cancelled) {
        setCodesMap(Object.fromEntries(entries));
      }
    });
    return () => {
      cancelled = true;
    };
    // `accountsCounterKey` already captures all account params and period counters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, accountsCounterKey]);

  const persistAccounts = useCallback(async (next: TotpAccount[]) => {
    setAccounts(next);
    await saveTotpAccounts(next);
  }, []);

  const handleSaveQuickAccount = async () => {
    if (!parsedQuick || !parsedQuick.ok) {
      onNotify(quickError || '请先输入有效的 2FA 密钥或链接', 'error');
      return;
    }

    const secret = parsedQuick.data.secret;
    if (accounts.some((a) => a.secret === secret)) {
      onNotify('该密钥已存在于本地列表中', 'info');
      return;
    }

    const trimmedName = nameInput.trim();
    const trimmedNote = noteInput.trim();

    const nextAccount: TotpAccount = {
      id: `totp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      issuer: trimmedName || parsedQuick.data.issuer || '未命名账号',
      account: trimmedName ? '' : parsedQuick.data.account || '',
      secret,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      digits,
      period: period > 0 ? Math.floor(period) : 30,
      algorithm,
      createdAt: Date.now(),
    };

    await persistAccounts([nextAccount, ...accounts]);
    setRawInput('');
    setNameInput('');
    setNoteInput('');
    setDigits(6);
    setPeriod(30);
    setAlgorithm('SHA-1');
    onNotify(`已保存「${getAccountDisplayName(nextAccount)}」到本地`, 'success');
  };

  const handleCopyCode = async (code: string, label?: string) => {
    const ok = await copyToClipboard(code);
    onNotify(
      ok
        ? `已复制${label ? `「${label}」` : ''}动态码：${code}`
        : '复制失败',
      ok ? 'success' : 'error',
    );
  };

  const handleCopySecret = async (secret: string, label?: string) => {
    const ok = await copyToClipboard(secret);
    onNotify(
      ok ? `已复制${label ? `「${label}」` : ''}秘钥` : '复制失败',
      ok ? 'success' : 'error',
    );
  };

  const handleCopyField = async (value: string, fieldLabel: string) => {
    const ok = await copyToClipboard(value);
    onNotify(
      ok ? `已复制${fieldLabel}` : '复制失败',
      ok ? 'success' : 'error',
    );
  };

  const handleStartEdit = (acc: TotpAccount) => {
    setEditingId(acc.id);
    setEditName(getAccountDisplayName(acc));
    setEditSecret(acc.secret);
    setEditNote(acc.note ?? '');
    setEditSecretError(null);
  };

  const handleConfirmEdit = async () => {
    if (!editingId) return;
    let normalizedSecret: string;
    try {
      decodeBase32(editSecret);
      normalizedSecret = normalizeBase32Secret(editSecret);
    } catch (err) {
      setEditSecretError(
        err instanceof Error ? err.message : '请输入有效的 Base32 密钥',
      );
      return;
    }

    const trimmedNote = editNote.trim();
    const next = accounts.map((a) =>
      a.id === editingId
        ? {
            ...a,
            issuer: editName.trim() || '未命名账号',
            account: '',
            secret: normalizedSecret,
            note: trimmedNote || undefined,
          }
        : a,
    );
    await persistAccounts(next);
    setEditingId(null);
    setEditSecretError(null);
    onNotify('已更新账号信息', 'success');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await persistAccounts(accounts.filter((a) => a.id !== target.id));
    onNotify(`已删除「${getAccountDisplayName(target)}」`, 'info');
  };

  const handleConfirmBatchDelete = async () => {
    setBatchDeleteConfirm(false);
    const count = selectedIds.size;
    if (count === 0) return;
    const next = accounts.filter((a) => !selectedIds.has(a.id));
    setSelectedIds(new Set());
    await persistAccounts(next);
    onNotify(`已批量删除 ${count} 条 2FA 记录`, 'info');
  };

  const handleExportBackup = (onlySelected = false) => {
    const list = onlySelected
      ? accounts.filter((a) => selectedIds.has(a.id))
      : accounts;
    if (list.length === 0) {
      onNotify('暂无可导出的本地 2FA 账号', 'info');
      return;
    }
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), accounts: list },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `markdock-2fa-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出 ${list.length} 条本地 2FA 备份`, 'success');
  };

  const handleImportSubmit = async () => {
    const res = mergeImportedTotpAccounts(accounts, importText);
    if (!res.ok) {
      onNotify(res.error, 'error');
      return;
    }
    await persistAccounts(res.accounts);
    setImportModalOpen(false);
    setImportText('');
    onNotify(
      `导入完成：新增 ${res.addedCount} 条，跳过重复/无效 ${res.skippedCount} 条`,
      'success',
    );
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'createdAt' ? 'desc' : 'asc');
    }
  };

  const displayedAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? accounts.filter((a) => {
          const displayName = getAccountDisplayName(a).toLowerCase();
          return (
            displayName.includes(q) ||
            a.secret.toLowerCase().includes(q) ||
            (a.note?.toLowerCase().includes(q) ?? false)
          );
        })
      : [...accounts];

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = getAccountDisplayName(a).localeCompare(
          getAccountDisplayName(b),
          'zh-CN',
        );
      } else {
        cmp = (a.createdAt || 0) - (b.createdAt || 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return filtered;
  }, [accounts, searchQuery, sortField, sortDir]);

  const allDisplayedSelected =
    displayedAccounts.length > 0 &&
    displayedAccounts.every((a) => selectedIds.has(a.id));

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(displayedAccounts.map((a) => a.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleRowSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const globalRemaining30 = getTotpRemainingSeconds(30, nowTick);
  const globalUrgent = globalRemaining30 <= 5;

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
    );
  };

  const quickParsePanel = (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>快速解析 / 添加 2FA</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>纯本地计算，零数据上传</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            title="从 JSON 导入 2FA 账号"
          >
            <Upload className="h-3 w-3" />
            <span>导入</span>
          </button>
          <button
            type="button"
            onClick={() => handleExportBackup(false)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            title="导出全部本地 2FA 备份 JSON"
          >
            <Download className="h-3 w-3" />
            <span>导出</span>
          </button>
        </div>
      </div>

      {/* Single-row input bar */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          spellCheck={false}
          placeholder="粘贴 Base32 秘钥（如 JBSWY3DPEHPK3PXP）或 otpauth://totp/... 链接"
          className="flex-1 min-w-[260px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 select-text"
        />

        {quickCode && (
          <>
            <button
              type="button"
              onClick={() => void handleCopyCode(quickCode)}
              className="group inline-flex items-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-white dark:bg-slate-950 px-3 py-1.5 cursor-pointer shrink-0"
              title="点击复制动态码"
            >
              <span
                className={`font-mono text-lg font-bold tracking-wider tabular-nums leading-none ${
                  quickRemaining <= 5
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                {formatTotpCode(quickCode)}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                  quickRemaining <= 5
                    ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {quickRemaining}s
              </span>
              <Copy className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400" />
            </button>

            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="账号名（如 GitHub）"
              className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
            />

            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="备注（可选）"
              className="w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
            />

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
              title="展开/收起算法、位数、周期设置"
            >
              {algorithm} / {digits}位 / {period}s
            </button>

            <button
              type="button"
              onClick={() => void handleSaveQuickAccount()}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>保存到本地</span>
            </button>
          </>
        )}
      </div>

      {quickError && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-400">
          {quickError}
        </div>
      )}

      {quickCode && showAdvanced && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span>算法</span>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as TotpAlgorithm)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="SHA-1">SHA-1</option>
              <option value="SHA-256">SHA-256</option>
              <option value="SHA-512">SHA-512</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span>位数</span>
            <select
              value={digits}
              onChange={(e) => setDigits(Number(e.target.value) === 8 ? 8 : 6)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value={6}>6 位</option>
              <option value={8}>8 位</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span>周期(秒)</span>
            <input
              type="number"
              min={5}
              max={3600}
              value={period}
              onChange={(e) =>
                setPeriod(Math.max(5, Number(e.target.value) || 30))
              }
              className="w-20 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
            />
          </label>
        </div>
      )}
    </div>
  );

  const accountsTablePanel = (
    <div className="flex flex-1 min-h-0 flex-col space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            本地验证器（{accounts.length}）
          </span>

          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                已选 {selectedIds.size} 项
              </span>
              <button
                type="button"
                onClick={() => handleExportBackup(true)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 cursor-pointer"
              >
                <Download className="h-3 w-3" />
                <span>导出选中</span>
              </button>
              <button
                type="button"
                onClick={() => setBatchDeleteConfirm(true)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>批量删除</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSecrets((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              title={showSecrets ? '隐藏秘钥明文' : '显示秘钥明文'}
            >
              {showSecrets ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>隐藏秘钥</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>显示秘钥</span>
                </>
              )}
            </button>
          )}

          {accounts.length > 0 && (
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="筛选账号名、秘钥或备注..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 pl-8 pr-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none select-text"
              />
            </div>
          )}
        </div>
      </div>

      {/* Full-Width Data Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 text-[11px] font-semibold text-slate-500 dark:text-slate-400 backdrop-blur-xs">
            <tr>
              <th className="w-10 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allDisplayedSelected}
                  disabled={displayedAccounts.length === 0}
                  onChange={(e) => handleToggleSelectAll(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-600 cursor-pointer disabled:opacity-40"
                  title="全选 / 取消全选"
                />
              </th>
              <th className="px-3 py-2.5 min-w-[160px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('name')}
                  className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    sortField === 'name'
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>账号名</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="px-3 py-2.5 min-w-[200px]">秘钥</th>
              <th className="px-3 py-2.5 min-w-[160px]">
                <div className="inline-flex items-center gap-1.5">
                  <span>动态码</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      globalUrgent
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                        : 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {globalRemaining30}s
                  </span>
                </div>
              </th>
              <th className="px-3 py-2.5 min-w-[150px]">备注</th>
              <th className="px-3 py-2.5 min-w-[140px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('createdAt')}
                  className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    sortField === 'createdAt'
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>时间</span>
                  {renderSortIcon('createdAt')}
                </button>
              </th>
              <th className="w-28 px-3 py-2.5 text-right">操作</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {displayedAccounts.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center text-xs text-slate-400 dark:text-slate-500"
                >
                  <div className="flex flex-col items-center justify-center gap-2">
                    <KeyRound className="h-7 w-7 opacity-40" />
                    <p>
                      {accounts.length === 0
                        ? '还没有保存的 2FA 账号。在上方粘贴 Base32 秘钥或 otpauth:// 链接即可实时解析并保存。'
                        : '未匹配到相关账号'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              displayedAccounts.map((acc) => {
                const displayName = getAccountDisplayName(acc);
                const code = codesMap[acc.id] ?? '------';
                const rem = getTotpRemainingSeconds(acc.period, nowTick);
                const urgent = rem <= 5;
                const isEditing = editingId === acc.id;
                const isSelected = selectedIds.has(acc.id);

                return (
                  <tr
                    key={acc.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-blue-50/50 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <td className="px-3 py-2.5 text-center align-middle">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) =>
                          handleToggleRowSelect(acc.id, e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded accent-blue-600 cursor-pointer"
                      />
                    </td>

                    {/* 账号名 */}
                    <td className="px-3 py-2.5 align-middle">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="账号名"
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                        />
                      ) : (
                        <div className="inline-flex items-center gap-1.5 max-w-full">
                          <span className="font-medium text-slate-900 dark:text-slate-100 break-all select-text">
                            {displayName}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyField(displayName, '账号名')
                            }
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer shrink-0"
                            title="复制账号名"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* 秘钥 */}
                    <td className="px-3 py-2.5 align-middle">
                      {isEditing ? (
                        <div className="space-y-1">
                          <input
                            type="text"
                            value={editSecret}
                            onChange={(e) => {
                              setEditSecret(e.target.value);
                              setEditSecretError(null);
                            }}
                            spellCheck={false}
                            placeholder="Base32 秘钥"
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                          />
                          {editSecretError && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400">
                              {editSecretError}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 max-w-full">
                          <span
                            className="font-mono text-xs text-slate-600 dark:text-slate-300 break-all select-text"
                            title={showSecrets ? acc.secret : '已隐藏'}
                          >
                            {showSecrets ? acc.secret : maskSecret(acc.secret)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopySecret(acc.secret, displayName)
                            }
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer shrink-0"
                            title="复制 Base32 秘钥"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* 动态码 */}
                    <td className="px-3 py-2.5 align-middle">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(code, displayName)}
                          className="group/code inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer transition-colors"
                          title="点击复制动态码"
                        >
                          <span
                            className={`font-mono text-base font-bold tracking-wider tabular-nums ${
                              urgent
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {formatTotpCode(code)}
                          </span>
                          <Copy className="h-3 w-3 text-slate-400 opacity-70 group-hover/code:opacity-100 group-hover/code:text-blue-600 dark:group-hover/code:text-blue-400" />
                        </button>
                        {acc.period !== 30 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              urgent
                                ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                            title={`自定义周期 ${acc.period}s`}
                          >
                            {rem}s
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 备注 */}
                    <td className="px-3 py-2.5 align-middle">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="备注（可选）"
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
                        />
                      ) : acc.note ? (
                        <div className="inline-flex items-center gap-1.5 max-w-full">
                          <span className="text-slate-600 dark:text-slate-400 break-all select-text">
                            {acc.note}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyField(acc.note ?? '', '备注')
                            }
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer shrink-0"
                            title="复制备注"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">
                          -
                        </span>
                      )}
                    </td>

                    {/* 时间 */}
                    <td className="px-3 py-2.5 align-middle font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateTime(acc.createdAt)}
                    </td>

                    {/* 操作 */}
                    <td className="px-3 py-2.5 align-middle text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleConfirmEdit()}
                            className="inline-flex items-center gap-0.5 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            <span>保存</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditSecretError(null);
                            }}
                            className="rounded-md px-1.5 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(acc)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            title="编辑（账号名 / 秘钥 / 备注）"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(acc)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            title="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-white dark:bg-slate-950 p-4">
      <div className="flex flex-1 min-h-0 flex-col gap-4 w-full">
        {quickParsePanel}
        {accountsTablePanel}
      </div>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除本地 2FA 账号"
        description={`确定要删除「${
          deleteTarget ? getAccountDisplayName(deleteTarget) : ''
        }」吗？删除后无法自动找回秘钥，建议提前导出备份。`}
        confirmText="确认删除"
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Batch delete confirmation */}
      <ConfirmDialog
        open={batchDeleteConfirm}
        title="批量删除本地 2FA 账号"
        description={`确定要删除已选中的 ${selectedIds.size} 条 2FA 账号吗？删除后无法自动找回秘钥，建议提前导出备份。`}
        confirmText="确认删除"
        variant="danger"
        onConfirm={() => void handleConfirmBatchDelete()}
        onCancel={() => setBatchDeleteConfirm(false)}
      />

      {/* Import Modal */}
      {importModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setImportModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                导入 2FA JSON 备份
              </h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 cursor-pointer">
                <Upload className="h-4 w-4" />
                <span>选择备份 .json 文件</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={6}
                spellCheck={false}
                placeholder="或直接粘贴导出的 JSON 内容（自动按秘钥去重合并）"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none select-text"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleImportSubmit()}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                合并导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
