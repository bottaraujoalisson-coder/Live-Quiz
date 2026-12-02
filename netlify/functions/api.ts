import type { AddressInfo } from 'node:net';
import { createServerRuntime } from '../../server.ts';

type ExpressRuntime = Awaited<ReturnType<typeof createServerRuntime>>;

let runtimePromise: Promise<{ runtime: ExpressRuntime; baseUrl: string }> | null = null;

function ensureRuntime(): Promise<{ runtime: ExpressRuntime; baseUrl: string }> {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const runtime = await createServerRuntime({
        skipFrontend: true,
        skipDatabaseHydration: false,
      });
      await new Promise<void>((resolve, reject) => {
        runtime.server.once('error', reject);
        runtime.server.listen(0, '127.0.0.1', () => {
          runtime.server.off('error', reject);
          resolve();
        });
      });
      const address = runtime.server.address() as AddressInfo | null;
      const port = address?.port;
      if (!port) {
        throw new Error('Failed to bind internal Express bridge port.');
      }
      return { runtime, baseUrl: `http://127.0.0.1:${port}` };
    })().catch((err) => {
      runtimePromise = null;
      throw err;
    });
  }
  return runtimePromise;
}

function normalizeApiPathname(req: Request, url: URL): string {
  const originalPath =
    req.headers.get('x-nf-original-pathname') ||
    req.headers.get('x-original-url') ||
    url.pathname;
  let cleaned = originalPath.trim();
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    try {
      cleaned = new URL(cleaned).pathname;
    } catch {
      cleaned = url.pathname;
    }
  }
  cleaned = cleaned.replace(/^\/\.netlify\/functions\/api/, '/api');
  if (!cleaned.startsWith('/api')) {
    cleaned = `/api${cleaned.startsWith('/') ? '' : '/'}${cleaned}`;
  }
  if (cleaned.length > 4 && cleaned.endsWith('/')) {
    cleaned = cleaned.slice(0, -1);
  }
  return cleaned;
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = normalizeApiPathname(req, url);
  const { baseUrl } = await ensureRuntime();

  const targetUrl = `${baseUrl}${pathname}${url.search}`;
  const forwardHeaders = new Headers();
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === 'host' || lower === 'content-length' || lower === 'connection') {
      return;
    }
    forwardHeaders.set(key, value);
  });
  if (!forwardHeaders.has('x-forwarded-proto')) {
    forwardHeaders.set('x-forwarded-proto', url.protocol.replace(':', '') || 'https');
  }
  if (!forwardHeaders.has('x-forwarded-host') && url.host) {
    forwardHeaders.set('x-forwarded-host', url.host);
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const upstream = await fetch(targetUrl, {
    method,
    headers: forwardHeaders,
    body,
    redirect: 'manual',
  });

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === 'transfer-encoding' || lower === 'connection') {
      return;
    }
    if (lower === 'set-cookie') {
      responseHeaders.append(key, value);
    } else {
      responseHeaders.set(key, value);
    }
  });

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export const config = {
  path: ['/api/*', '/.netlify/functions/api', '/.netlify/functions/api/*'],
};
