import type express from 'express';
import type { UserAccountPublic } from '../types/account.ts';
import type { LivePixUserSettings } from '../types/livepix.ts';
import {
  createDefaultLivePixSettings,
  sanitizeLivePixSettings,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from '../utils/livepixHelpers.ts';
import type { AccountStore } from './accountStore.ts';

export interface RegisterLivePixRoutesOptions {
  app: express.Express;
  accountStore: AccountStore;
  requireAuthenticatedAccountAsync: (
    req: express.Request,
    res: express.Response,
  ) => Promise<UserAccountPublic | null>;
  isTrustedMutationOrigin: (req: express.Request) => boolean;
  checkMutationRateLimit: (ip: string) => boolean;
}

export function registerLivePixRoutes({
  app,
  accountStore,
  requireAuthenticatedAccountAsync,
  isTrustedMutationOrigin,
  checkMutationRateLimit,
}: RegisterLivePixRoutesOptions) {
  // 1. LivePix widget link status & saved settings for authenticated account
  app.get('/api/livepix/status', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const settings = sanitizeLivePixSettings(account.settings.livepix, undefined);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      settings,
    });
  });

  // 2. Save LivePix widget link configuration (persisted in account.settings.livepix)
  app.put('/api/livepix/config', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(ip)) {
      res.status(429).json({ ok: false, error: 'Muitas alterações em sequência. Aguarde instantes.' });
      return;
    }

    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (body.widgetUrl !== undefined) {
      const checked = validateLivePixWidgetUrl(body.widgetUrl);
      if (!checked.ok) {
        res.status(400).json({ ok: false, error: checked.error });
        return;
      }
    }
    if (body.goalWidgetUrl !== undefined) {
      const checkedGoal = validateLivePixWidgetUrl(body.goalWidgetUrl);
      if (!checkedGoal.ok) {
        res.status(400).json({ ok: false, error: checkedGoal.error });
        return;
      }
    }
    if (body.qrWidgetUrl !== undefined) {
      const checkedQr = validateLivePixWidgetUrl(body.qrWidgetUrl);
      if (!checkedQr.ok) {
        res.status(400).json({ ok: false, error: checkedQr.error });
        return;
      }
    }
    if (body.publicUrl !== undefined) {
      const checkedPublic = validateLivePixPublicUrl(body.publicUrl);
      if (!checkedPublic.ok) {
        res.status(400).json({ ok: false, error: checkedPublic.error });
        return;
      }
    }
    if (body.buttonUrl !== undefined) {
      const checkedButton = validateLivePixButtonUrl(body.buttonUrl);
      if (!checkedButton.ok) {
        res.status(400).json({ ok: false, error: checkedButton.error });
        return;
      }
    }

    const nextLivePix = sanitizeLivePixSettings(
      account.settings.livepix,
      body as Partial<Record<keyof LivePixUserSettings, unknown>>,
    );

    const updated = await accountStore.updateSettingsAsync(account.id, {
      livepix: nextLivePix,
    });
    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      account: updated.account,
      settings: updated.account.settings.livepix ?? createDefaultLivePixSettings(),
    });
  });
}
