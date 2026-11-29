function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '') || 'https://leveluplive.com.br';
}

export function buildRobotsTxt(origin: string): string {
  const safeOrigin = normalizeOrigin(origin);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /terms',
    'Allow: /privacy',
    'Disallow: /api/',
    'Disallow: /auth/',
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
