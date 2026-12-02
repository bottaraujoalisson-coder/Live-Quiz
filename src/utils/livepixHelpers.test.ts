import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultLivePixSettings,
  getLivePixAlertPositionClass,
  maskLivePixWidgetUrl,
  resolveAutoLivePixWidgetDimensions,
  sanitizeLivePixSettings,
  validateLivePixWidgetUrl,
} from './livepixHelpers';

test('createDefaultLivePixSettings uses recommended 800x600 dimensions and disabled default', () => {
  const defaults = createDefaultLivePixSettings();
  assert.equal(defaults.enabled, false);
  assert.equal(defaults.widgetUrl, '');
  assert.equal(defaults.widgetWidthPx, 800);
  assert.equal(defaults.widgetHeightPx, 600);
  assert.equal(defaults.alertPosition, 'top');
});

test('validateLivePixWidgetUrl accepts official HTTPS livepix.gg embed URLs and normalizes missing scheme', () => {
  const valid = validateLivePixWidgetUrl('  https://widget.livepix.gg/embed/98abc123def456  ');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.url, 'https://widget.livepix.gg/embed/98abc123def456');
  }

  const noScheme = validateLivePixWidgetUrl('widget.livepix.gg/embed/98abc123');
  assert.equal(noScheme.ok, true);
  if (noScheme.ok) {
    assert.equal(noScheme.url, 'https://widget.livepix.gg/embed/98abc123');
  }

  const empty = validateLivePixWidgetUrl('   ');
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.url, '');
  }
});

test('validateLivePixWidgetUrl rejects non-HTTPS, XSS schemes, and external domains', () => {
  assert.equal(validateLivePixWidgetUrl('javascript:alert(1)').ok, false);
  assert.equal(validateLivePixWidgetUrl('http://widget.livepix.gg/embed/123').ok, false);
  assert.equal(validateLivePixWidgetUrl('https://evil.example.com/embed/123').ok, false);
  assert.equal(validateLivePixWidgetUrl('https://widget.livepix.gg/').ok, false);
  assert.equal(validateLivePixWidgetUrl('not-a-url').ok, false);
});

test('sanitizeLivePixSettings clamps dimensions and ignores unsafe widget URLs', () => {
  const defaults = createDefaultLivePixSettings();
  const updated = sanitizeLivePixSettings(defaults, {
    enabled: true,
    widgetUrl: 'https://widget.livepix.gg/embed/98xyz',
    widgetWidthPx: 4000,
    widgetHeightPx: 100,
    alertPosition: 'center',
  });

  assert.equal(updated.enabled, true);
  assert.equal(updated.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
  assert.equal(updated.widgetWidthPx, 1920);
  assert.equal(updated.widgetHeightPx, 240);
  assert.equal(updated.alertPosition, 'center');

  // Invalid URL patch must not overwrite existing valid URL
  const afterBadPatch = sanitizeLivePixSettings(updated, {
    widgetUrl: 'javascript:alert(1)',
  });
  assert.equal(afterBadPatch.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
});

test('maskLivePixWidgetUrl conceals the embed secret token while preserving origin', () => {
  const masked = maskLivePixWidgetUrl('https://widget.livepix.gg/embed/98abcdef123456');
  assert.ok(masked.startsWith('https://widget.livepix.gg/embed/98'));
  assert.ok(masked.includes('•'));
  assert.equal(masked.includes('abcdef123456'), false);
  assert.equal(getLivePixAlertPositionClass('bottom'), 'bottom-4');
});

test('resolveAutoLivePixWidgetDimensions adapts automatically to 16:9 landscape, 9:16 portrait, and camera split-screen without overflow', () => {
  const landscape = resolveAutoLivePixWidgetDimensions(1280, 720, { screenAspect: '16:9' });
  assert.equal(landscape.mode, 'landscape');
  assert.ok(landscape.widthPx > 600 && landscape.widthPx <= 800);
  assert.ok(landscape.heightPx > 250 && landscape.heightPx <= 420);

  const portrait = resolveAutoLivePixWidgetDimensions(390, 720, { screenAspect: '9:16' });
  assert.equal(portrait.mode, 'portrait');
  assert.ok(portrait.widthPx <= 390 - 16);
  assert.ok(portrait.heightPx <= Math.floor(720 * 0.44));
  assert.ok(portrait.widthPx < landscape.widthPx);

  const compactSplit = resolveAutoLivePixWidgetDimensions(390, 360, {
    screenAspect: '9:16',
    compact: true,
  });
  assert.ok(compactSplit.widthPx <= 390 - 16);
  assert.ok(compactSplit.heightPx <= Math.floor(360 * 0.48));

  const fallbackPortrait = resolveAutoLivePixWidgetDimensions(0, 0, { screenAspect: '9:16' });
  const fallbackLandscape = resolveAutoLivePixWidgetDimensions(0, 0, { screenAspect: '16:9' });
  assert.equal(fallbackPortrait.mode, 'portrait');
  assert.equal(fallbackLandscape.mode, 'landscape');
  assert.ok(fallbackLandscape.widthPx > fallbackPortrait.widthPx);
});

