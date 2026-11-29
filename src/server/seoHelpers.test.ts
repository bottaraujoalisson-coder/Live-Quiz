import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRobotsTxt, buildSitemapXml } from './seoHelpers.ts';

test('buildRobotsTxt permits public routes, blocks internal API/auth paths, and declares sitemap URL', () => {
  const robots = buildRobotsTxt('https://leveluplive.com.br/');
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Disallow: \/api\/$/m);
  assert.match(robots, /^Disallow: \/auth\/$/m);
  assert.match(robots, /^Sitemap: https:\/\/leveluplive\.com\.br\/sitemap\.xml$/m);
});

test('buildSitemapXml renders valid XML urlset with public landing and legal pages', () => {
  const xml = buildSitemapXml('https://leveluplive.com.br/', '2026-11-29');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/terms<\/loc>/);
  assert.match(xml, /<loc>https:\/\/leveluplive\.com\.br\/privacy<\/loc>/);
  assert.match(xml, /<lastmod>2026-11-29<\/lastmod>/);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});
