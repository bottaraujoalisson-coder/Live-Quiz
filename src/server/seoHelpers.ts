import {
  DEDICATED_GUIDE_PATHS,
  KNOWN_PUBLIC_SEO_PATHS,
  buildRouteStructuredData,
  getPublicSeoRouteConfig,
  isKnownPublicSeoPath,
  resolveDirectAuthRoute,
  type PublicSeoRouteConfig,
} from '../seo/publicRoutes.ts';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function normalizeOrigin(origin: string): string {
  const cleaned = origin.trim().replace(/\/+$/, '');
  if (!cleaned || /[\r\n\0]/.test(cleaned)) return 'https://leveluplive.com.br';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'https://leveluplive.com.br';
    }
    if (/^(www\.)?leveluplive\.com\.br$/i.test(parsed.hostname)) {
      return 'https://leveluplive.com.br';
    }
    return parsed.origin;
  } catch {
    return 'https://leveluplive.com.br';
  }
}

export function isCaptureRoutePath(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  return (
    clean === '/live-capture' ||
    clean.startsWith('/live-capture/') ||
    clean === '/live' ||
    clean.startsWith('/live/')
  );
}

/**
 * Classifies an HTML page request so Express returns accurate HTTP status codes
 * (true HTTP 404 on unknown routes instead of Soft 404s, HTTP 200 on known SPA routes).
 */
export function resolveHtmlRouteStatus(pathname: string): {
  statusCode: 200 | 404;
  kind: 'public-seo' | 'auth' | 'capture' | 'not-found';
} {
  if (isKnownPublicSeoPath(pathname)) {
    return { statusCode: 200, kind: 'public-seo' };
  }
  if (resolveDirectAuthRoute(pathname) !== null) {
    return { statusCode: 200, kind: 'auth' };
  }
  if (isCaptureRoutePath(pathname)) {
    return { statusCode: 200, kind: 'capture' };
  }
  return { statusCode: 404, kind: 'not-found' };
}

/**
 * Returns the canonical redirect path (301) if a public SEO or legal URL has a trailing slash
 * or uppercase characters, or null if the path is already canonical.
 */
export function resolveCanonicalRedirectPath(pathname: string): string | null {
  if (!pathname || pathname === '/') return null;
  const trimmed = pathname.replace(/\/+$/, '');
  const lowered = trimmed.toLowerCase();

  // Canonicalize legal aliases & uppercase/trailing-slash variants
  if (lowered === '/termos' || (lowered === '/terms' && pathname !== '/terms')) {
    return '/terms';
  }
  if (lowered === '/privacidade' || (lowered === '/privacy' && pathname !== '/privacy')) {
    return '/privacy';
  }

  if (isKnownPublicSeoPath(lowered) && pathname !== lowered) {
    return lowered;
  }

  return null;
}

export function buildRobotsTxt(origin: string): string {
  const safeOrigin = normalizeOrigin(origin);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /planos',
    ...DEDICATED_GUIDE_PATHS.map((guidePath) => `Allow: ${guidePath}`),
    'Allow: /terms',
    'Allow: /privacy',
    'Disallow: /api/',
    'Disallow: /auth/',
    'Disallow: /embed/',
    'Disallow: /live-capture',
    'Disallow: /live/',
    'Disallow: /login',
    'Disallow: /entrar',
    'Disallow: /register',
    'Disallow: /cadastro',
    '',
    `Sitemap: ${safeOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(
  origin: string,
  lastmod = new Date().toISOString().slice(0, 10),
): string {
  const safeOrigin = normalizeOrigin(origin);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(lastmod)
    ? lastmod
    : new Date().toISOString().slice(0, 10);

  const entries: Array<{ path: string; changefreq: string; priority: string }> = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/planos', changefreq: 'weekly', priority: '0.9' },
    { path: '/batle-tik-tok', changefreq: 'weekly', priority: '0.9' },
    { path: '/furia-na-granja', changefreq: 'weekly', priority: '0.9' },
    { path: '/torre-da-comunidade', changefreq: 'weekly', priority: '0.9' },
    { path: '/torre-espiral-3d', changefreq: 'weekly', priority: '0.9' },
    { path: '/como-usar-na-live', changefreq: 'weekly', priority: '0.8' },
    { path: '/terms', changefreq: 'monthly', priority: '0.3' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
  ];

  const urls = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(`${safeOrigin}${entry.path}`)}</loc>
    <lastmod>${escapeXml(safeDate)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function buildRouteNoscriptHtml(cfg: PublicSeoRouteConfig): string {
  const navLinks = KNOWN_PUBLIC_SEO_PATHS.map((p) => {
    const item = getPublicSeoRouteConfig(p);
    return `<li><a href="${escapeHtmlAttr(p)}" style="color: #00d8ff;">${escapeHtmlText(item.navLabel)}</a></li>`;
  }).join('');

  const stepsHtml =
    cfg.steps.length > 0
      ? `<section><h2>Como funciona</h2><ol>${cfg.steps
          .map(
            (s) =>
              `<li><h3>${escapeHtmlText(s.title)}</h3><p>${escapeHtmlText(s.description)}</p></li>`,
          )
          .join('')}</ol></section>`
      : '';

  const faqHtml =
    cfg.faqs.length > 0
      ? `<section><h2>Perguntas frequentes</h2>${cfg.faqs
          .map(
            (f) =>
              `<h3>${escapeHtmlText(f.question)}</h3><p>${escapeHtmlText(f.answer)}</p>`,
          )
          .join('')}</section>`
      : '';

  return `<noscript>
      <main style="max-width: 780px; margin: 40px auto; padding: 24px; font-family: sans-serif; color: #f8fafc;">
        <h1>${escapeHtmlText(cfg.h1)}</h1>
        <p>${escapeHtmlText(cfg.lead)}</p>
        ${stepsHtml}
        ${faqHtml}
        <nav aria-label="Páginas da Level Up Live">
          <ul>${navLinks}<li><a href="/terms" style="color: #00d8ff;">Termos de Serviço</a></li><li><a href="/privacy" style="color: #00d8ff;">Política de Privacidade</a></li></ul>
        </nav>
      </main>
    </noscript>`;
}

export function injectSeoMetadataIntoHtml(
  html: string,
  pathname: string,
  origin: string,
): string {
  const safeOrigin = normalizeOrigin(origin);
  const routeInfo = resolveHtmlRouteStatus(pathname);
  const isIndexablePublicRoute = routeInfo.kind === 'public-seo';
  const cfg = getPublicSeoRouteConfig(pathname);

  let title = cfg.title;
  let description = cfg.description;
  let canonicalUrl: string | null =
    cfg.path === '/' ? `${safeOrigin}/` : `${safeOrigin}${cfg.path}`;

  if (routeInfo.kind === 'auth') {
    const authKind = resolveDirectAuthRoute(pathname);
    title =
      authKind === 'register'
        ? 'Criar Conta Grátis (1h de LIVE) — Level Up Live'
        : 'Entrar na Conta — Level Up Live';
    description =
      'Acesse sua conta Level Up Live para transmitir jogos interativos ao vivo no TikTok Live.';
    canonicalUrl = null;
  } else if (routeInfo.kind === 'capture') {
    title = 'Captura 9:16 — Level Up Live';
    description = 'Tela de captura Browser Source 9:16 para OBS Studio e TikTok LIVE Studio.';
    canonicalUrl = null;
  } else if (routeInfo.kind === 'not-found') {
    title = 'Página não encontrada (404) — Level Up Live';
    description =
      'A página solicitada não foi encontrada na plataforma Level Up Live. Volte ao início ou confira os jogos e planos disponíveis.';
    canonicalUrl = null;
  }

  const robotsContent = isIndexablePublicRoute
    ? 'index, follow, max-image-preview:large'
    : 'noindex, nofollow';

  const ogImageUrl = `${safeOrigin}${cfg.ogImagePath}`;
  const ogImageAlt = cfg.ogImageAlt;

  const jsonLdBlocks = isIndexablePublicRoute
    ? buildRouteStructuredData(cfg.path, safeOrigin)
        .map(
          (schema) =>
            `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`,
        )
        .join('\n    ')
    : '';

  let updated = html;

  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtmlText(title)}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="robots" content="${robotsContent}" />`,
  );

  if (canonicalUrl) {
    updated = updated.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      () => `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl!)}" />`,
    );
    updated = updated.replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      () => `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl!)}" />`,
    );
  } else {
    // Remove canonical and og:url on noindex / 404 / private routes to prevent contradictory signals in GSC
    updated = updated.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>\s*/i, '');
    updated = updated.replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>\s*/i, '');
  }

  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:image:alt" content="${escapeHtmlAttr(ogImageAlt)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="twitter:image:alt" content="${escapeHtmlAttr(ogImageAlt)}" />`,
  );

  updated = updated.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  if (jsonLdBlocks) {
    updated = updated.replace(/<\/head>/i, () => `    ${jsonLdBlocks}\n  </head>`);
  }

  if (isIndexablePublicRoute) {
    updated = updated.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => buildRouteNoscriptHtml(cfg));
  }

  return updated;
}
