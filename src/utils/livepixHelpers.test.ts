import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultLivePixSettings,
  formatLivePixDisplayAddress,
  getLivePixAlertPositionClass,
  maskLivePixWidgetUrl,
  resolveAutoLivePixWidgetDimensions,
  sanitizeLivePixSettings,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from './livepixHelpers';

test('createDefaultLivePixSettings uses recommended 800x600 dimensions and disabled default', () => {
  const defaults = createDefaultLivePixSettings();
  assert.equal(defaults.enabled, false);
  assert.equal(defaults.publicUrl, '');
  assert.equal(defaults.buttonUrl, '');
  assert.equal(defaults.widgetUrl, '');
  assert.equal(defaults.widgetWidthPx, 800);
  assert.equal(defaults.widgetHeightPx, 600);
  assert.equal(defaults.alertPosition, 'top');
});

test('validateLivePixButtonUrl normalizes official LivePix button links and rejects invalid hosts', () => {
  const full = validateLivePixButtonUrl('https://livepix.gg/alisson/');
  assert.equal(full.ok, true);
  if (full.ok) assert.equal(full.url, 'https://livepix.gg/alisson');

  const bare = validateLivePixButtonUrl('livepix.gg/canal_top');
  assert.equal(bare.ok, true);
  if (bare.ok) assert.equal(bare.url, 'https://livepix.gg/canal_top');

  const handle = validateLivePixButtonUrl('@streamer_pro');
  assert.equal(handle.ok, true);
  if (handle.ok) assert.equal(handle.url, 'https://livepix.gg/streamer_pro');

  assert.equal(validateLivePixButtonUrl('javascript:alert(1)').ok, false);
  assert.equal(validateLivePixButtonUrl('https://evil.com/phish').ok, false);
  assert.equal(validateLivePixButtonUrl('https://livepix.gg/').ok, false);
});

test('validateLivePixPublicUrl normalizes valid addresses and rejects private embed tokens or external domains', () => {
  const full = validateLivePixPublicUrl('https://livepix.gg/streamerpro/');
  assert.equal(full.ok, true);
  if (full.ok) assert.equal(full.url, 'livepix.gg/streamerpro');

  const bare = validateLivePixPublicUrl('livepix.gg/canal_top');
  assert.equal(bare.ok, true);
  if (bare.ok) assert.equal(bare.url, 'livepix.gg/canal_top');

  const handle = validateLivePixPublicUrl('@criador_br');
  assert.equal(handle.ok, true);
  if (handle.ok) assert.equal(handle.url, 'livepix.gg/criador_br');

  assert.equal(formatLivePixDisplayAddress('https://livepix.gg/alisson'), 'livepix.gg/alisson');
  assert.equal(formatLivePixDisplayAddress(''), '');

  // Must reject private widget embed URLs so secret tokens are never displayed on stream!
  assert.equal(
    validateLivePixPublicUrl('https://widget.livepix.gg/embed/secret123').ok,
    false,
  );
  assert.equal(validateLivePixPublicUrl('javascript:alert(1)').ok, false);
  assert.equal(validateLivePixPublicUrl('https://evil.com/phish').ok, false);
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

test('sanitizeLivePixSettings clamps dimensions, preserves publicUrl and buttonUrl, and ignores unsafe URLs', () => {
  const defaults = createDefaultLivePixSettings();
  const updated = sanitizeLivePixSettings(defaults, {
    enabled: true,
    publicUrl: 'https://livepix.gg/meucanal',
    buttonUrl: 'https://livepix.gg/meucanal',
    widgetUrl: 'https://widget.livepix.gg/embed/98xyz',
    widgetWidthPx: 4000,
    widgetHeightPx: 100,
    alertPosition: 'center',
  });

  assert.equal(updated.enabled, true);
  assert.equal(updated.publicUrl, 'livepix.gg/meucanal');
  assert.equal(updated.buttonUrl, 'https://livepix.gg/meucanal');
  assert.equal(updated.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
  assert.equal(updated.widgetWidthPx, 1920);
  assert.equal(updated.widgetHeightPx, 240);
  assert.equal(updated.alertPosition, 'center');

  // Invalid URL patches must not overwrite existing valid URLs
  const afterBadPatch = sanitizeLivePixSettings(updated, {
    widgetUrl: 'javascript:alert(1)',
    publicUrl: 'https://widget.livepix.gg/embed/leak',
    buttonUrl: 'javascript:alert(1)',
  });
  assert.equal(afterBadPatch.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
  assert.equal(afterBadPatch.publicUrl, 'livepix.gg/meucanal');
  assert.equal(afterBadPatch.buttonUrl, 'https://livepix.gg/meucanal');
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

