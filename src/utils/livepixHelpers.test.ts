import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVEPIX_ALERT_WIDTH_PRESETS,
  LIVEPIX_DEFAULT_QR_HEIGHT,
  LIVEPIX_DEFAULT_QR_WIDTH,
  LIVEPIX_GOAL_WIDTH_PRESETS,
  LIVEPIX_QR_WIDTH_PRESETS,
  containsLivePixCurrencySymbol,
  createDefaultLivePixSettings,
  formatLivePixDisplayAddress,
  getLivePixAlertPositionClass,
  isAnyLivePixWidgetEnabled,
  maskLivePixWidgetUrl,
  resolveAutoLivePixGoalDimensions,
  resolveAutoLivePixQrDimensions,
  resolveAutoLivePixWidgetDimensions,
  resolveLivePixEmbedIframeSrc,
  resolveLivePixGoalOverlayBox,
  resolveLivePixHref,
  resolveLivePixIframeTransform,
  resolveLivePixOverlayBox,
  resolveLivePixQrOverlayBox,
  resolvePreviewScaledDimensions,
  sanitizeLivePixPayloadCurrency,
  sanitizeLivePixSettings,
  stripLivePixCurrencySymbols,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from './livepixHelpers';

test('createDefaultLivePixSettings uses compact default dimensions and disabled default', () => {
  const defaults = createDefaultLivePixSettings();
  assert.equal(defaults.enabled, false);
  assert.equal(defaults.publicUrl, '');
  assert.equal(defaults.buttonUrl, '');
  assert.equal(defaults.widgetUrl, '');
  assert.equal(defaults.sizeMode, 'auto');
  assert.equal(defaults.widgetWidthPx, 640);
  assert.equal(defaults.widgetHeightPx, 360);
  assert.equal(defaults.alertPosition, 'top');
  assert.equal(defaults.posXPct, 50);
  assert.equal(defaults.posYPct, null);
  assert.equal(defaults.goalEnabled, false);
  assert.equal(defaults.goalWidgetUrl, '');
  assert.equal(defaults.goalSizeMode, 'auto');
  assert.equal(defaults.goalWidthPx, 360);
  assert.equal(defaults.goalHeightPx, 110);
  assert.equal(defaults.goalPosition, 'bottom');
  assert.equal(defaults.goalPosXPct, 50);
  assert.equal(defaults.goalPosYPct, null);
  assert.equal(isAnyLivePixWidgetEnabled(defaults), false);
});

test('validateLivePixButtonUrl accepts optional empty strings, free text, PIX keys, any URL, and blocks XSS schemes', () => {
  const empty = validateLivePixButtonUrl('   ');
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.url, '');

  const freeText = validateLivePixButtonUrl('Chave PIX: pix@meucanal.com.br');
  assert.equal(freeText.ok, true);
  if (freeText.ok) assert.equal(freeText.url, 'Chave PIX: pix@meucanal.com.br');

  const customDomain = validateLivePixButtonUrl('https://apoia.se/streamer');
  assert.equal(customDomain.ok, true);
  if (customDomain.ok) assert.equal(customDomain.url, 'https://apoia.se/streamer');

  const handle = validateLivePixButtonUrl('@streamer_pro');
  assert.equal(handle.ok, true);
  if (handle.ok) assert.equal(handle.url, '@streamer_pro');

  assert.equal(validateLivePixButtonUrl('javascript:alert(1)').ok, false);
  assert.equal(validateLivePixButtonUrl('data:text/html,hi').ok, false);
});

test('resolveLivePixHref returns safe HTTP(S) hrefs only for links/domains and null for plain text', () => {
  assert.equal(resolveLivePixHref('https://livepix.gg/alisson'), 'https://livepix.gg/alisson');
  assert.equal(resolveLivePixHref('livepix.gg/canal_top'), 'https://livepix.gg/canal_top');
  assert.equal(resolveLivePixHref('Chave PIX: meu@email.com'), null);
  assert.equal(resolveLivePixHref('Mande um Pix na live!'), null);
  assert.equal(resolveLivePixHref('javascript:alert(1)'), null);
  assert.equal(resolveLivePixHref(''), null);
});

test('validateLivePixPublicUrl accepts optional empty strings, free text, any link, and blocks private embed tokens or XSS', () => {
  const empty = validateLivePixPublicUrl('');
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.url, '');

  const freeText = validateLivePixPublicUrl('Pix: (11) 99999-9999');
  assert.equal(freeText.ok, true);
  if (freeText.ok) assert.equal(freeText.url, 'Pix: (11) 99999-9999');

  const full = validateLivePixPublicUrl('https://livepix.gg/streamerpro');
  assert.equal(full.ok, true);
  if (full.ok) assert.equal(full.url, 'https://livepix.gg/streamerpro');

  assert.equal(formatLivePixDisplayAddress('PIX: apoie@canal.gg'), 'PIX: apoie@canal.gg');
  assert.equal(formatLivePixDisplayAddress(''), '');

  // Must still reject private widget embed URLs so secret tokens are never displayed on stream!
  assert.equal(
    validateLivePixPublicUrl('https://widget.livepix.gg/embed/secret123').ok,
    false,
  );
  assert.equal(validateLivePixPublicUrl('javascript:alert(1)').ok, false);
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

test('sanitizeLivePixSettings preserves free-form optional fields, custom width/height, and free position safely', () => {
  const defaults = createDefaultLivePixSettings();
  const updated = sanitizeLivePixSettings(defaults, {
    enabled: true,
    publicUrl: 'PIX: apoie@meucanal.com',
    buttonUrl: 'Chave aleatoria abc-123',
    widgetUrl: 'https://widget.livepix.gg/embed/98xyz',
    sizeMode: 'custom',
    widgetWidthPx: 4000,
    widgetHeightPx: 20,
    alertPosition: 'center',
    posXPct: 75,
    posYPct: 82,
  });

  assert.equal(updated.enabled, true);
  assert.equal(updated.publicUrl, 'PIX: apoie@meucanal.com');
  assert.equal(updated.buttonUrl, 'Chave aleatoria abc-123');
  assert.equal(updated.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
  assert.equal(updated.sizeMode, 'custom');
  assert.equal(updated.widgetWidthPx, 2400);
  assert.equal(updated.widgetHeightPx, 32);
  assert.equal(updated.alertPosition, 'center');
  assert.equal(updated.posXPct, 75);
  assert.equal(updated.posYPct, 82);

  // Any exact user width within 40..2400 is preserved untouched
  const customWidth = sanitizeLivePixSettings(updated, {
    widgetWidthPx: 55,
    widgetHeightPx: 110,
    showPublicAddress: false,
  });
  assert.equal(customWidth.widgetWidthPx, 55);
  assert.equal(customWidth.widgetHeightPx, 110);
  assert.equal(customWidth.showPublicAddress, false);

  // Optional fields and posYPct can be cleared back independently
  const clearedButton = sanitizeLivePixSettings(updated, { buttonUrl: '', posYPct: null });
  assert.equal(clearedButton.buttonUrl, '');
  assert.equal(clearedButton.posYPct, null);
  assert.equal(clearedButton.publicUrl, 'PIX: apoie@meucanal.com');

  // Invalid URL patches must not overwrite existing valid values
  const afterBadPatch = sanitizeLivePixSettings(updated, {
    widgetUrl: 'javascript:alert(1)',
    publicUrl: 'https://widget.livepix.gg/embed/leak',
    buttonUrl: 'javascript:alert(1)',
  });
  assert.equal(afterBadPatch.widgetUrl, 'https://widget.livepix.gg/embed/98xyz');
  assert.equal(afterBadPatch.publicUrl, 'PIX: apoie@meucanal.com');
  assert.equal(afterBadPatch.buttonUrl, 'Chave aleatoria abc-123');
});

test('sanitizeLivePixSettings and resolveLivePixGoalOverlayBox support optional Alert-only, Goal-only, or both widgets independently', () => {
  const defaults = createDefaultLivePixSettings();
  const goalOnly = sanitizeLivePixSettings(defaults, {
    enabled: false,
    goalEnabled: true,
    goalWidgetUrl: 'https://widget.livepix.gg/embed/goal-123',
    goalSizeMode: 'custom',
    goalWidthPx: 310,
    goalHeightPx: 88,
    goalPosition: 'bottom',
    goalPosXPct: 62,
    goalPosYPct: 84,
  });

  assert.equal(goalOnly.enabled, false);
  assert.equal(goalOnly.goalEnabled, true);
  assert.equal(isAnyLivePixWidgetEnabled(goalOnly), true);
  assert.equal(goalOnly.goalWidgetUrl, 'https://widget.livepix.gg/embed/goal-123');
  assert.equal(goalOnly.goalSizeMode, 'custom');
  assert.equal(goalOnly.goalWidthPx, 310);
  assert.equal(goalOnly.goalHeightPx, 88);
  assert.equal(goalOnly.goalPosition, 'bottom');
  assert.equal(goalOnly.goalPosXPct, 62);
  assert.equal(goalOnly.goalPosYPct, 84);

  const autoGoalPortrait = resolveAutoLivePixGoalDimensions(390, 720, { screenAspect: '9:16' });
  assert.equal(autoGoalPortrait.mode, 'portrait');
  assert.ok(autoGoalPortrait.widthPx <= 320);
  assert.ok(autoGoalPortrait.heightPx >= 72 && autoGoalPortrait.heightPx <= 120);

  const goalBox = resolveLivePixGoalOverlayBox(goalOnly, 390, 720, { screenAspect: '9:16' });
  assert.equal(goalBox.sizeMode, 'custom');
  assert.equal(goalBox.widthPx, 310);
  assert.equal(goalBox.heightPx, 88);
  assert.equal(goalBox.posXPct, 62);
  assert.equal(goalBox.posYPct, 84);
});

test('maskLivePixWidgetUrl conceals the embed secret token while preserving origin', () => {
  const masked = maskLivePixWidgetUrl('https://widget.livepix.gg/embed/98abcdef123456');
  assert.ok(masked.startsWith('https://widget.livepix.gg/embed/98'));
  assert.ok(masked.includes('•'));
  assert.equal(masked.includes('abcdef123456'), false);
  assert.equal(getLivePixAlertPositionClass('bottom'), 'bottom-2');
});

test('resolveAutoLivePixWidgetDimensions keeps auto card sleek and resolveLivePixOverlayBox honors custom dimensions', () => {
  const landscape = resolveAutoLivePixWidgetDimensions(1280, 720, { screenAspect: '16:9' });
  assert.equal(landscape.mode, 'landscape');
  assert.ok(landscape.widthPx > 500 && landscape.widthPx <= 640);
  assert.ok(landscape.heightPx >= 200 && landscape.heightPx <= 320);

  const portrait = resolveAutoLivePixWidgetDimensions(390, 720, { screenAspect: '9:16' });
  assert.equal(portrait.mode, 'portrait');
  assert.ok(portrait.widthPx <= 330);
  assert.ok(portrait.heightPx >= 92 && portrait.heightPx <= 185);
  assert.ok(portrait.widthPx < landscape.widthPx);

  const compactSplit = resolveAutoLivePixWidgetDimensions(390, 360, {
    screenAspect: '9:16',
    compact: true,
  });
  assert.ok(compactSplit.widthPx <= 330);
  assert.ok(compactSplit.heightPx <= Math.floor(360 * 0.36));

  const fallbackPortrait = resolveAutoLivePixWidgetDimensions(0, 0, { screenAspect: '9:16' });
  const fallbackLandscape = resolveAutoLivePixWidgetDimensions(0, 0, { screenAspect: '16:9' });
  assert.equal(fallbackPortrait.mode, 'portrait');
  assert.equal(fallbackLandscape.mode, 'landscape');
  assert.ok(fallbackLandscape.widthPx > fallbackPortrait.widthPx);

  const customBox = resolveLivePixOverlayBox(
    {
      ...createDefaultLivePixSettings(),
      enabled: true,
      sizeMode: 'custom',
      widgetWidthPx: 185,
      widgetHeightPx: 74,
      posXPct: 25,
      posYPct: 80,
    },
    390,
    720,
    { screenAspect: '9:16' },
  );
  assert.equal(customBox.sizeMode, 'custom');
  assert.equal(customBox.widthPx, 185);
  assert.equal(customBox.heightPx, 74);
  assert.equal(customBox.posXPct, 25);
  assert.equal(customBox.posYPct, 80);

  const previewScaled = resolvePreviewScaledDimensions(210, 100, 210, '9:16');
  assert.equal(previewScaled.widthPx, 105);
  assert.equal(previewScaled.heightPx, 50);

  const deviceScaled = resolvePreviewScaledDimensions(195, 100, 195, '9:16', 390);
  assert.equal(deviceScaled.widthPx, 98);
  assert.equal(deviceScaled.heightPx, 50);
});

test('resolveLivePixIframeTransform scales narrow and short LivePix containers proportionally without clipping', () => {
  const shortBar = resolveLivePixIframeTransform(232, 32);
  assert.ok(shortBar.scale < 1);
  assert.ok(shortBar.iframeWidthPx >= 440);
  assert.ok(shortBar.iframeHeightPx >= 139);
  assert.ok(Math.abs(shortBar.iframeWidthPx * shortBar.scale - 232) <= 1);
  assert.ok(Math.abs(shortBar.iframeHeightPx * shortBar.scale - 32) <= 1);

  const narrowBox = resolveLivePixIframeTransform(160, 120);
  assert.ok(narrowBox.scale < 1);
  assert.ok(narrowBox.iframeWidthPx >= 439);
  assert.ok(Math.abs(narrowBox.iframeWidthPx * narrowBox.scale - 160) <= 1);
  assert.ok(Math.abs(narrowBox.iframeHeightPx * narrowBox.scale - 120) <= 1);

  const previewMini = resolveLivePixIframeTransform(73, 16);
  assert.ok(previewMini.scale < 0.2);
  assert.ok(previewMini.iframeWidthPx >= 440);
  assert.ok(previewMini.iframeHeightPx >= 139);

  const largeBox = resolveLivePixIframeTransform(600, 200);
  assert.equal(largeBox.scale, 1);
  assert.equal(largeBox.iframeWidthPx, 600);
  assert.equal(largeBox.iframeHeightPx, 200);
});

test('containsLivePixCurrencySymbol, stripLivePixCurrencySymbols, sanitizeLivePixPayloadCurrency, and resolveLivePixEmbedIframeSrc detect and hide money symbols optionally', () => {
  const defaults = createDefaultLivePixSettings();
  assert.equal(defaults.hideCurrencySymbol, false);

  const enabledSettings = sanitizeLivePixSettings(defaults, { hideCurrencySymbol: true });
  assert.equal(enabledSettings.hideCurrencySymbol, true);

  assert.equal(containsLivePixCurrencySymbol('R$ 25,00'), true);
  assert.equal(containsLivePixCurrencySymbol('R$25,00'), true);
  assert.equal(containsLivePixCurrencySymbol('R$'), true);
  assert.equal(containsLivePixCurrencySymbol('$ 10.00'), true);
  assert.equal(containsLivePixCurrencySymbol('US$ 50,00'), true);
  assert.equal(containsLivePixCurrencySymbol('€ 15,00'), true);
  assert.equal(containsLivePixCurrencySymbol('Bora subir a torre!'), false);
  assert.equal(containsLivePixCurrencySymbol('https://livepix.gg/streamer'), false);

  // When hideCurrencySymbol = false, strings remain untouched
  assert.equal(stripLivePixCurrencySymbols('R$ 25,00', false), 'R$ 25,00');

  // When hideCurrencySymbol = true, money symbols are removed cleanly while numbers and text remain
  assert.equal(stripLivePixCurrencySymbols('R$ 25,00', true), '25,00');
  assert.equal(stripLivePixCurrencySymbols('R$25,00', true), '25,00');
  assert.equal(stripLivePixCurrencySymbols('R$ 250,00 / R$ 1.000,00', true), '250,00 / 1.000,00');
  assert.equal(
    stripLivePixCurrencySymbols('@alisson enviou R$ 15,00: Bora vencer!', true),
    '@alisson enviou 15,00: Bora vencer!',
  );
  assert.equal(stripLivePixCurrencySymbols('Meta: US$ 100.00', true), 'Meta: 100.00');
  assert.equal(stripLivePixCurrencySymbols('Doação $ 10,00', true), 'Doação 10,00');
  assert.equal(stripLivePixCurrencySymbols('R$', true), '');
  assert.equal(stripLivePixCurrencySymbols(' $ ', true), '');

  // Public display address respects hideCurrencySymbol option
  assert.equal(
    formatLivePixDisplayAddress('Pix a partir de R$ 5,00', { hideCurrencySymbol: false }),
    'Pix a partir de R$ 5,00',
  );
  assert.equal(
    formatLivePixDisplayAddress('Pix a partir de R$ 5,00', { hideCurrencySymbol: true }),
    'Pix a partir de 5,00',
  );

  // Payload sanitizer cleans LivePix API / WebSocket goal & alert objects
  const sanitizedPayload = sanitizeLivePixPayloadCurrency(
    {
      goal: { value: '1000.00', formatted: 'R$ 1.000,00', currency: 'BRL', currencySymbol: 'R$' },
      current: { value: '250.00', formatted: 'R$ 250,00', currency: 'BRL' },
      alertText: '@viewer enviou R$ 20,00',
      url: 'https://widget.livepix.gg/embed/abc12345',
    },
    true,
  );
  assert.equal(sanitizedPayload.goal.formatted, '1.000,00');
  assert.equal(sanitizedPayload.goal.currencySymbol, '');
  assert.equal(sanitizedPayload.current.formatted, '250,00');
  assert.equal(sanitizedPayload.alertText, '@viewer enviou 20,00');
  assert.equal(sanitizedPayload.url, 'https://widget.livepix.gg/embed/abc12345');

  // Iframe src resolver routes to same-origin /embed/:id?hideCurrency=1 only when hideCurrencySymbol is enabled
  assert.equal(
    resolveLivePixEmbedIframeSrc('https://widget.livepix.gg/embed/98abc123def456', false),
    'https://widget.livepix.gg/embed/98abc123def456',
  );
  assert.equal(
    resolveLivePixEmbedIframeSrc('https://widget.livepix.gg/embed/98abc123def456', true),
    '/embed/98abc123def456?hideCurrency=1',
  );
});

test('sanitizeAccountSettings persists and restores complete Visual Editor layout for cross-device profile sync', async () => {
  const { createDefaultAccountSettings, sanitizeAccountSettings } = await import('./authHelpers');
  const initial = createDefaultAccountSettings();

  const savedProfileSettings = sanitizeAccountSettings(initial, {
    broadcastFormat: '16:9',
    previewFormatMode: '16:9',
    studioSceneGame: 'community',
    studioShowGuides: false,
    cameraEnabledByDefault: true,
    cameraSplitPreset: 'balanced',
    cameraPosition: 'pip-bottom-right',
    cameraPipSizePct: 42.5,
    cameraHeightPct: 28.4,
    cameraSplitHeightPct: 48,
    cameraPosXPct: 81.2,
    cameraPosYPct: 73.6,
    cameraMirrored: false,
    cameraFacingMode: 'environment',
    livepix: {
      enabled: true,
      widgetUrl: 'https://widget.livepix.gg/embed/alert-custom-99',
      sizeMode: 'custom',
      widgetWidthPx: 410,
      widgetHeightPx: 145,
      alertPosition: 'center',
      posXPct: 34,
      posYPct: 22,
      goalEnabled: true,
      goalWidgetUrl: 'https://widget.livepix.gg/embed/goal-custom-88',
      goalSizeMode: 'custom',
      goalWidthPx: 330,
      goalHeightPx: 96,
      goalPosition: 'bottom',
      goalPosXPct: 64,
      goalPosYPct: 85,
      publicUrl: 'Pix a partir de R$ 5,00',
      showPublicAddress: true,
      buttonUrl: 'https://livepix.gg/meucanal',
      hideCurrencySymbol: true,
    },
    liveControlButtons: {
      pauseResume: { enabled: true, label: 'Pausar Jogo', resumeLabel: 'Continuar' },
      skipAlert: { enabled: true, label: 'Pular Pix' },
    },
  });

  assert.equal(savedProfileSettings.broadcastFormat, '16:9');
  assert.equal(savedProfileSettings.previewFormatMode, '16:9');
  assert.equal(savedProfileSettings.studioSceneGame, 'community');
  assert.equal(savedProfileSettings.studioShowGuides, false);
  assert.equal(savedProfileSettings.cameraEnabledByDefault, true);
  assert.equal(savedProfileSettings.cameraSplitPreset, 'balanced');
  assert.equal(savedProfileSettings.cameraPosition, 'pip-bottom-right');
  assert.equal(savedProfileSettings.cameraPipSizePct, 42.5);
  assert.equal(savedProfileSettings.cameraHeightPct, 28.4);
  assert.equal(savedProfileSettings.cameraSplitHeightPct, 48);
  assert.equal(savedProfileSettings.cameraPosXPct, 81.2);
  assert.equal(savedProfileSettings.cameraPosYPct, 73.6);
  assert.equal(savedProfileSettings.cameraMirrored, false);
  assert.equal(savedProfileSettings.cameraFacingMode, 'environment');
  assert.equal(savedProfileSettings.livepix?.enabled, true);
  assert.equal(savedProfileSettings.livepix?.widgetWidthPx, 410);
  assert.equal(savedProfileSettings.livepix?.widgetHeightPx, 145);
  assert.equal(savedProfileSettings.livepix?.posXPct, 34);
  assert.equal(savedProfileSettings.livepix?.posYPct, 22);
  assert.equal(savedProfileSettings.livepix?.goalEnabled, true);
  assert.equal(savedProfileSettings.livepix?.goalWidthPx, 330);
  assert.equal(savedProfileSettings.livepix?.goalHeightPx, 96);
  assert.equal(savedProfileSettings.livepix?.goalPosXPct, 64);
  assert.equal(savedProfileSettings.livepix?.goalPosYPct, 85);
  assert.equal(savedProfileSettings.livepix?.hideCurrencySymbol, true);
  assert.equal(savedProfileSettings.liveControlButtons?.pauseResume.enabled, true);
  assert.equal(savedProfileSettings.liveControlButtons?.pauseResume.label, 'Pausar Jogo');
  assert.equal(savedProfileSettings.liveControlButtons?.skipAlert.enabled, true);
  assert.equal(savedProfileSettings.liveControlButtons?.skipAlert.label, 'Pular Pix');
});

test('expanded LivePix alert and goal width presets span compact to wide sizes and resolve cleanly', () => {
  assert.deepEqual([...LIVEPIX_ALERT_WIDTH_PRESETS], [120, 200, 280, 360, 480, 640, 960, 1200]);
  assert.deepEqual([...LIVEPIX_GOAL_WIDTH_PRESETS], [140, 200, 260, 320, 360, 460, 640, 960]);

  const defaults = createDefaultLivePixSettings();
  for (const widthPx of LIVEPIX_ALERT_WIDTH_PRESETS) {
    const cfg = sanitizeLivePixSettings(defaults, {
      enabled: true,
      sizeMode: 'custom',
      widgetWidthPx: widthPx,
    });
    assert.equal(cfg.widgetWidthPx, widthPx);
    const box = resolveLivePixOverlayBox(cfg, 1280, 720, { screenAspect: '16:9' });
    assert.equal(box.widthPx, widthPx);
  }

  for (const goalWidthPx of LIVEPIX_GOAL_WIDTH_PRESETS) {
    const cfg = sanitizeLivePixSettings(defaults, {
      goalEnabled: true,
      goalSizeMode: 'custom',
      goalWidthPx,
    });
    assert.equal(cfg.goalWidthPx, goalWidthPx);
    const goalBox = resolveLivePixGoalOverlayBox(cfg, 1280, 720, { screenAspect: '16:9' });
    assert.equal(goalBox.widthPx, goalWidthPx);
  }
});

test('LivePix QR Code widget defaults, sanitization, auto/custom dimensions, and 3-widget coexistence', async () => {
  const { createDefaultAccountSettings, sanitizeAccountSettings } = await import('./authHelpers');
  const defaults = createDefaultLivePixSettings();

  assert.equal(defaults.qrEnabled, false);
  assert.equal(defaults.qrWidgetUrl, '');
  assert.equal(defaults.qrSizeMode, 'auto');
  assert.equal(defaults.qrWidthPx, LIVEPIX_DEFAULT_QR_WIDTH);
  assert.equal(defaults.qrHeightPx, LIVEPIX_DEFAULT_QR_HEIGHT);
  assert.equal(defaults.qrPosition, 'bottom');
  assert.equal(defaults.qrPosXPct, 86);
  assert.equal(defaults.qrPosYPct, null);
  assert.equal(isAnyLivePixWidgetEnabled(defaults), false);

  // Enabling ONLY QR Code marks LivePix active
  const qrOnly = sanitizeLivePixSettings(defaults, {
    qrEnabled: true,
    qrWidgetUrl: 'https://widget.livepix.gg/embed/qr-code-widget-001',
  });
  assert.equal(isAnyLivePixWidgetEnabled(qrOnly), true);
  assert.equal(qrOnly.qrWidgetUrl, 'https://widget.livepix.gg/embed/qr-code-widget-001');

  // Auto QR dimensions stay compact and square in portrait & landscape
  const autoPortrait = resolveAutoLivePixQrDimensions(420, 746, { screenAspect: '9:16' });
  assert.equal(autoPortrait.mode, 'portrait');
  assert.equal(autoPortrait.widthPx, autoPortrait.heightPx);
  assert.ok(autoPortrait.widthPx >= 96 && autoPortrait.widthPx <= 190);

  const autoLandscape = resolveAutoLivePixQrDimensions(1280, 720, { screenAspect: '16:9' });
  assert.equal(autoLandscape.mode, 'landscape');
  assert.equal(autoLandscape.widthPx, autoLandscape.heightPx);
  assert.ok(autoLandscape.widthPx >= 120 && autoLandscape.widthPx <= 240);

  // Presets & custom sizing resolve cleanly
  assert.deepEqual([...LIVEPIX_QR_WIDTH_PRESETS], [120, 160, 200, 220, 260, 320, 420]);
  const customQr = sanitizeLivePixSettings(qrOnly, {
    qrSizeMode: 'custom',
    qrWidthPx: 260,
    qrHeightPx: 260,
    qrPosition: 'top',
    qrPosXPct: 14,
    qrPosYPct: 18,
  });
  const qrBox = resolveLivePixQrOverlayBox(customQr, 1280, 720, { screenAspect: '16:9' });
  assert.equal(qrBox.sizeMode, 'custom');
  assert.equal(qrBox.widthPx, 260);
  assert.equal(qrBox.heightPx, 260);
  assert.equal(qrBox.alertPosition, 'top');
  assert.equal(qrBox.posXPct, 14);
  assert.equal(qrBox.posYPct, 18);

  // Invalid QR URL is ignored by sanitizer (keeps previous safe URL)
  const afterInvalidQr = sanitizeLivePixSettings(customQr, {
    qrWidgetUrl: 'https://evil.example/embed/phish',
  });
  assert.equal(afterInvalidQr.qrWidgetUrl, 'https://widget.livepix.gg/embed/qr-code-widget-001');

  // All 3 LivePix links (Alerta + Meta + QR Code) persist independently via sanitizeAccountSettings
  const persisted = sanitizeAccountSettings(createDefaultAccountSettings(), {
    livepix: {
      enabled: true,
      widgetUrl: 'https://widget.livepix.gg/embed/alert-111',
      goalEnabled: true,
      goalWidgetUrl: 'https://widget.livepix.gg/embed/goal-222',
      qrEnabled: true,
      qrWidgetUrl: 'https://widget.livepix.gg/embed/qr-333',
      qrSizeMode: 'custom',
      qrWidthPx: 200,
      qrHeightPx: 200,
      qrPosXPct: 88,
      qrPosYPct: 82,
    },
  });
  assert.equal(persisted.livepix?.enabled, true);
  assert.equal(persisted.livepix?.widgetUrl, 'https://widget.livepix.gg/embed/alert-111');
  assert.equal(persisted.livepix?.goalEnabled, true);
  assert.equal(persisted.livepix?.goalWidgetUrl, 'https://widget.livepix.gg/embed/goal-222');
  assert.equal(persisted.livepix?.qrEnabled, true);
  assert.equal(persisted.livepix?.qrWidgetUrl, 'https://widget.livepix.gg/embed/qr-333');
  assert.equal(persisted.livepix?.qrWidthPx, 200);
  assert.equal(persisted.livepix?.qrHeightPx, 200);
  assert.equal(persisted.livepix?.qrPosXPct, 88);
  assert.equal(persisted.livepix?.qrPosYPct, 82);
});
