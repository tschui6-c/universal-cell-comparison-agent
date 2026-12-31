import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 15000;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MiB

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
]);

const ALLOWED_MIME_PREFIXES = [
  'text/csv',
  'text/tab-separated-values',
  'text/plain',
  'application/json',
  'application/octet-stream',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/x-hdf',
  'application/x-hdf5',
  'image/png',
  'image/jpeg',
  'image/tiff',
];

export function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  let normalized = ip.trim().toLowerCase();
  // Handle IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1)
  if (normalized.startsWith('::ffff:')) {
    normalized = normalized.slice(7);
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export async function validateSafeUrl(rawUrl, { dnsLookup = dns.lookup } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('SSRF_BLOCKED: Invalid URL syntax.');
  }

  // 1. Strict protocol allowlist
  if (parsed.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: Protocol "${parsed.protocol}" is prohibited. Only HTTPS URLs are allowed.`);
  }

  // 2. Credentials in URL blocked
  if (parsed.username || parsed.password) {
    throw new Error('SSRF_BLOCKED: Embedded URL credentials are prohibited.');
  }

  const hostname = parsed.hostname.toLowerCase();

  // 3. Explicit localhost / internal domain blocking
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error(`SSRF_BLOCKED: Host "${hostname}" is a blocked local/internal address.`);
  }

  // 4. Direct IP literal check
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`SSRF_BLOCKED: Private or reserved IP address "${hostname}" is prohibited.`);
    }
    return { parsed, resolvedIps: [hostname] };
  }

  // 5. DNS resolution & rebinding check
  let records;
  try {
    records = await dnsLookup(hostname, { all: true });
  } catch {
    throw new Error(`SSRF_BLOCKED: Failed to resolve hostname "${hostname}".`);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`SSRF_BLOCKED: Hostname "${hostname}" did not resolve to any IP.`);
  }

  const resolvedIps = records.map((r) => r.address);
  for (const ip of resolvedIps) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`SSRF_BLOCKED: Host "${hostname}" resolved to private/reserved IP "${ip}" (DNS rebinding protection).`);
    }
  }

  return { parsed, resolvedIps };
}

export function validateContentSafety(buffer, contentType = '') {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (mime && !ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))) {
    if (mime.includes('html') || mime.includes('javascript') || mime.includes('executable')) {
      throw new Error(`MALICIOUS_MIME_BLOCKED: Disallowed content type "${mime}".`);
    }
  }

  // Inspect leading bytes for disguised HTML/scripts/ELF/PE executables
  const head = buffer.subarray(0, Math.min(256, buffer.length));
  const headAscii = head.toString('utf8').trimStart().toLowerCase();
  if (headAscii.startsWith('<!doctype html') || headAscii.startsWith('<html') || headAscii.startsWith('<script')) {
    throw new Error('MALICIOUS_FILE_BLOCKED: Downloaded file appears to be HTML/script rather than biological data.');
  }
  if (head.length >= 4 && head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
    throw new Error('MALICIOUS_FILE_BLOCKED: Executable ELF binary rejected.');
  }
  if (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) {
    throw new Error('MALICIOUS_FILE_BLOCKED: Executable PE/MZ binary rejected.');
  }
}

export async function safeFetchBiologicalUrl(rawUrl, options = {}) {
  let currentUrl = rawUrl;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_DOWNLOAD_BYTES;
  const fetchImpl = options.fetchImpl || fetch;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await validateSafeUrl(currentUrl, options);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let resp;
    try {
      resp = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'UCCA-Bioinformatics-Ingestion/1.0',
          Accept: 'text/csv, text/tab-separated-values, text/plain, application/json, application/octet-stream, */*;q=0.5',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        throw new Error('SSRF_BLOCKED: Redirect response missing Location header.');
      }
      if (hop === maxRedirects) {
        throw new Error(`SSRF_BLOCKED: Exceeded maximum redirect limit (${maxRedirects}).`);
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (!resp.ok) {
      throw new Error(`URL_FETCH_FAILED: Remote host responded with HTTP ${resp.status}.`);
    }

    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error(`SIZE_LIMIT_EXCEEDED: File exceeds maximum permitted size (${maxBytes} bytes).`);
    }

    const chunks = [];
    let total = 0;
    const reader = resp.body?.getReader ? resp.body.getReader() : null;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          reader.cancel().catch(() => {});
          throw new Error(`SIZE_LIMIT_EXCEEDED: Stream exceeded maximum permitted size (${maxBytes} bytes).`);
        }
        chunks.push(Buffer.from(value));
      }
    } else {
      const arrBuf = await resp.arrayBuffer();
      if (arrBuf.byteLength > maxBytes) {
        throw new Error(`SIZE_LIMIT_EXCEEDED: File exceeds maximum permitted size (${maxBytes} bytes).`);
      }
      chunks.push(Buffer.from(arrBuf));
    }

    const buffer = Buffer.concat(chunks);
    const contentType = resp.headers.get('content-type') || 'application/octet-stream';
    validateContentSafety(buffer, contentType);

    const parsed = new URL(currentUrl);
    const filename = parsed.pathname.split('/').filter(Boolean).pop() || 'remote_dataset.csv';

    return {
      finalUrl: currentUrl,
      filename,
      contentType,
      buffer,
      sizeBytes: buffer.length,
    };
  }

  throw new Error('SSRF_BLOCKED: Redirect resolution failed.');
}
