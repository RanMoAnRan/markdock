export const MAX_CONVERSION_BYTES = 64 * 1024;

export type ConversionOperation = 'seconds' | 'milliseconds' | 'date' | 'urlEncode' | 'urlDecode' | 'base64Encode' | 'base64Decode';

function parseDate(value: string): number {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
  if (!dateParts) throw new Error('请输入 ISO 日期，例如 2026-12-01T09:30:00+08:00');
  const [, y, m, d, hour = '00', minute = '00', second = '00', fraction = '', zone = ''] = dateParts;
  const year = Number(y);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const time = Date.parse(`${y}-${m}-${d}T${hour}:${minute}:${second}${fraction}${zone}`);
  if (!(Number(d) >= 1 && Number(d) <= days[Number(m) - 1]) || Number(hour) > 23 || !Number.isFinite(time)) {
    throw new Error('日期或时间无效');
  }
  return time;
}

function timestampToDate(value: string, unit: 1 | 1000): string {
  if (!/^[+-]?\d+$/.test(value)) throw new Error('请输入有符号或无符号整数时间戳');
  const date = new Date(Number(value) * unit);
  if (!Number.isFinite(date.getTime())) throw new Error('时间戳超出有效范围');
  const local = date.toLocaleString('zh-CN', { hour12: false, timeZoneName: 'short' });
  return `本地：${local}\nUTC：${date.toISOString()}`;
}

export function convertText(operation: ConversionOperation, input: string): string {
  if (input.length > MAX_CONVERSION_BYTES) throw new Error('输入上限为 64 KiB（UTF-8）');
  const bytes = new TextEncoder().encode(input);
  if (bytes.length > MAX_CONVERSION_BYTES) throw new Error('输入上限为 64 KiB（UTF-8）');
  switch (operation) {
    case 'seconds':
      return timestampToDate(input.trim(), 1000);
    case 'milliseconds':
      return timestampToDate(input.trim(), 1);
    case 'date': {
      const ms = parseDate(input.trim());
      return `秒：${Math.floor(ms / 1000)}\n毫秒：${ms}`;
    }
    case 'urlEncode':
      try { return encodeURIComponent(input); } catch { throw new Error('输入包含无法编码的字符'); }
    case 'urlDecode':
      try { return decodeURIComponent(input); } catch { throw new Error('无效的 URL 百分号编码或 UTF-8 字节'); }
    case 'base64Encode': {
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return btoa(binary);
    }
    case 'base64Decode': {
      let binary: string;
      try { binary = atob(input.replace(/-/g, '+').replace(/_/g, '/')); }
      catch { throw new Error('无效的 Base64 或 Base64URL 文本'); }
      try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))); }
      catch { throw new Error('Base64 解码结果不是有效的 UTF-8 文本'); }
    }
  }
}
