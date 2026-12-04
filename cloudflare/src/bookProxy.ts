/**
 * GET /api/kitapPdf?url=...  (was functions/src/bookProxy.ts)
 * Streams a MEB ders kitabı PDF with CORS headers, for when MEB's server does
 * not let pdf.js read it cross-site. Only MEB hosts are allowed (no open
 * proxy); Range requests pass through so pdf.js still loads page by page.
 */
const ALLOWED_HOSTS = new Set(['tymm.meb.gov.tr', 'meb.ai', 'ogmmateryal.eba.gov.tr', 'cdn.eba.gov.tr']);
const MAX_REDIRECTS = 4;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range',
};

function allowed(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

function fail(message: string, status: number): Response {
  return new Response(message, { status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function kitapPdf(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail('Yalnızca GET', 405);

  let url = allowed(new URL(request.url).searchParams.get('url') ?? '');
  if (!url) return fail('Yalnızca MEB kitap bağlantıları açılabilir.', 400);

  const headers: Record<string, string> = { 'User-Agent': 'OdivonSchool-Kutuphane/1.0' };
  const range = request.headers.get('Range');
  if (range) headers['Range'] = range;

  let upstream: Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    upstream = await fetch(url, { method: request.method, headers, redirect: 'manual' });
    const location = upstream.headers.get('location');
    if (upstream.status >= 300 && upstream.status < 400 && location) {
      const next = allowed(new URL(location, url).toString());
      if (!next) return fail('MEB bağlantısı izin verilmeyen bir adrese yönlendirdi.', 502);
      url = next;
      continue;
    }
    break;
  }
  if (!upstream || upstream.status >= 300) return fail(`MEB sunucusu yanıt vermedi (${upstream?.status ?? 'yok'}).`, 502);

  const type = upstream.headers.get('content-type') ?? '';
  if (!type.includes('pdf') && !type.includes('octet-stream')) return fail('Bağlantı bir PDF dosyası döndürmedi.', 502);

  const out = new Headers(CORS);
  out.set('Content-Type', 'application/pdf');
  out.set('Cache-Control', 'public, max-age=86400');
  for (const h of ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: out });
}
