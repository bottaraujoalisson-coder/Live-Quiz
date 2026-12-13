import {
  PUBLIC_SEO_ROUTES,
  buildRouteStructuredData,
  type PublicSeoRoutePath,
} from './publicRoutes';

export const DEFAULT_INDEX_ROBOTS = 'index, follow, max-image-preview:large';
export const NOINDEX_ROBOTS = 'noindex, nofollow';

export interface ApplySeoHeadOptions {
  title: string;
  description?: string;
  canonicalUrl?: string;
  robots?: string;
  structuredData?: Record<string, unknown>[];
}

function upsertMeta(attrName: 'name' | 'property', attrValue: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function syncStructuredData(schemas: Record<string, unknown>[]): void {
  if (typeof document === 'undefined') return;
  const existing = document.querySelectorAll('script[type="application/ld+json"]');
  existing.forEach((node) => node.remove());
  for (const schema of schemas) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  }
}

export function applySeoHead(options: ApplySeoHeadOptions): void {
  if (typeof document === 'undefined') return;

  document.title = options.title;

  if (options.description) {
    upsertMeta('name', 'description', options.description);
    upsertMeta('property', 'og:description', options.description);
    upsertMeta('name', 'twitter:description', options.description);
  }

  upsertMeta('property', 'og:title', options.title);
  upsertMeta('name', 'twitter:title', options.title);

  if (options.canonicalUrl) {
    upsertCanonical(options.canonicalUrl);
    upsertMeta('property', 'og:url', options.canonicalUrl);
  }

  if (options.robots) {
    upsertMeta('name', 'robots', options.robots);
  }

  if (options.structuredData) {
    syncStructuredData(options.structuredData);
  }
}

export const ADSENSE_SCRIPT_URL =
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2625269627016217';

export function ensurePublicAdSenseLoaded(): boolean {
  if (typeof document === 'undefined' || !document.head) return false;
  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${ADSENSE_SCRIPT_URL}"]`,
  );
  if (existing) return true;
  const script = document.createElement('script');
  script.async = true;
  script.src = ADSENSE_SCRIPT_URL;
  script.crossOrigin = 'anonymous';
  document.head.appendChild(script);
  return true;
}

export function applyPublicRouteSeo(routePath: PublicSeoRoutePath): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const origin = window.location.origin;
  const config = PUBLIC_SEO_ROUTES[routePath];
  const canonicalUrl = routePath === '/' ? `${origin}/` : `${origin}${routePath}`;
  applySeoHead({
    title: config.title,
    description: config.description,
    canonicalUrl,
    robots: DEFAULT_INDEX_ROBOTS,
    structuredData: buildRouteStructuredData(routePath, origin),
  });
  ensurePublicAdSenseLoaded();
}

export function applyNoIndexSeo(options: {
  title: string;
  description?: string;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  applySeoHead({
    title: options.title,
    description: options.description,
    canonicalUrl: `${window.location.origin}/`,
    robots: NOINDEX_ROBOTS,
    structuredData: [],
  });
}
