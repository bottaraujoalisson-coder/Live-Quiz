import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRouteStructuredData,
  getPublicSeoRouteConfig,
  isKnownPublicSeoPath,
  normalizePublicRoutePath,
  resolveDirectAuthRoute,
} from './publicRoutes.ts';
import { buildRobotsTxt, buildSitemapXml, injectSeoMetadataIntoHtml } from '../server/seoHelpers.ts';

test('isKnownPublicSeoPath recognizes indexable public routes and rejects unknown/private routes', () => {
  assert.equal(isKnownPublicSeoPath('/'), true);
  assert.equal(isKnownPublicSeoPath('/planos'), true);
  assert.equal(isKnownPublicSeoPath('/planos/'), true);
  assert.equal(isKnownPublicSeoPath('/torre-espiral-3d'), true);
  assert.equal(isKnownPublicSeoPath('/como-usar-na-live'), true);

  assert.equal(isKnownPublicSeoPath('/login'), false);
  assert.equal(isKnownPublicSeoPath('/register'), false);
  assert.equal(isKnownPublicSeoPath('/cadastro'), false);
  assert.equal(isKnownPublicSeoPath('/live/battle-tiktok'), false);
  assert.equal(isKnownPublicSeoPath('/rota-inexistente'), false);
});

test('resolveDirectAuthRoute maps login and register aliases cleanly', () => {
  assert.equal(resolveDirectAuthRoute('/login'), 'login');
  assert.equal(resolveDirectAuthRoute('/entrar'), 'login');
  assert.equal(resolveDirectAuthRoute('/entrar/'), 'login');
  assert.equal(resolveDirectAuthRoute('/register'), 'register');
  assert.equal(resolveDirectAuthRoute('/cadastro'), 'register');
  assert.equal(resolveDirectAuthRoute('/CADASTRO/'), 'register');
  assert.equal(resolveDirectAuthRoute('/planos'), null);
  assert.equal(resolveDirectAuthRoute('/'), null);
});

test('normalizePublicRoutePath and buildRouteStructuredData produce valid schema graphs', () => {
  assert.equal(normalizePublicRoutePath('/planos/'), '/planos');
  assert.equal(normalizePublicRoutePath('/torre-espiral-3d'), '/torre-espiral-3d');
  assert.equal(normalizePublicRoutePath('/unknown'), '/');

  const homeConfig = getPublicSeoRouteConfig('/');
  assert.ok(homeConfig.description.includes('Batle Tik Tok'));

  const plansGraph = buildRouteStructuredData('/planos', 'https://leveluplive.com.br');
  assert.ok(plansGraph.some((node) => node['@type'] === 'WebApplication'));
  assert.ok(plansGraph.some((node) => node['@type'] === 'BreadcrumbList'));
  assert.ok(plansGraph.some((node) => node['@type'] === 'FAQPage'));
});

test('buildRobotsTxt and injectSeoMetadataIntoHtml enforce noindex on private/404 routes', () => {
  const robots = buildRobotsTxt('https://leveluplive.com.br');
  assert.ok(robots.includes('Allow: /planos'));
  assert.ok(robots.includes('Disallow: /embed/'));
  assert.ok(robots.includes('Disallow: /live-capture'));
  assert.ok(robots.includes('Disallow: /live/'));
  assert.ok(robots.includes('Disallow: /login'));
  assert.ok(robots.includes('Disallow: /register'));
  assert.ok(!robots.includes('/quiz-tiktok-live'));

  const sitemap = buildSitemapXml('https://leveluplive.com.br', '2026-12-13');
  assert.ok(sitemap.includes('https://leveluplive.com.br/planos'));

  const sampleHtml = `<!doctype html><html><head><title>X</title><meta name="description" content="X" /><meta name="robots" content="index, follow, max-image-preview:large" /><link rel="canonical" href="https://leveluplive.com.br/" /><meta property="og:url" content="https://leveluplive.com.br/" /><meta property="og:title" content="X" /><meta property="og:description" content="X" /><meta name="twitter:title" content="X" /><meta name="twitter:description" content="X" /></head><body></body></html>`;

  const publicOut = injectSeoMetadataIntoHtml(sampleHtml, '/planos', 'https://leveluplive.com.br');
  assert.ok(publicOut.includes('content="index, follow, max-image-preview:large"'));
  assert.ok(publicOut.includes('application/ld+json'));

  const notFoundOut = injectSeoMetadataIntoHtml(
    sampleHtml,
    '/rota-inexistente',
    'https://leveluplive.com.br',
  );
  assert.ok(notFoundOut.includes('content="noindex, nofollow"'));
  assert.ok(!notFoundOut.includes('application/ld+json'));

  const captureOut = injectSeoMetadataIntoHtml(
    sampleHtml,
    '/live/battle-tiktok',
    'https://leveluplive.com.br',
  );
  assert.ok(captureOut.includes('content="noindex, nofollow"'));
});
