import {
  DEDICATED_GUIDE_PATHS,
  buildRouteStructuredData,
  getPublicSeoRouteConfig,
  isKnownPublicSeoPath,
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
  if (!cleaned) return 'https://leveluplive.com.br';
  if (/^https?:\/\/(www\.)?leveluplive\.com\.br$/i.test(cleaned)) {
    return 'https://leveluplive.com.br';
  }
  return cleaned;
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

  const entries = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/planos', changefreq: 'weekly', priority: '0.9' },
    { path: '/torre-espiral-3d', changefreq: 'weekly', priority: '0.9' },
    { path: '/como-usar-na-live', changefreq: 'weekly', priority: '0.8' },
    { path: '/terms', changefreq: 'monthly', priority: '0.4' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.4' },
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

export function injectSeoMetadataIntoHtml(
  html: string,
  pathname: string,
  origin: string,
): string {
  const safeOrigin = normalizeOrigin(origin);
  const isIndexablePublicRoute = isKnownPublicSeoPath(pathname);
  const cfg = getPublicSeoRouteConfig(pathname);
  const canonicalUrl = cfg.path === '/' ? `${safeOrigin}/` : `${safeOrigin}${cfg.path}`;
  const robotsContent = isIndexablePublicRoute
    ? 'index, follow, max-image-preview:large'
    : 'noindex, nofollow';
  const jsonLdBlocks = isIndexablePublicRoute
    ? buildRouteStructuredData(cfg.path, safeOrigin)
        .map(
          (schema) =>
            `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`,
        )
        .join('\n    ')
    : '';

  let updated = html;

  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(cfg.title)}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtmlAttr(cfg.description)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${robotsContent}" />`,
  );
  updated = updated.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(cfg.title)}" />`,
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(cfg.description)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(cfg.title)}" />`,
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(cfg.description)}" />`,
  );
  updated = updated.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  if (jsonLdBlocks) {
    updated = updated.replace(/<\/head>/i, `    ${jsonLdBlocks}\n  </head>`);
  }

  if (cfg.path === '/torre-espiral-3d') {
    updated = updated.replace(
      /imagesrcset="\/images\/hero-arena-480\.v1\.webp[^"]*"/i,
      'imagesrcset="/images/tower-cover-760.v1.webp 760w, /images/tower-cover-1000.v1.webp 1000w"',
    );
  }

  return updated;
}
