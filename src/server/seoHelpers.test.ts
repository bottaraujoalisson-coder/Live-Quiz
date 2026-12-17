import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRobotsTxt,
  buildSitemapXml,
  injectSeoMetadataIntoHtml,
  resolveCanonicalRedirectPath,
  resolveHtmlRouteStatus,
} from './seoHelpers.ts';

test('buildRobotsTxt permits all public routes, blocks internal API/auth paths, and declares sitemap URL', () => {
  const robots = buildRobotsTxt('https://leveluplive.com.br/');
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Allow: \/planos$/m);
  assert.match(robots, /^Allow: \/batle-tik-tok$/m);
  assert.match(robots, /^Allow: \/furia-na-granja$/m);
  assert.match(robots, /^Allow: \/torre-da-comunidade$/m);
  assert.match(robots, /^Allow: \/torre-espiral-3d$/m);
  assert.match(robots, /^Allow: \/como-usar-na-live$/m);
  assert.match(robots, /^Allow: \/terms$/m);
  assert.match(robots, /^Allow: \/privacy$/m);
  assert.doesNotMatch(robots, /\/quiz-tiktok-live/);
  assert.match(robots, /^Disallow: \/api\/$/m);
  assert.match(robots, /^Disallow: \/auth\/$/m);
  assert.match(robots, /^Sitemap: https:\/\/leveluplive\.com\.br\/sitemap\.xml$/m);
});

test('buildSitemapXml renders valid XML urlset with all 9 canonical indexable pages', () => {
  const xml = buildSitemapXml('https://leveluplive.com.br/', '2026-12-17');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  for (const route of [
    '/',
    '/planos',
    '/batle-tik-tok',
    '/furia-na-granja',
    '/torre-da-comunidade',
    '/torre-espiral-3d',
    '/como-usar-na-live',
    '/terms',
    '/privacy',
  ]) {
    const loc = route === '/' ? 'https://leveluplive.com.br/' : `https://leveluplive.com.br${route}`;
    assert.ok(xml.includes(`<loc>${loc}</loc>`), `sitemap must include ${loc}`);
  }
  assert.doesNotMatch(xml, /\/quiz-tiktok-live/);
  assert.doesNotMatch(xml, /\/login/);
  assert.doesNotMatch(xml, /\/cadastro/);
  assert.match(xml, /<lastmod>2026-12-17<\/lastmod>/);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});

test('resolveHtmlRouteStatus returns true HTTP 404 for unknown routes and 200 for known routes', () => {
  assert.deepEqual(resolveHtmlRouteStatus('/'), { statusCode: 200, kind: 'public-seo' });
  assert.deepEqual(resolveHtmlRouteStatus('/furia-na-granja'), { statusCode: 200, kind: 'public-seo' });
  assert.deepEqual(resolveHtmlRouteStatus('/login'), { statusCode: 200, kind: 'auth' });
  assert.deepEqual(resolveHtmlRouteStatus('/live/farm-fury'), { statusCode: 200, kind: 'capture' });
  assert.deepEqual(resolveHtmlRouteStatus('/rota-inexistente'), { statusCode: 404, kind: 'not-found' });
  assert.deepEqual(resolveHtmlRouteStatus('/quiz-tiktok-live'), { statusCode: 404, kind: 'not-found' });
});

test('resolveCanonicalRedirectPath canonicalizes legal aliases, trailing slashes, and uppercase paths', () => {
  assert.equal(resolveCanonicalRedirectPath('/'), null);
  assert.equal(resolveCanonicalRedirectPath('/planos'), null);
  assert.equal(resolveCanonicalRedirectPath('/planos/'), '/planos');
  assert.equal(resolveCanonicalRedirectPath('/PLANOS'), '/planos');
  assert.equal(resolveCanonicalRedirectPath('/Furia-Na-Granja/'), '/furia-na-granja');
  assert.equal(resolveCanonicalRedirectPath('/termos'), '/terms');
  assert.equal(resolveCanonicalRedirectPath('/termos/'), '/terms');
  assert.equal(resolveCanonicalRedirectPath('/privacidade'), '/privacy');
  assert.equal(resolveCanonicalRedirectPath('/terms'), null);
  assert.equal(resolveCanonicalRedirectPath('/privacy'), null);
  assert.equal(resolveCanonicalRedirectPath('/rota-desconhecida/'), null);
});

test('injectSeoMetadataIntoHtml injects complete valid JSON-LD and strips canonical on noindex/404 pages', () => {
  const sampleHtml = `<!doctype html><html lang="pt-BR"><head>
    <title>Old Title</title>
    <meta name="description" content="Old desc" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="https://leveluplive.com.br/" />
    <meta property="og:url" content="https://leveluplive.com.br/" />
    <meta property="og:title" content="Old Title" />
    <meta property="og:description" content="Old desc" />
    <meta property="og:image" content="https://leveluplive.com.br/old.png" />
    <meta property="og:image:alt" content="Old" />
    <meta name="twitter:title" content="Old Title" />
    <meta name="twitter:description" content="Old desc" />
    <meta name="twitter:image" content="https://leveluplive.com.br/old.png" />
    <meta name="twitter:image:alt" content="Old" />
    <script type="application/ld+json">{"@type":"WebApplication"}</script>
  </head><body><noscript>old</noscript></body></html>`;

  const torreHtml = injectSeoMetadataIntoHtml(
    sampleHtml,
    '/torre-espiral-3d',
    'https://leveluplive.com.br',
  );
  assert.match(torreHtml, /<title>Torre Espiral 3D — Jogo para TikTok Live \| Level Up Live<\/title>/);
  assert.match(torreHtml, /<link rel="canonical" href="https:\/\/leveluplive\.com\.br\/torre-espiral-3d" \/>/);
  assert.match(torreHtml, /"@type":"Organization"/);
  assert.match(torreHtml, /"@type":"WebSite"/);
  assert.match(torreHtml, /"@type":"WebPage"/);
  assert.match(torreHtml, /"@type":"VideoGame"/);
  assert.match(torreHtml, /"@type":"BreadcrumbList"/);
  assert.match(torreHtml, /"@type":"FAQPage"/);
  assert.doesNotMatch(torreHtml, /"applicationCategory"/, 'VideoGame schema must not include SoftwareApplication-only applicationCategory');

  const homeHtml = injectSeoMetadataIntoHtml(sampleHtml, '/', 'https://leveluplive.com.br');
  assert.match(homeHtml, /"@type":"Organization"/);
  assert.match(homeHtml, /"@type":"WebApplication"/);
  assert.match(homeHtml, /"@type":"AggregateOffer"/);
  assert.match(homeHtml, /"@type":"FAQPage"/);

  const notFoundHtml = injectSeoMetadataIntoHtml(
    sampleHtml,
    '/rota-404-inexistente',
    'https://leveluplive.com.br',
  );
  assert.match(notFoundHtml, /Página não encontrada \(404\)/);
  assert.match(notFoundHtml, /content="noindex, nofollow"/);
  assert.doesNotMatch(notFoundHtml, /rel="canonical"/, '404 noindex page must not canonicalize to homepage');
  assert.doesNotMatch(notFoundHtml, /application\/ld\+json/);

  const loginHtml = injectSeoMetadataIntoHtml(sampleHtml, '/login', 'https://leveluplive.com.br');
  assert.match(loginHtml, /Entrar na Conta/);
  assert.match(loginHtml, /content="noindex, nofollow"/);
  assert.doesNotMatch(loginHtml, /rel="canonical"/, 'noindex login page must not canonicalize to homepage');
});
