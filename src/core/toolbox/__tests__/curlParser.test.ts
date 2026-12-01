import { describe, expect, it } from 'vitest';
import { findForbiddenHeaders } from '../apiClient';
import {
  generateCurlCommand,
  parseCurlCommand,
  tokenizeShellCommand,
} from '../curlParser';

describe('curlParser', () => {
  it('tokenizes multiline shell commands with single, double, and ANSI-C quotes', () => {
    const cmd = `curl 'https://api.example.com/v1/items?page=1' \\
      -H 'Authorization: Bearer tok' \\
      --data-raw $'{"name":"测试","line":"a\\nb"}'`;
    const tokens = tokenizeShellCommand(cmd);
    expect(tokens).toEqual([
      'curl',
      'https://api.example.com/v1/items?page=1',
      '-H',
      'Authorization: Bearer tok',
      '--data-raw',
      '{"name":"测试","line":"a\nb"}',
    ]);
  });

  it('parses Chrome DevTools cURL with cookies, headers, and JSON body', () => {
    const cmd = `curl 'https://api.example.com/v1/items?page=1' \\
      -H 'Content-Type: application/json' \\
      -H 'Authorization: Bearer tok_123' \\
      -b 'session=abc; theme=dark' \\
      --data-raw $'{"name":"测试","ok":true}'`;

    const res = parseCurlCommand(cmd);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.method).toBe('POST');
      expect(res.draft.url).toBe('https://api.example.com/v1/items?page=1');
      expect(res.draft.params).toHaveLength(1);
      expect(res.draft.params[0].key).toBe('page');
      expect(res.draft.auth).toEqual({ type: 'bearer', token: 'tok_123' });
      expect(res.draft.bodyType).toBe('json');
      expect(res.draft.bodyText).toBe('{"name":"测试","ok":true}');
      expect(res.draft.includeCredentials).toBe(true);
      expect(res.notices.some((n) => n.includes('Cookie'))).toBe(true);
    }
  });

  it('handles -u Basic Auth, -G query data, Cookie header, and invalid commands', () => {
    const basic = parseCurlCommand(
      `curl -u alice:s3cr3t -H 'Cookie: sid=99' https://api.example.com/me`,
    );
    expect(basic.ok).toBe(true);
    if (basic.ok) {
      expect(basic.draft.auth).toEqual({
        type: 'basic',
        username: 'alice',
        password: 's3cr3t',
      });
      expect(basic.draft.includeCredentials).toBe(true);
      expect(basic.notices.length).toBeGreaterThan(0);
    }

    const getWithData = parseCurlCommand(
      `curl -G https://api.example.com/search -d 'q=hello' -d 'limit=10'`,
    );
    expect(getWithData.ok).toBe(true);
    if (getWithData.ok) {
      expect(getWithData.draft.method).toBe('GET');
      expect(getWithData.draft.url).toContain('q=hello');
      expect(getWithData.draft.url).toContain('limit=10');
      expect(getWithData.draft.bodyType).toBe('none');
    }

    expect(parseCurlCommand('').ok).toBe(false);
    expect(parseCurlCommand('echo hello').ok).toBe(false);

    // Malformed percent-encoding in -d / --data-urlencode must never throw URIError
    expect(() =>
      parseCurlCommand(
        `curl -G https://api.example.com/search -d 'q=100%ok' -d 'flag%20only'`,
      ),
    ).not.toThrow();
    const malformedPct = parseCurlCommand(
      `curl https://api.example.com/submit --data-urlencode 'note=50% off'`,
    );
    expect(malformedPct.ok).toBe(true);
    if (malformedPct.ok) {
      expect(malformedPct.draft.bodyForm[0]?.key).toBe('note');
      expect(malformedPct.draft.bodyForm[0]?.value).toBe('50% off');
    }
  });

  it('generates standard long-flag cURL commands that round-trip cleanly through parseCurlCommand', () => {
    const initial = parseCurlCommand(
      `curl -X PUT 'https://api.example.com/users/1?active=true' -H 'Content-Type: application/json' -H 'X-Trace: 42' -H 'Authorization: Bearer my-jwt' --data-raw '{"name":"O'\\''Brien"}'`,
    );
    expect(initial.ok).toBe(true);
    if (!initial.ok) return;

    const generated = generateCurlCommand(initial.draft);
    expect(generated).toMatch(/^curl --request PUT \\\n  --url 'https:\/\/api\.example\.com\/users\/1\?active=true'/);
    expect(generated).toContain(`  --header 'Content-Type: application/json'`);
    expect(generated).toContain(`  --header 'X-Trace: 42'`);
    expect(generated).toContain(`  --header 'Authorization: Bearer my-jwt'`);
    expect(generated).toContain(`  --data '{"name":"O'\\''Brien"}'`);

    const reparsed = parseCurlCommand(generated);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.draft.method).toBe('PUT');
      expect(reparsed.draft.url).toBe('https://api.example.com/users/1?active=true');
      expect(reparsed.draft.auth).toEqual({ type: 'bearer', token: 'my-jwt' });
      expect(reparsed.draft.bodyType).toBe('json');
      expect(reparsed.draft.bodyText).toBe(`{"name":"O'Brien"}`);
      expect(
        reparsed.draft.headers.some(
          (h) => h.key.toLowerCase() === 'x-trace' && h.value === '42',
        ),
      ).toBe(true);
    }

    // GET requests also emit explicit --request GET and --url
    const getParsed = parseCurlCommand(
      `curl --request GET \\\n  --url 'http://172.17.80.23:9983/userInfo?token=abc%2Fdef%3D%3D' \\\n  --header 'Accept: */*'`,
    );
    expect(getParsed.ok).toBe(true);
    if (getParsed.ok) {
      const getGenerated = generateCurlCommand(getParsed.draft);
      expect(getGenerated).toBe(
        [
          `curl --request GET`,
          `--url 'http://172.17.80.23:9983/userInfo?token=abc%2Fdef%3D%3D'`,
          `--header 'Accept: */*'`,
        ].join(' \\\n  '),
      );
    }
  });

  it('parses and generates form-data file fields (--form key=@file) and binary uploads (--data-binary @file)', () => {
    const formRes = parseCurlCommand(
      `curl -X POST 'https://api.example.com/upload' -F 'title=report' -F 'file=@/tmp/demo.png'`,
    );
    expect(formRes.ok).toBe(true);
    if (formRes.ok) {
      expect(formRes.draft.bodyType).toBe('formdata');
      expect(formRes.draft.bodyForm).toHaveLength(2);
      expect(formRes.draft.bodyForm[0]).toMatchObject({
        key: 'title',
        value: 'report',
        fieldType: 'text',
      });
      expect(formRes.draft.bodyForm[1]).toMatchObject({
        key: 'file',
        value: '/tmp/demo.png',
        fieldType: 'file',
      });
      expect(formRes.notices.some((n) => n.includes('文件'))).toBe(true);

      const exported = generateCurlCommand(formRes.draft);
      expect(exported).toContain(`--request POST`);
      expect(exported).toContain(`--url 'https://api.example.com/upload'`);
      expect(exported).toContain(`--form 'file=@/tmp/demo.png'`);
      expect(exported).toContain(`--form 'title=report'`);
    }

    const binRes = parseCurlCommand(
      `curl -X PUT 'https://api.example.com/file' --data-binary '@/tmp/archive.zip'`,
    );
    expect(binRes.ok).toBe(true);
    if (binRes.ok) {
      expect(binRes.draft.bodyType).toBe('binary');
      expect(binRes.draft.binaryFileName).toBe('/tmp/archive.zip');
      expect(binRes.notices.some((n) => n.includes('文件'))).toBe(true);

      const exportedBin = generateCurlCommand(binRes.draft);
      expect(exportedBin).toContain(`--request PUT`);
      expect(exportedBin).toContain(`--url 'https://api.example.com/file'`);
      expect(exportedBin).toContain(`--data-binary '@/tmp/archive.zip'`);
    }
  });

  it('auto-disables browser-managed transport headers (Host, Connection, Accept-Encoding) on cURL import so no noisy warning triggers', () => {
    const res = parseCurlCommand(
      `curl --request GET \\
        --url 'http://172.17.80.23:9983/userInfo' \\
        --header 'Accept: */*' \\
        --header 'Accept-Encoding: gzip, deflate, br' \\
        --header 'Cache-Control: no-cache' \\
        --header 'Connection: keep-alive' \\
        --header 'Host: 172.17.80.23:9983' \\
        --header 'User-Agent: PostmanRuntime-ApipostRuntime/1.1.0'`,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(findForbiddenHeaders(res.draft.headers)).toEqual([]);
    const byKey = new Map(
      res.draft.headers.map((h) => [h.key.toLowerCase(), h]),
    );
    expect(byKey.get('accept')?.enabled).toBe(true);
    expect(byKey.get('cache-control')?.enabled).toBe(true);
    expect(byKey.get('user-agent')?.enabled).toBe(true);
    expect(byKey.get('accept-encoding')?.enabled).toBe(false);
    expect(byKey.get('connection')?.enabled).toBe(false);
    expect(byKey.get('host')?.enabled).toBe(false);
  });
});
