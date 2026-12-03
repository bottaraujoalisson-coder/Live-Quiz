import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRobotsTxt, buildSitemapXml, injectSeoMetadataIntoHtml } from './seoHelpers.ts';

test('buildRobotsTxt permits public routes, blocks internal API/auth paths, and declares sitemap URL', () => {
  const robots = buildRobotsTxt('https://leveluplive.com.br/');
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Allow: \/torre-espiral-3d$/m);
  assert.match(robots, /^Allow: \/quiz-tiktok-live$/m);
  assert.match(robots, /^Allow: \/como-usar-na-live$/m);
  assert.match(robots, /^Disallow: \/api\/$/m);
  assert.match(robots, /^Disallow: \/auth\/$/m);
  assert.match(robots, /^Sitemap: https:\/\/leveluplive\.com\.br\/sitemap\.xml$/m);
});

test('buildSitemapXml renders valid XML urlset with public landing, game guides, and legal pages', () => {
  const xml = buildSitemapXml('https://leveluplive.com.br/', '2026-11-29');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/torre-espiral-3d<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/quiz-tiktok-live<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/como-usar-na-live<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/terms<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/privacy<\/loc>/);
  assert.match(xml, /<lastmod>2026-11-29<\/lastmod>/);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});

test('injectSeoMetadataIntoHtml injects route-specific canonical, meta tags, and FAQ JSON-LD cleanly', () => {
  const sampleHtml = `<!doctype html><html lang="pt-BR"><head>
    <title>Old Title</title>
    <meta name="description" content="Old desc" />
    <link rel="canonical" href="https://leveluplive.com.br/" />
    <meta property="og:url" content="https://leveluplive.com.br/" />
    <meta property="og:title" content="Old Title" />
    <meta property="og:description" content="Old desc" />
    <meta name="twitter:title" content="Old Title" />
    <meta name="twitter:description" content="Old desc" />
    <script type="application/ld+json">{"@type":"WebApplication"}</script>
  </head><body></body></html>`;

  const torreHtml = injectSeoMetadataIntoHtml(
    sampleHtml,
    '/torre-espiral-3d',
    'https://leveluplive.com.br',
  );
  assert.match(torreHtml, /<title>Torre Espiral 3D — Jogo para TikTok Live \| Level Up Live<\/title>/);
  assert.match(torreHtml, /<link rel="canonical" href="https:\/\/leveluplive\.com\.br\/torre-espiral-3d" \/>/);
  assert.match(torreHtml, /"@type":"VideoGame"/);
  assert.match(torreHtml, /"@type":"BreadcrumbList"/);
  assert.match(torreHtml, /"@type":"FAQPage"/);

  const homeHtml = injectSeoMetadataIntoHtml(sampleHtml, '/', 'https://leveluplive.com.br');
  assert.match(homeHtml, /"@type":"WebApplication"/);
  assert.match(homeHtml, /"@type":"FAQPage"/);
});
