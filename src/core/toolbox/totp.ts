import type { TotpAccount, TotpAlgorithm } from '../../types/toolbox';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_LOOKUP = new Map<string, number>(
  Array.from(BASE32_ALPHABET).map((ch, idx) => [ch, idx]),
);

export interface ParsedTotpParams {
  issuer: string;
  account: string;
  secret: string;
  digits: 6 | 8;
  period: number;
  algorithm: TotpAlgorithm;
  source: 'uri' | 'secret';
}

export function normalizeBase32Secret(raw: string): string {
  return raw
    .trim()
    .replace(/[\s-]+/g, '')
    .replace(/=+$/g, '')
    .toUpperCase();
}

export function decodeBase32(input: string): Uint8Array {
  const cleaned = normalizeBase32Secret(input);
  if (!cleaned) {
    throw new Error('请输入有效的 Base32 密钥');
  }

  const bytes: number[] = [];
  let bits = 0;
  let value = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const idx = BASE32_LOOKUP.get(ch);
    if (idx === undefined) {
      throw new Error(`包含无效的 Base32 字符「${ch}」（仅允许 A-Z 和 2-7）`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  if (bytes.length === 0) {
    throw new Error('Base32 密钥长度不足');
  }

  return new Uint8Array(bytes);
}

function normalizeAlgorithm(raw?: string | null): TotpAlgorithm | null {
  if (!raw) return 'SHA-1';
  const upper = raw.trim().toUpperCase().replace(/_/g, '-');
  if (upper === 'SHA1' || upper === 'SHA-1') return 'SHA-1';
  if (upper === 'SHA256' || upper === 'SHA-256') return 'SHA-256';
  if (upper === 'SHA512' || upper === 'SHA-512') return 'SHA-512';
  return null;
}

export function parseOtpAuthUri(
  uri: string,
): { ok: true; data: ParsedTotpParams } | { ok: false; error: string } {
  const trimmed = uri.trim();
  if (!/^otpauth:\/\//i.test(trimmed)) {
    return { ok: false, error: '不是有效的 otpauth:// 链接' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'otpauth:// 链接格式无法解析' };
  }

  const otpType = parsed.hostname.toLowerCase();
  if (otpType !== 'totp') {
    return {
      ok: false,
      error: `暂仅支持 TOTP（otpauth://totp/...），当前类型为 ${otpType || '未知'}`,
    };
  }

  const rawSecret = parsed.searchParams.get('secret') ?? '';
  let normalizedSecret: string;
  try {
    decodeBase32(rawSecret);
    normalizedSecret = normalizeBase32Secret(rawSecret);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '链接中的 secret 无效',
    };
  }

  const algorithm = normalizeAlgorithm(parsed.searchParams.get('algorithm'));
  if (!algorithm) {
    return {
      ok: false,
      error: `不支持的哈希算法：${parsed.searchParams.get('algorithm')}`,
    };
  }

  const digitsParam = parsed.searchParams.get('digits');
  let digits: 6 | 8 = 6;
  if (digitsParam !== null && digitsParam !== '') {
    const n = Number(digitsParam);
    if (n !== 6 && n !== 8) {
      return { ok: false, error: '验证码位数仅支持 6 位或 8 位' };
    }
    digits = n;
  }

  const periodParam = parsed.searchParams.get('period');
  let period = 30;
  if (periodParam !== null && periodParam !== '') {
    const p = Number(periodParam);
    if (!Number.isInteger(p) || p <= 0 || p > 3600) {
      return { ok: false, error: '周期（period）必须为正整数秒' };
    }
    period = p;
  }

  const rawPath = parsed.pathname.replace(/^\/+/, '');
  let rawLabel = rawPath;
  try {
    rawLabel = decodeURIComponent(rawPath);
  } catch {
    rawLabel = rawPath;
  }
  let labelIssuer = '';
  let account = rawLabel;
  const colonIdx = rawLabel.indexOf(':');
  if (colonIdx !== -1) {
    labelIssuer = rawLabel.slice(0, colonIdx).trim();
    account = rawLabel.slice(colonIdx + 1).trim();
  }
  const queryIssuer = parsed.searchParams.get('issuer')?.trim() ?? '';
  const issuer = queryIssuer || labelIssuer || '未命名服务';

  return {
    ok: true,
    data: {
      issuer,
      account: account.trim(),
      secret: normalizedSecret,
      digits,
      period,
      algorithm,
      source: 'uri',
    },
  };
}

export function parseTotpInput(
  raw: string,
): { ok: true; data: ParsedTotpParams } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: '请粘贴 Base32 密钥或 otpauth://totp/... 链接' };
  }

  if (/^otpauth:\/\//i.test(trimmed)) {
    return parseOtpAuthUri(trimmed);
  }

  try {
    decodeBase32(trimmed);
    return {
      ok: true,
      data: {
        issuer: '',
        account: '',
        secret: normalizeBase32Secret(trimmed),
        digits: 6,
        period: 30,
        algorithm: 'SHA-1',
        source: 'secret',
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '无效的 2FA 密钥',
    };
  }
}

export function getTotpCounter(
  period = 30,
  timestampMs = Date.now(),
): number {
  const safePeriod = period > 0 ? Math.floor(period) : 30;
  return Math.floor(timestampMs / 1000 / safePeriod);
}

export function getTotpRemainingSeconds(
  period = 30,
  timestampMs = Date.now(),
): number {
  const safePeriod = period > 0 ? Math.floor(period) : 30;
  const elapsed = Math.floor(timestampMs / 1000) % safePeriod;
  return safePeriod - elapsed;
}

export function formatTotpCode(code: string): string {
  const clean = code.trim();
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  if (clean.length === 8) {
    return `${clean.slice(0, 4)} ${clean.slice(4)}`;
  }
  return clean;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

export async function generateTotp(params: {
  secret: string;
  digits?: 6 | 8;
  period?: number;
  algorithm?: TotpAlgorithm;
  timestampMs?: number;
}): Promise<{ code: string; remainingSeconds: number; period: number }> {
  const digits = params.digits ?? 6;
  const period =
    params.period && params.period > 0 ? Math.floor(params.period) : 30;
  const algorithm = params.algorithm ?? 'SHA-1';
  const timestampMs = params.timestampMs ?? Date.now();

  const keyBytes = decodeBase32(params.secret);
  const counter = getTotpCounter(period, timestampMs);

  const counterBuffer = new ArrayBuffer(8);
  const view = new DataView(counterBuffer);
  const high = Math.floor(counter / 0x1_0000_0000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('当前环境不支持 Web Crypto API');
  }

  const cryptoKey = await subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: { name: algorithm } },
    false,
    ['sign'],
  );

  const signature = await subtle.sign('HMAC', cryptoKey, counterBuffer);
  const hash = new Uint8Array(signature);

  const offset = hash[hash.length - 1] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  const mod = 10 ** digits;
  const code = String(binary % mod).padStart(digits, '0');

  return {
    code,
    remainingSeconds: getTotpRemainingSeconds(period, timestampMs),
    period,
  };
}

export function mergeImportedTotpAccounts(
  existing: TotpAccount[],
  rawJson: string,
):
  | {
      ok: true;
      accounts: TotpAccount[];
      addedCount: number;
      skippedCount: number;
    }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '导入文件不是合法的 JSON 格式' };
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { accounts?: unknown }).accounts)
      ? (parsed as { accounts: unknown[] }).accounts
      : null;

  if (!list) {
    return { ok: false, error: 'JSON 中未找到有效的 2FA 账号数组' };
  }

  const seenSecrets = new Set(
    existing.map((a) => normalizeBase32Secret(a.secret)),
  );
  const merged = [...existing];
  let addedCount = 0;
  let skippedCount = 0;

  for (const item of list) {
    if (!item || typeof item !== 'object') {
      skippedCount += 1;
      continue;
    }
    const rec = item as Record<string, unknown>;
    const rawSecret = typeof rec.secret === 'string' ? rec.secret : '';
    let secret: string;
    try {
      decodeBase32(rawSecret);
      secret = normalizeBase32Secret(rawSecret);
    } catch {
      skippedCount += 1;
      continue;
    }

    if (seenSecrets.has(secret)) {
      skippedCount += 1;
      continue;
    }

    const algorithm =
      normalizeAlgorithm(
        typeof rec.algorithm === 'string' ? rec.algorithm : 'SHA-1',
      ) ?? 'SHA-1';
    const digits: 6 | 8 = rec.digits === 8 ? 8 : 6;
    const period =
      typeof rec.period === 'number' &&
      Number.isInteger(rec.period) &&
      rec.period > 0 &&
      rec.period <= 3600
        ? rec.period
        : 30;

    seenSecrets.add(secret);
    const note = typeof rec.note === 'string' ? rec.note.trim() : '';
    merged.push({
      id: `totp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      issuer:
        typeof rec.issuer === 'string' && rec.issuer.trim()
          ? rec.issuer.trim()
          : '未命名服务',
      account: typeof rec.account === 'string' ? rec.account.trim() : '',
      secret,
      ...(note ? { note } : {}),
      digits,
      period,
      algorithm,
      createdAt:
        typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
    });
    addedCount += 1;
  }

  return { ok: true, accounts: merged, addedCount, skippedCount };
}
