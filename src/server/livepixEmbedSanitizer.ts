import type { Express, Request, Response } from 'express';
import {
  sanitizeLivePixPayloadCurrency,
  stripLivePixCurrencySymbols,
} from '../utils/livepixHelpers.ts';

const WIDGET_ID_REGEX = /^[a-zA-Z0-9_-]{4,128}$/;
const ASSET_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(js|mjs|css)$/;

interface CachedBufferEntry {
  body: Buffer;
  contentType: string;
  expiresAt: number;
}

const htmlShellCache = new Map<string, { html: string; expiresAt: number }>();
const staticAssetCache = new Map<string, CachedBufferEntry>();

const MAX_HTML_CACHE_ENTRIES = 64;
const MAX_STATIC_CACHE_ENTRIES = 48;
const HTML_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const STATIC_ASSET_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours in memory

const livePixProxyRateBuckets = new Map<string, number[]>();
const LIVEPIX_PROXY_WINDOW_MS = 60_000;
const LIVEPIX_PROXY_MAX_REQUESTS = 180;
const MAX_LIVEPIX_RATE_BUCKETS = 5_000;
const MAX_HTML_UPSTREAM_BYTES = 512 * 1024;
const MAX_STATIC_ASSET_BYTES = 2 * 1024 * 1024;

function checkLivePixProxyRateLimit(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - LIVEPIX_PROXY_WINDOW_MS;
  const recent = (livePixProxyRateBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= LIVEPIX_PROXY_MAX_REQUESTS) {
    livePixProxyRateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  livePixProxyRateBuckets.set(ip, recent);
  if (livePixProxyRateBuckets.size > 300) {
    for (const [k, timestamps] of livePixProxyRateBuckets.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        livePixProxyRateBuckets.delete(k);
      }
      if (livePixProxyRateBuckets.size <= 200) break;
    }
    while (livePixProxyRateBuckets.size > MAX_LIVEPIX_RATE_BUCKETS) {
      const oldestKey = livePixProxyRateBuckets.keys().next().value;
      if (!oldestKey) break;
      livePixProxyRateBuckets.delete(oldestKey);
    }
  }
  return true;
}

const DISALLOWED_PROXY_MIME_PREFIXES = ['text/html', 'application/xhtml+xml', 'image/svg+xml'];

function isSafeProxyAssetContentType(rawContentType: string | null): boolean {
  const base = (rawContentType || '').split(';')[0].trim().toLowerCase();
  if (!base) return true;
  return !DISALLOWED_PROXY_MIME_PREFIXES.some((blocked) => base === blocked || base.startsWith(blocked));
}

async function readResponseBufferCapped(
  upstreamRes: globalThis.Response,
  maxBytes: number,
): Promise<{ ok: true; buffer: Buffer } | { ok: false; statusCode: number }> {
  const declared = Number(upstreamRes.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    await upstreamRes.body?.cancel().catch(() => {});
    return { ok: false, statusCode: 413 };
  }
  const reader = upstreamRes.body?.getReader();
  if (!reader) {
    const arr = await upstreamRes.arrayBuffer();
    if (arr.byteLength > maxBytes) return { ok: false, statusCode: 413 };
    return { ok: true, buffer: Buffer.from(arr) };
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, statusCode: 413 };
    }
    chunks.push(value);
  }
  return { ok: true, buffer: Buffer.concat(chunks) };
}

const LIVEPIX_EMBED_CSP = [
  "default-src 'self' https://*.livepix.gg",
  "script-src 'self' 'unsafe-inline' https://*.livepix.gg",
  "style-src 'self' 'unsafe-inline' https://*.livepix.gg",
  "connect-src 'self' https://*.livepix.gg wss://*.livepix.gg",
  "img-src 'self' data: https://*.livepix.gg https:",
  "font-src 'self' data: https://*.livepix.gg https:",
  "media-src 'self' data: blob: https://*.livepix.gg https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

function setBoundedHtmlCache(key: string, entry: { html: string; expiresAt: number }): void {
  if (htmlShellCache.size >= MAX_HTML_CACHE_ENTRIES && !htmlShellCache.has(key)) {
    const oldestKey = htmlShellCache.keys().next().value;
    if (oldestKey !== undefined) {
      htmlShellCache.delete(oldestKey);
    }
  }
  htmlShellCache.set(key, entry);
}

function setBoundedCache(key: string, entry: CachedBufferEntry): void {
  if (staticAssetCache.size >= MAX_STATIC_CACHE_ENTRIES && !staticAssetCache.has(key)) {
    const oldestKey = staticAssetCache.keys().next().value;
    if (oldestKey !== undefined) {
      staticAssetCache.delete(oldestKey);
    }
  }
  staticAssetCache.set(key, entry);
}

/**
 * Generates the client-side 4-layer currency symbol detector & remover script
 * injected into `/embed/:widgetId` when `hideCurrency=1` is enabled.
 */
export function buildLivePixCurrencyScrubberScript(hideCurrency: boolean): string {
  return `<script>
(function() {
  var HIDE_CURRENCY = ${hideCurrency ? 'true' : 'false'};
  window.__LEVELUP_HIDE_CURRENCY__ = HIDE_CURRENCY;

  function rewriteLivePixUpstreamUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return rawUrl;
    if (rawUrl.indexOf('https://webservice.livepix.gg/') === 0) {
      return '/api/livepix/webservice/' + rawUrl.slice('https://webservice.livepix.gg/'.length);
    }
    if (rawUrl.indexOf('https://widget-assets.livepix.gg/') === 0) {
      return '/api/livepix/widget-assets/' + rawUrl.slice('https://widget-assets.livepix.gg/'.length);
    }
    if (rawUrl.indexOf('https://buzzer.livepix.gg/') === 0) {
      return '/api/livepix/buzzer/' + rawUrl.slice('https://buzzer.livepix.gg/'.length);
    }
    if (rawUrl.indexOf('https://esm.livepix.gg/') === 0) {
      return '/api/livepix/esm/' + rawUrl.slice('https://esm.livepix.gg/'.length);
    }
    return rawUrl;
  }

  // Intercept fetch & XHR so cross-origin widget API calls route cleanly through same-origin proxy
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(input, init) {
      if (typeof input === 'string') {
        input = rewriteLivePixUpstreamUrl(input);
      } else if (input && typeof input === 'object' && typeof input.url === 'string') {
        var rewritten = rewriteLivePixUpstreamUrl(input.url);
        if (rewritten !== input.url) {
          input = new Request(rewritten, input);
        }
      }
      return origFetch.call(this, input, init);
    };
  }

  var origXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof url === 'string') {
      args[1] = rewriteLivePixUpstreamUrl(url);
    }
    return origXhrOpen.apply(this, args);
  };

  if (!HIDE_CURRENCY) return;

  var STANDALONE_CURRENCY_RE = /^\\s*(?:R\\$|US\\$|CA\\$|A\\$|NZ\\$|HK\\$|MX\\$|ARS\\$|CLP\\$|\\$|€|£|¥|₿|¢|BRL)\\s*$/i;
  var COMPOUND_CURRENCY_RE = /(^|[\\s(+-])(?:R\\$|US\\$|CA\\$|A\\$|NZ\\$|HK\\$|MX\\$|ARS\\$|CLP\\$)[\\s\\u00A0]*/gi;
  var SYMBOL_BEFORE_DIGIT_RE = /(^|[\\s(+-])[€£¥₿¢$][\\s\\u00A0]*(?=\\d)/g;
  var SYMBOL_AFTER_DIGIT_RE = /(?<=\\d)[\\s\\u00A0]*[€£¥₿¢$](?=$|[\\s),.:;!])/g;
  var ISO_BEFORE_DIGIT_RE = /(^|[\\s(+-])(?:BRL|USD|EUR)[\\s\\u00A0]+(?=\\d)/gi;
  var ISO_AFTER_DIGIT_RE = /(?<=\\d)[\\s\\u00A0]+(?:BRL|USD|EUR)(?=$|[\\s),.:;!])/gi;

  function hasCurrencySymbol(str) {
    if (typeof str !== 'string' || !str) return false;
    if (/^https?:\\/\\//i.test(str)) return false;
    return (
      STANDALONE_CURRENCY_RE.test(str) ||
      /(?:^|[\\s(+-])(?:R\\$|US\\$|CA\\$|A\\$|NZ\\$|HK\\$|MX\\$|ARS\\$|CLP\\$)/i.test(str) ||
      /[€£¥₿¢]/.test(str) ||
      /(?:^|[\\s(+-])\\$\\s*(?=\\d)/.test(str) ||
      /(?<=\\d)\\s*\\$(?=$|[\\s),.:;!])/.test(str) ||
      /(?:^|[\\s(+-])(?:BRL|USD|EUR)\\s+(?=\\d)/i.test(str) ||
      /(?<=\\d)\\s+(?:BRL|USD|EUR)(?=$|[\\s),.:;!])/i.test(str)
    );
  }

  function stripCurrency(str) {
    if (typeof str !== 'string' || !str) return str;
    if (/^https?:\\/\\//i.test(str)) return str;
    if (STANDALONE_CURRENCY_RE.test(str)) return '';
    var out = str
      .replace(COMPOUND_CURRENCY_RE, '$1')
      .replace(SYMBOL_BEFORE_DIGIT_RE, '$1')
      .replace(SYMBOL_AFTER_DIGIT_RE, '')
      .replace(ISO_BEFORE_DIGIT_RE, '$1')
      .replace(ISO_AFTER_DIGIT_RE, '');
    return out.replace(/ {2,}/g, ' ');
  }

  function sanitizePayloadValue(val, key) {
    if (val === null || val === undefined) return val;
    if (typeof val === 'string') {
      if (key === 'currencySymbol' || key === 'symbol' || key === 'currencyPrefix') return '';
      return hasCurrencySymbol(val) ? stripCurrency(val).trim() : val;
    }
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) {
        val[i] = sanitizePayloadValue(val[i], '');
      }
      return val;
    }
    if (typeof val === 'object') {
      var keys = Object.keys(val);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        val[k] = sanitizePayloadValue(val[k], k);
      }
      return val;
    }
    return val;
  }

  // Layer 1: JSON.parse interceptor (covers fetch JSON + LivePix PubSub WebSocket packets)
  var origJsonParse = JSON.parse;
  JSON.parse = function(text, reviver) {
    var parsed = origJsonParse.call(JSON, text, reviver);
    try {
      return sanitizePayloadValue(parsed, '');
    } catch (e) {
      return parsed;
    }
  };

  // Layer 2: Intl.NumberFormat & Number.prototype.toLocaleString currency stripper
  if (typeof Intl !== 'undefined' && Intl.NumberFormat) {
    var formatDesc = Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, 'format');
    if (formatDesc && typeof formatDesc.get === 'function') {
      var origFormatGetter = formatDesc.get;
      Object.defineProperty(Intl.NumberFormat.prototype, 'format', {
        configurable: true,
        get: function() {
          var bound = origFormatGetter.call(this);
          return function(num) {
            var res = bound(num);
            return typeof res === 'string' && hasCurrencySymbol(res) ? stripCurrency(res).trim() : res;
          };
        }
      });
    }
  }
  var origToLocaleString = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function() {
    var res = origToLocaleString.apply(this, arguments);
    return typeof res === 'string' && hasCurrencySymbol(res) ? stripCurrency(res).trim() : res;
  };

  // Layer 3: Real-time DOM Text Node & MutationObserver Scrubber
  function scrubTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var parent = node.parentNode;
    if (parent && (parent.nodeName === 'SCRIPT' || parent.nodeName === 'STYLE' || parent.nodeName === 'NOSCRIPT')) {
      return;
    }
    var val = node.nodeValue;
    if (typeof val === 'string' && hasCurrencySymbol(val)) {
      var cleaned = stripCurrency(val);
      if (cleaned !== val) {
        node.nodeValue = cleaned;
      }
    }
  }

  function scrubSubtree(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      scrubTextNode(root);
      return;
    }
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var current = walker.nextNode();
    while (current) {
      scrubTextNode(current);
      current = walker.nextNode();
    }
  }

  var observer = new MutationObserver(function(mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var m = mutations[i];
      if (m.type === 'characterData') {
        scrubTextNode(m.target);
      } else if (m.type === 'childList' && m.addedNodes) {
        for (var j = 0; j < m.addedNodes.length; j++) {
          scrubSubtree(m.addedNodes[j]);
        }
      }
    }
  });

  function startObserving() {
    var target = document.documentElement || document.body;
    if (!target) return;
    scrubSubtree(target);
    observer.observe(target, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  } else {
    startObserving();
  }

  // Layer 4: Canvas fillText / strokeText interceptor
  if (typeof CanvasRenderingContext2D !== 'undefined') {
    var origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof text === 'string' && hasCurrencySymbol(text)) {
        args[0] = stripCurrency(text);
      }
      return origFillText.apply(this, args);
    };
    var origStrokeText = CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.strokeText = function(text) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof text === 'string' && hasCurrencySymbol(text)) {
        args[0] = stripCurrency(text);
      }
      return origStrokeText.apply(this, args);
    };
  }
})();
</script>`;
}

function buildDemoLivePixWidgetHtml(widgetId: string, hideCurrency: boolean): string {
  const isGoal = widgetId === 'preview-goal';
  const isQr = widgetId === 'preview-qr';
  const scrubber = buildLivePixCurrencyScrubberScript(hideCurrency);
  const rawTitle = isQr ? 'QR Code LivePix' : isGoal ? 'Meta da Live' : 'Novo LivePix!';
  const rawValue = isQr ? 'Escaneie para enviar' : isGoal ? 'R$ 250,00 / R$ 1.000,00' : 'R$ 25,00';
  const rawSubtitle = isQr
    ? 'LivePix instantâneo na tela'
    : isGoal
      ? '25% concluído'
      : '@espectador enviou R$ 25,00: Bora subir a torre!';
  const initialValue = hideCurrency ? stripLivePixCurrencySymbols(rawValue, true) : rawValue;
  const initialSubtitle = hideCurrency
    ? stripLivePixCurrencySymbols(rawSubtitle, true)
    : rawSubtitle;
  const borderColor = isQr
    ? 'rgba(56, 189, 248, 0.5)'
    : isGoal
      ? 'rgba(167, 139, 250, 0.5)'
      : 'rgba(16, 185, 129, 0.5)';
  const titleColor = isQr ? '#7dd3fc' : isGoal ? '#c4b5fd' : '#6ee7b7';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LivePix Widget Preview</title>
    ${scrubber}
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        font-family: system-ui, -apple-system, sans-serif;
        color: #fff;
        overflow: hidden;
      }
      .card {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        padding: 10px 14px;
        border-radius: 12px;
        background: rgba(10, 15, 29, 0.9);
        border: 1px solid ${borderColor};
        text-align: center;
      }
      .title { font-size: 12px; font-weight: 800; color: ${titleColor}; }
      .amount { font-size: 18px; font-weight: 900; margin-top: 2px; }
      .sub { font-size: 11px; color: #cbd5e1; margin-top: 2px; }
    </style>
  </head>
  <body>
    <div id="app">
      <div class="card" data-testid="livepix-embed-demo-card">
        <div class="title">${rawTitle}</div>
        <div class="amount" data-testid="livepix-embed-amount">${initialValue}</div>
        <div class="sub" data-testid="livepix-embed-subtitle">${initialSubtitle}</div>
      </div>
    </div>
  </body>
</html>`;
}

export function registerLivePixCurrencyEmbedRoutes(app: Express): void {
  // 1. Same-origin LivePix embed HTML wrapper with 4-layer currency symbol scrubber
  app.get('/embed/:widgetId', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLivePixProxyRateLimit(ip)) {
      res.status(429).type('text/plain').send('Rate limit exceeded');
      return;
    }
    const widgetId = String(req.params.widgetId || '').trim();
    if (!WIDGET_ID_REGEX.test(widgetId)) {
      res.status(400).type('text/plain').send('Invalid LivePix widget ID');
      return;
    }

    const hideCurrency = req.query.hideCurrency !== '0' && req.query.hideCurrency !== 'false';

    if (widgetId === 'preview-alert' || widgetId === 'preview-goal' || widgetId === 'preview-qr') {
      res
        .status(200)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader('Cache-Control', 'no-store')
        .send(buildDemoLivePixWidgetHtml(widgetId, hideCurrency));
      return;
    }

    try {
      const now = Date.now();
      let upstreamHtml = '';
      const cached = htmlShellCache.get(widgetId);
      if (cached && cached.expiresAt > now) {
        upstreamHtml = cached.html;
      } else {
        const upstreamRes = await fetch(
          `https://widget.livepix.gg/embed/${encodeURIComponent(widgetId)}`,
          {
            headers: {
              Accept: 'text/html,application/xhtml+xml',
              'User-Agent': 'LevelUpLive-WidgetEmbed/1.0',
            },
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
          },
        );
        if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
          await upstreamRes.body?.cancel().catch(() => {});
          res.status(502).type('text/plain').send('Upstream redirect rejected');
          return;
        }
        if (!upstreamRes.ok) {
          await upstreamRes.body?.cancel().catch(() => {});
          res.status(upstreamRes.status).type('text/plain').send('Upstream LivePix widget error');
          return;
        }
        const readRes = await readResponseBufferCapped(upstreamRes, MAX_HTML_UPSTREAM_BYTES);
        if (!readRes.ok) {
          res.status(readRes.statusCode).type('text/plain').send('Upstream LivePix HTML exceeds size limit');
          return;
        }
        upstreamHtml = readRes.buffer.toString('utf8');
        setBoundedHtmlCache(widgetId, {
          html: upstreamHtml,
          expiresAt: now + HTML_CACHE_TTL_MS,
        });
      }

      const scrubberScript = buildLivePixCurrencyScrubberScript(hideCurrency);

      // Rewrite relative /assets/ references to our cached asset route
      const rewrittenHtml = upstreamHtml
        .replace(/(src|href)="\/assets\//g, '$1="/api/livepix/widget-asset/')
        .replace(/href="\/favicon\.ico"/g, 'href="https://widget.livepix.gg/favicon.ico"')
        .replace('<head>', `<head>\n    ${scrubberScript}`);

      res
        .status(200)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader('Content-Security-Policy', LIVEPIX_EMBED_CSP)
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'private, max-age=60')
        .send(rewrittenHtml);
    } catch {
      // Fallback: redirect to official embed URL if upstream fetch ever times out
      res.redirect(302, `https://widget.livepix.gg/embed/${encodeURIComponent(widgetId)}`);
    }
  });

  // 2. Cached static assets from widget.livepix.gg/assets/:filename with upstream URL rewriting
  app.get('/api/livepix/widget-asset/:filename', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLivePixProxyRateLimit(ip)) {
      res.status(429).end();
      return;
    }
    const filename = String(req.params.filename || '').trim();
    if (!ASSET_FILENAME_REGEX.test(filename)) {
      res.status(400).end();
      return;
    }

    const cacheKey = `widget-asset:${filename}`;
    const now = Date.now();
    const cached = staticAssetCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res
        .status(200)
        .setHeader('Content-Type', cached.contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        .send(cached.body);
      return;
    }

    try {
      const upstreamRes = await fetch(`https://widget.livepix.gg/assets/${filename}`, {
        headers: {
          Origin: 'https://widget.livepix.gg',
          Referer: 'https://widget.livepix.gg/',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });
      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(502).end();
        return;
      }
      if (!upstreamRes.ok) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(upstreamRes.status).end();
        return;
      }

      const rawCt = upstreamRes.headers.get('content-type');
      if (!isSafeProxyAssetContentType(rawCt)) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(415).end();
        return;
      }

      const contentType =
        rawCt ||
        (filename.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8');

      const readRes = await readResponseBufferCapped(upstreamRes, MAX_STATIC_ASSET_BYTES);
      if (!readRes.ok) {
        res.status(readRes.statusCode).end();
        return;
      }

      let bodyBuffer: Buffer;
      if (filename.endsWith('.js') || filename.endsWith('.mjs')) {
        const text = readRes.buffer.toString('utf8');
        const rewritten = text
          .replace(/https:\/\/esm\.livepix\.gg/g, '/api/livepix/esm')
          .replace(/https:\/\/webservice\.livepix\.gg/g, '/api/livepix/webservice')
          .replace(/https:\/\/widget-assets\.livepix\.gg/g, '/api/livepix/widget-assets')
          .replace(/https:\/\/buzzer\.livepix\.gg/g, '/api/livepix/buzzer');
        bodyBuffer = Buffer.from(rewritten, 'utf8');
      } else {
        bodyBuffer = readRes.buffer;
      }

      setBoundedCache(cacheKey, {
        body: bodyBuffer,
        contentType,
        expiresAt: now + STATIC_ASSET_TTL_MS,
      });

      res
        .status(200)
        .setHeader('Content-Type', contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        .send(bodyBuffer);
    } catch {
      res.status(502).end();
    }
  });

  // 3. Cached ESM modules from esm.livepix.gg (react@18.0.0/react.mjs, react-dom.mjs, etc.)
  app.get('/api/livepix/esm/*', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLivePixProxyRateLimit(ip)) {
      res.status(429).end();
      return;
    }
    const subPath = String((req.params as Record<string, string>)[0] || '').replace(/^\/+/, '');
    if (!subPath || subPath.includes('..') || !/^[a-zA-Z0-9@._/-]+$/.test(subPath)) {
      res.status(400).end();
      return;
    }

    const cacheKey = `esm:${subPath}`;
    const now = Date.now();
    const cached = staticAssetCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res
        .status(200)
        .setHeader('Content-Type', cached.contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        .send(cached.body);
      return;
    }

    try {
      const upstreamRes = await fetch(`https://esm.livepix.gg/${subPath}`, {
        headers: {
          Origin: 'https://widget.livepix.gg',
          Referer: 'https://widget.livepix.gg/',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });
      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(502).end();
        return;
      }
      if (!upstreamRes.ok) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(upstreamRes.status).end();
        return;
      }

      const rawCt = upstreamRes.headers.get('content-type');
      if (!isSafeProxyAssetContentType(rawCt)) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(415).end();
        return;
      }

      const contentType = rawCt || 'application/javascript; charset=utf-8';
      const readRes = await readResponseBufferCapped(upstreamRes, MAX_STATIC_ASSET_BYTES);
      if (!readRes.ok) {
        res.status(readRes.statusCode).end();
        return;
      }
      const bodyBuffer = readRes.buffer;
      setBoundedCache(cacheKey, {
        body: bodyBuffer,
        contentType,
        expiresAt: now + STATIC_ASSET_TTL_MS,
      });

      res
        .status(200)
        .setHeader('Content-Type', contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        .send(bodyBuffer);
    } catch {
      res.status(502).end();
    }
  });

  // 4. Cached template assets from widget-assets.livepix.gg (templates/.../package.json, widget.js, etc.)
  app.get('/api/livepix/widget-assets/*', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLivePixProxyRateLimit(ip)) {
      res.status(429).end();
      return;
    }
    const subPath = String((req.params as Record<string, string>)[0] || '').replace(/^\/+/, '');
    if (!subPath || subPath.includes('..') || !/^[a-zA-Z0-9@._/-]+$/.test(subPath)) {
      res.status(400).end();
      return;
    }

    const cacheKey = `tpl:${subPath}`;
    const now = Date.now();
    const cached = staticAssetCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res
        .status(200)
        .setHeader('Content-Type', cached.contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=604800, immutable')
        .send(cached.body);
      return;
    }

    try {
      const upstreamRes = await fetch(`https://widget-assets.livepix.gg/${subPath}`, {
        headers: {
          Origin: 'https://widget.livepix.gg',
          Referer: 'https://widget.livepix.gg/',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });
      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(502).end();
        return;
      }
      if (!upstreamRes.ok) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(upstreamRes.status).end();
        return;
      }

      const rawCt = upstreamRes.headers.get('content-type');
      if (!isSafeProxyAssetContentType(rawCt)) {
        await upstreamRes.body?.cancel().catch(() => {});
        res.status(415).end();
        return;
      }

      const contentType = rawCt || 'application/javascript; charset=utf-8';
      const readRes = await readResponseBufferCapped(upstreamRes, MAX_STATIC_ASSET_BYTES);
      if (!readRes.ok) {
        res.status(readRes.statusCode).end();
        return;
      }
      const bodyBuffer = readRes.buffer;
      setBoundedCache(cacheKey, {
        body: bodyBuffer,
        contentType,
        expiresAt: now + STATIC_ASSET_TTL_MS,
      });

      res
        .status(200)
        .setHeader('Content-Type', contentType)
        .setHeader('Content-Security-Policy', 'sandbox')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Cache-Control', 'public, max-age=604800, immutable')
        .send(bodyBuffer);
    } catch {
      res.status(502).end();
    }
  });

  // 5. Read-only JSON API passthrough for webservice.livepix.gg & buzzer.livepix.gg with server-side currency stripping
  const MAX_UPSTREAM_PASSTHROUGH_BYTES = 2 * 1024 * 1024;
  const ALLOWED_PASSTHROUGH_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
  const LIVEPIX_API_SHORT_CACHE_TTL_MS = 4_000;
  const livepixApiShortCache = new Map<
    string,
    { status: number; contentType: string; jsonPayload?: unknown; rawBuf?: Buffer; expiresAt: number }
  >();

  const handleUpstreamApiPassthrough = (upstreamBase: string) => {
    return async (req: Request, res: Response) => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkLivePixProxyRateLimit(ip)) {
        res.status(429).json({ ok: false, error: 'Limite temporário do proxy LivePix atingido.' });
        return;
      }
      const method = req.method.toUpperCase();
      if (!ALLOWED_PASSTHROUGH_METHODS.has(method)) {
        res.setHeader('Allow', 'GET, HEAD, OPTIONS');
        res.status(405).json({ ok: false, error: 'Método não permitido no proxy LivePix.' });
        return;
      }
      if (method === 'OPTIONS') {
        res.setHeader('Allow', 'GET, HEAD, OPTIONS');
        res.status(204).end();
        return;
      }

      const subPath = String((req.params as Record<string, string>)[0] || '').replace(/^\/+/, '');
      if (!subPath || subPath.includes('..') || !/^[a-zA-Z0-9@._/-]+$/.test(subPath)) {
        res.status(400).end();
        return;
      }

      const queryIndex = req.originalUrl.indexOf('?');
      const querySuffix = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
      const targetUrl = `${upstreamBase}/${subPath}${querySuffix}`;

      const now = Date.now();
      if (method === 'GET') {
        const hit = livepixApiShortCache.get(targetUrl);
        if (hit && hit.expiresAt > now) {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'private, max-age=4');
          res.status(hit.status).setHeader('Content-Type', hit.contentType);
          if (hit.jsonPayload !== undefined) {
            res.json(hit.jsonPayload);
          } else {
            res.send(hit.rawBuf ?? Buffer.alloc(0));
          }
          return;
        }
      }

      try {
        // Never forward local app Authorization or Cookie headers to third-party upstream domains
        const headers: Record<string, string> = {
          Origin: 'https://widget.livepix.gg',
          Referer: 'https://widget.livepix.gg/',
          Accept: typeof req.headers.accept === 'string' ? req.headers.accept : 'application/json, */*',
        };

        const upstreamRes = await fetch(targetUrl, {
          method,
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });

        if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
          await upstreamRes.body?.cancel().catch(() => {});
          res.status(502).json({ ok: false, error: 'Upstream redirect rejected.' });
          return;
        }

        const rawContentType = upstreamRes.headers.get('content-type');
        if (!isSafeProxyAssetContentType(rawContentType)) {
          await upstreamRes.body?.cancel().catch(() => {});
          res.status(415).json({ ok: false, error: 'Tipo de conteúdo upstream não permitido.' });
          return;
        }

        const contentType = rawContentType || 'application/json';
        const readRes = await readResponseBufferCapped(upstreamRes, MAX_UPSTREAM_PASSTHROUGH_BYTES);
        if (!readRes.ok) {
          res.status(readRes.statusCode).json({ ok: false, error: 'Payload excede o limite permitido.' });
          return;
        }
        const buf = readRes.buffer;

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', 'sandbox');
        res.status(upstreamRes.status).setHeader('Content-Type', contentType);

        if (contentType.includes('application/json')) {
          const rawJson = JSON.parse(buf.toString('utf8'));
          const sanitized = sanitizeLivePixPayloadCurrency(rawJson, true);
          if (method === 'GET' && upstreamRes.status === 200) {
            if (livepixApiShortCache.size >= 64) {
              const oldest = livepixApiShortCache.keys().next().value;
              if (oldest) livepixApiShortCache.delete(oldest);
            }
            livepixApiShortCache.set(targetUrl, {
              status: upstreamRes.status,
              contentType,
              jsonPayload: sanitized,
              expiresAt: now + LIVEPIX_API_SHORT_CACHE_TTL_MS,
            });
            res.setHeader('Cache-Control', 'private, max-age=4');
          }
          res.json(sanitized);
          return;
        }

        if (method === 'GET' && upstreamRes.status === 200) {
          if (livepixApiShortCache.size >= 64) {
            const oldest = livepixApiShortCache.keys().next().value;
            if (oldest) livepixApiShortCache.delete(oldest);
          }
          livepixApiShortCache.set(targetUrl, {
            status: upstreamRes.status,
            contentType,
            rawBuf: buf,
            expiresAt: now + LIVEPIX_API_SHORT_CACHE_TTL_MS,
          });
          res.setHeader('Cache-Control', 'private, max-age=4');
        }
        res.send(buf);
      } catch {
        res.status(502).json({ ok: false, error: 'Upstream LivePix API unavailable' });
      }
    };
  };

  app.all('/api/livepix/webservice/*', handleUpstreamApiPassthrough('https://webservice.livepix.gg'));
  app.all('/api/livepix/buzzer/*', handleUpstreamApiPassthrough('https://buzzer.livepix.gg'));
}
