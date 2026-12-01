import type {
  ActiveLiveSessionState,
  HourAuditAction,
  HourAuditEntry,
  LiveHoursWallet,
  LiveSessionUsageRecord,
} from '../types/account.ts';

export const FREE_SIGNUP_HOURS = 6;
export const FREE_SIGNUP_SECONDS = FREE_SIGNUP_HOURS * 3600; // 21,600 seconds
export const MAX_SINGLE_HEARTBEAT_GAP_SECONDS = 60;
export const MAX_USAGE_HISTORY_ENTRIES = 50;
export const MAX_AUDIT_LOG_ENTRIES = 120;

function makeAuditId(action: HourAuditAction, timestamp: number): string {
  return `aud_${action}_${timestamp}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyTimeWallet(): LiveHoursWallet {
  return {
    availableSeconds: 0,
    totalGrantedSeconds: 0,
    totalUsedSeconds: 0,
    freeTrialGrantedAt: null,
    activeSession: null,
    usageHistory: [],
    auditLogs: [],
  };
}

export function createInitialFreeTrialTimeWallet(now = Date.now()): LiveHoursWallet {
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  return {
    availableSeconds: FREE_SIGNUP_SECONDS,
    totalGrantedSeconds: FREE_SIGNUP_SECONDS,
    totalUsedSeconds: 0,
    freeTrialGrantedAt: safeNow,
    activeSession: null,
    usageHistory: [],
    auditLogs: [
      {
        id: makeAuditId('signup_free_grant', safeNow),
        action: 'signup_free_grant',
        deltaSeconds: FREE_SIGNUP_SECONDS,
        balanceAfterSeconds: FREE_SIGNUP_SECONDS,
        timestamp: safeNow,
        reason: `Bônus automático de boas-vindas (${FREE_SIGNUP_HOURS} horas gratuitas no cadastro).`,
        actor: 'system',
      },
    ],
  };
}

export function grantFreeSignupHoursOnce(
  current: LiveHoursWallet | null | undefined,
  now = Date.now(),
): { wallet: LiveHoursWallet; granted: boolean } {
  const safe = sanitizeTimeWallet(current);
  if (safe.freeTrialGrantedAt !== null) {
    return { wallet: safe, granted: false };
  }
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  const nextBalance = safe.availableSeconds + FREE_SIGNUP_SECONDS;
  const auditEntry: HourAuditEntry = {
    id: makeAuditId('signup_free_grant', safeNow),
    action: 'signup_free_grant',
    deltaSeconds: FREE_SIGNUP_SECONDS,
    balanceAfterSeconds: nextBalance,
    timestamp: safeNow,
    reason: `Concessão única automática de ${FREE_SIGNUP_HOURS} horas gratuitas no cadastro.`,
    actor: 'system',
  };
  return {
    granted: true,
    wallet: {
      ...safe,
      availableSeconds: nextBalance,
      totalGrantedSeconds: safe.totalGrantedSeconds + FREE_SIGNUP_SECONDS,
      freeTrialGrantedAt: safeNow,
      auditLogs: [auditEntry, ...safe.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
    },
  };
}

export function sanitizeTimeWallet(raw: unknown): LiveHoursWallet {
  if (!raw || typeof raw !== 'object') {
    return createEmptyTimeWallet();
  }
  const obj = raw as Record<string, unknown>;
  const availableSeconds =
    typeof obj.availableSeconds === 'number' && Number.isFinite(obj.availableSeconds)
      ? Math.max(0, Math.floor(obj.availableSeconds))
      : 0;
  const totalGrantedSeconds =
    typeof obj.totalGrantedSeconds === 'number' && Number.isFinite(obj.totalGrantedSeconds)
      ? Math.max(0, Math.floor(obj.totalGrantedSeconds))
      : availableSeconds;
  const totalUsedSeconds =
    typeof obj.totalUsedSeconds === 'number' && Number.isFinite(obj.totalUsedSeconds)
      ? Math.max(0, Math.floor(obj.totalUsedSeconds))
      : 0;
  const freeTrialGrantedAt =
    typeof obj.freeTrialGrantedAt === 'number' && Number.isFinite(obj.freeTrialGrantedAt)
      ? Math.trunc(obj.freeTrialGrantedAt)
      : null;

  let activeSession: ActiveLiveSessionState | null = null;
  if (obj.activeSession && typeof obj.activeSession === 'object') {
    const sess = obj.activeSession as Record<string, unknown>;
    const sessionId = typeof sess.sessionId === 'string' ? sess.sessionId.trim().slice(0, 80) : '';
    const tiktokUsername =
      typeof sess.tiktokUsername === 'string' ? sess.tiktokUsername.trim().slice(0, 40) : '';
    const startedAt =
      typeof sess.startedAt === 'number' && Number.isFinite(sess.startedAt)
        ? Math.trunc(sess.startedAt)
        : 0;
    if (sessionId && tiktokUsername && startedAt > 0) {
      activeSession = {
        sessionId,
        tiktokUsername,
        roomId: typeof sess.roomId === 'string' && sess.roomId ? sess.roomId.slice(0, 80) : null,
        startedAt,
        lastHeartbeatAt:
          typeof sess.lastHeartbeatAt === 'number' && Number.isFinite(sess.lastHeartbeatAt)
            ? Math.trunc(sess.lastHeartbeatAt)
            : startedAt,
        lastBillingAt:
          typeof sess.lastBillingAt === 'number' && Number.isFinite(sess.lastBillingAt)
            ? Math.trunc(sess.lastBillingAt)
            : startedAt,
        pausedAt:
          typeof sess.pausedAt === 'number' && Number.isFinite(sess.pausedAt)
            ? Math.trunc(sess.pausedAt)
            : null,
        status: sess.status === 'paused_reconnect' ? 'paused_reconnect' : 'active',
        billedSeconds:
          typeof sess.billedSeconds === 'number' && Number.isFinite(sess.billedSeconds)
            ? Math.max(0, Math.floor(sess.billedSeconds))
            : 0,
        reconnectCount:
          typeof sess.reconnectCount === 'number' && Number.isFinite(sess.reconnectCount)
            ? Math.max(0, Math.floor(sess.reconnectCount))
            : 0,
        lastDisconnectReason:
          typeof sess.lastDisconnectReason === 'string' && sess.lastDisconnectReason
            ? sess.lastDisconnectReason.slice(0, 200)
            : null,
      };
    }
  }

  const usageHistory: LiveSessionUsageRecord[] = Array.isArray(obj.usageHistory)
    ? obj.usageHistory
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, MAX_USAGE_HISTORY_ENTRIES)
        .map((item) => ({
          sessionId: String(item.sessionId || '').slice(0, 80),
          tiktokUsername: String(item.tiktokUsername || '').slice(0, 40),
          startedAt:
            typeof item.startedAt === 'number' && Number.isFinite(item.startedAt)
              ? Math.trunc(item.startedAt)
              : 0,
          endedAt:
            typeof item.endedAt === 'number' && Number.isFinite(item.endedAt)
              ? Math.trunc(item.endedAt)
              : 0,
          billedSeconds:
            typeof item.billedSeconds === 'number' && Number.isFinite(item.billedSeconds)
              ? Math.max(0, Math.floor(item.billedSeconds))
              : 0,
          reconnectCount:
            typeof item.reconnectCount === 'number' && Number.isFinite(item.reconnectCount)
              ? Math.max(0, Math.floor(item.reconnectCount))
              : 0,
          endReason: String(item.endReason || 'Sessão encerrada').slice(0, 200),
        }))
        .filter((item) => Boolean(item.sessionId && item.tiktokUsername))
    : [];

  const auditLogs: HourAuditEntry[] = Array.isArray(obj.auditLogs)
    ? obj.auditLogs
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, MAX_AUDIT_LOG_ENTRIES)
        .map((item) => ({
          id: String(item.id || '').slice(0, 80),
          action: (typeof item.action === 'string'
            ? item.action
            : 'admin_adjustment') as HourAuditAction,
          deltaSeconds:
            typeof item.deltaSeconds === 'number' && Number.isFinite(item.deltaSeconds)
              ? Math.trunc(item.deltaSeconds)
              : 0,
          balanceAfterSeconds:
            typeof item.balanceAfterSeconds === 'number' && Number.isFinite(item.balanceAfterSeconds)
              ? Math.max(0, Math.floor(item.balanceAfterSeconds))
              : 0,
          timestamp:
            typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
              ? Math.trunc(item.timestamp)
              : 0,
          reason: String(item.reason || '').slice(0, 240),
          actor: typeof item.actor === 'string' ? item.actor.slice(0, 120) : undefined,
          sessionId: typeof item.sessionId === 'string' ? item.sessionId.slice(0, 80) : undefined,
          tiktokUsername:
            typeof item.tiktokUsername === 'string' ? item.tiktokUsername.slice(0, 40) : undefined,
        }))
        .filter((item) => Boolean(item.id && item.timestamp > 0))
    : [];

  return {
    availableSeconds,
    totalGrantedSeconds,
    totalUsedSeconds,
    freeTrialGrantedAt,
    activeSession,
    usageHistory,
    auditLogs,
  };
}

export function startServerLiveSession(
  current: LiveHoursWallet,
  params: {
    sessionId: string;
    tiktokUsername: string;
    roomId?: string | null;
    unlimited?: boolean;
  },
  now = Date.now(),
):
  | { ok: true; wallet: LiveHoursWallet; reusedExisting: boolean }
  | { ok: false; error: string } {
  const wallet = sanitizeTimeWallet(current);
  const isUnlimited = Boolean(params.unlimited);
  if (!isUnlimited && wallet.availableSeconds <= 0) {
    return {
      ok: false,
      error:
        'Saldo de horas insuficiente (00:00:00). Adquira créditos ou solicite liberação antes de iniciar uma transmissão.',
    };
  }
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  const cleanUser = params.tiktokUsername.trim().replace(/^@+/, '').toLowerCase();
  if (!cleanUser) {
    return { ok: false, error: 'Informe um usuário do TikTok válido.' };
  }

  // Prevent duplicate sessions if the same stream reconnects or re-submits start
  if (wallet.activeSession) {
    const existing = wallet.activeSession;
    if (existing.tiktokUsername.toLowerCase() === cleanUser) {
      const resumed = resumeServerLiveSession(wallet, safeNow, params.roomId ?? existing.roomId);
      return { ok: true, wallet: resumed, reusedExisting: true };
    }
    // Close stale previous session cleanly without charging offline time
    const closedPrev = endServerLiveSession(
      wallet,
      `Encerrada automaticamente ao iniciar live em @${cleanUser}.`,
      safeNow,
      false,
      isUnlimited,
    );
    return startServerLiveSession(closedPrev, params, safeNow);
  }

  const nextSession: ActiveLiveSessionState = {
    sessionId: params.sessionId,
    tiktokUsername: cleanUser,
    roomId: params.roomId ?? null,
    startedAt: safeNow,
    lastHeartbeatAt: safeNow,
    lastBillingAt: safeNow,
    pausedAt: null,
    status: 'active',
    billedSeconds: 0,
    reconnectCount: 0,
    lastDisconnectReason: null,
  };

  const auditEntry: HourAuditEntry = {
    id: makeAuditId('session_start', safeNow),
    action: 'session_start',
    deltaSeconds: 0,
    balanceAfterSeconds: wallet.availableSeconds,
    timestamp: safeNow,
    reason: `Transmissão iniciada em @${cleanUser}.`,
    actor: 'system',
    sessionId: nextSession.sessionId,
    tiktokUsername: cleanUser,
  };

  return {
    ok: true,
    reusedExisting: false,
    wallet: {
      ...wallet,
      activeSession: nextSession,
      auditLogs: [auditEntry, ...wallet.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
    },
  };
}

export function heartbeatServerLiveSession(
  current: LiveHoursWallet,
  params: {
    now?: number;
    isUpstreamHealthy: boolean;
    maxBillableGapSeconds?: number;
    roomId?: string | null;
    unlimited?: boolean;
  },
): {
  wallet: LiveHoursWallet;
  billedDeltaSeconds: number;
  exhausted: boolean;
  changed: boolean;
} {
  const wallet = sanitizeTimeWallet(current);
  const isUnlimited = Boolean(params.unlimited);
  const now =
    typeof params.now === 'number' && Number.isFinite(params.now) && params.now > 0
      ? Math.trunc(params.now)
      : Date.now();
  const sess = wallet.activeSession;
  if (!sess) {
    return {
      wallet,
      billedDeltaSeconds: 0,
      exhausted: !isUnlimited && wallet.availableSeconds <= 0,
      changed: false,
    };
  }

  if (!params.isUpstreamHealthy || sess.status !== 'active') {
    // Keep session alive with paused billing so temporary outages never consume user hours
    if (sess.lastHeartbeatAt === now) {
      return {
        wallet,
        billedDeltaSeconds: 0,
        exhausted: !isUnlimited && wallet.availableSeconds <= 0,
        changed: false,
      };
    }
    return {
      wallet: {
        ...wallet,
        activeSession: {
          ...sess,
          lastHeartbeatAt: now,
          roomId: params.roomId ?? sess.roomId,
        },
      },
      billedDeltaSeconds: 0,
      exhausted: !isUnlimited && wallet.availableSeconds <= 0,
      changed: true,
    };
  }

  const maxGap = Math.max(5, Math.floor(params.maxBillableGapSeconds ?? MAX_SINGLE_HEARTBEAT_GAP_SECONDS));
  const rawElapsedSec = Math.floor(Math.max(0, now - sess.lastBillingAt) / 1000);
  if (rawElapsedSec <= 0) {
    return {
      wallet: {
        ...wallet,
        activeSession: {
          ...sess,
          lastHeartbeatAt: now,
          roomId: params.roomId ?? sess.roomId,
        },
      },
      billedDeltaSeconds: 0,
      exhausted: !isUnlimited && wallet.availableSeconds <= 0,
      changed: now - sess.lastHeartbeatAt >= 5000,
    };
  }

  const billableSec = Math.min(rawElapsedSec, maxGap);
  const nextLastBillingAt =
    rawElapsedSec > maxGap ? now : sess.lastBillingAt + billableSec * 1000;

  if (isUnlimited) {
    const nextSession: ActiveLiveSessionState = {
      ...sess,
      roomId: params.roomId ?? sess.roomId,
      lastHeartbeatAt: now,
      lastBillingAt: nextLastBillingAt,
      billedSeconds: sess.billedSeconds + billableSec,
    };
    return {
      wallet: {
        ...wallet,
        totalUsedSeconds: wallet.totalUsedSeconds + billableSec,
        activeSession: nextSession,
      },
      billedDeltaSeconds: 0,
      exhausted: false,
      changed: billableSec > 0 || now - sess.lastHeartbeatAt >= 5000,
    };
  }

  const actualDeducted = Math.min(billableSec, wallet.availableSeconds);
  const nextAvailable = Math.max(0, wallet.availableSeconds - actualDeducted);
  const nextSession: ActiveLiveSessionState = {
    ...sess,
    roomId: params.roomId ?? sess.roomId,
    lastHeartbeatAt: now,
    lastBillingAt: nextLastBillingAt,
    billedSeconds: sess.billedSeconds + actualDeducted,
  };

  const nextWallet: LiveHoursWallet = {
    ...wallet,
    availableSeconds: nextAvailable,
    totalUsedSeconds: wallet.totalUsedSeconds + actualDeducted,
    activeSession: nextSession,
  };

  if (nextAvailable <= 0) {
    const finalized = endServerLiveSession(
      nextWallet,
      'Saldo de horas zerado durante transmissão ao vivo.',
      now,
      true,
    );
    return {
      wallet: finalized,
      billedDeltaSeconds: actualDeducted,
      exhausted: true,
      changed: true,
    };
  }

  return {
    wallet: nextWallet,
    billedDeltaSeconds: actualDeducted,
    exhausted: false,
    changed: actualDeducted > 0 || now - sess.lastHeartbeatAt >= 5000,
  };
}

export function pauseServerLiveSession(
  current: LiveHoursWallet,
  reason: string,
  now = Date.now(),
  unlimited = false,
): { wallet: LiveHoursWallet; changed: boolean } {
  const wallet = sanitizeTimeWallet(current);
  const sess = wallet.activeSession;
  if (!sess) return { wallet, changed: false };
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  if (sess.status === 'paused_reconnect') {
    return { wallet, changed: false };
  }

  // Flush any whole seconds accrued while healthy immediately prior to pausing
  const rawElapsed = Math.floor(Math.max(0, safeNow - sess.lastBillingAt) / 1000);
  const elapsedClamped = Math.min(rawElapsed, MAX_SINGLE_HEARTBEAT_GAP_SECONDS);
  const billableBeforePause = unlimited
    ? 0
    : Math.min(elapsedClamped, wallet.availableSeconds);
  const nextAvailable = unlimited
    ? wallet.availableSeconds
    : Math.max(0, wallet.availableSeconds - billableBeforePause);
  const sessionDurationDelta = unlimited ? elapsedClamped : billableBeforePause;

  const pausedSession: ActiveLiveSessionState = {
    ...sess,
    status: 'paused_reconnect',
    pausedAt: safeNow,
    lastHeartbeatAt: safeNow,
    lastBillingAt: safeNow,
    billedSeconds: sess.billedSeconds + sessionDurationDelta,
    lastDisconnectReason: reason.slice(0, 200),
  };

  const auditEntry: HourAuditEntry = {
    id: makeAuditId('session_pause', safeNow),
    action: 'session_pause',
    deltaSeconds: -billableBeforePause,
    balanceAfterSeconds: nextAvailable,
    timestamp: safeNow,
    reason: `Cobrança pausada automaticamente (${reason.slice(0, 140)}).`,
    actor: 'system',
    sessionId: sess.sessionId,
    tiktokUsername: sess.tiktokUsername,
  };

  return {
    changed: true,
    wallet: {
      ...wallet,
      availableSeconds: nextAvailable,
      totalUsedSeconds: wallet.totalUsedSeconds + sessionDurationDelta,
      activeSession: pausedSession,
      auditLogs: [auditEntry, ...wallet.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
    },
  };
}

export function resumeServerLiveSession(
  current: LiveHoursWallet,
  now = Date.now(),
  roomId?: string | null,
): LiveHoursWallet {
  const wallet = sanitizeTimeWallet(current);
  const sess = wallet.activeSession;
  if (!sess) return wallet;
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  if (sess.status === 'active') {
    return {
      ...wallet,
      activeSession: {
        ...sess,
        roomId: roomId ?? sess.roomId,
        lastHeartbeatAt: safeNow,
      },
    };
  }

  const nextSession: ActiveLiveSessionState = {
    ...sess,
    status: 'active',
    pausedAt: null,
    lastHeartbeatAt: safeNow,
    // Reset billing anchor to resume timestamp so offline outage gap is NEVER billed
    lastBillingAt: safeNow,
    roomId: roomId ?? sess.roomId,
    reconnectCount: sess.reconnectCount + 1,
    lastDisconnectReason: null,
  };

  const auditEntry: HourAuditEntry = {
    id: makeAuditId('session_resume', safeNow),
    action: 'session_resume',
    deltaSeconds: 0,
    balanceAfterSeconds: wallet.availableSeconds,
    timestamp: safeNow,
    reason: `Sessão recuperada em @${sess.tiktokUsername} após reconexão (#${nextSession.reconnectCount}).`,
    actor: 'system',
    sessionId: sess.sessionId,
    tiktokUsername: sess.tiktokUsername,
  };

  return {
    ...wallet,
    activeSession: nextSession,
    auditLogs: [auditEntry, ...wallet.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
  };
}

export function endServerLiveSession(
  current: LiveHoursWallet,
  reason = 'Transmissão encerrada pelo streamer.',
  now = Date.now(),
  exhausted = false,
  unlimited = false,
): LiveHoursWallet {
  const wallet = sanitizeTimeWallet(current);
  const sess = wallet.activeSession;
  if (!sess) return wallet;
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();

  let finalAvailable = wallet.availableSeconds;
  let finalUsed = wallet.totalUsedSeconds;
  let finalSessionBilled = sess.billedSeconds;

  if (sess.status === 'active' && !exhausted) {
    const rawElapsed = Math.floor(Math.max(0, safeNow - sess.lastBillingAt) / 1000);
    const clampedElapsed = Math.min(rawElapsed, MAX_SINGLE_HEARTBEAT_GAP_SECONDS);
    if (unlimited) {
      finalUsed += clampedElapsed;
      finalSessionBilled += clampedElapsed;
    } else {
      const flushable = Math.min(clampedElapsed, finalAvailable);
      finalAvailable = Math.max(0, finalAvailable - flushable);
      finalUsed += flushable;
      finalSessionBilled += flushable;
    }
  }

  const historyRecord: LiveSessionUsageRecord = {
    sessionId: sess.sessionId,
    tiktokUsername: sess.tiktokUsername,
    startedAt: sess.startedAt,
    endedAt: Math.max(sess.startedAt, safeNow),
    billedSeconds: finalSessionBilled,
    reconnectCount: sess.reconnectCount,
    endReason: reason.slice(0, 200),
  };

  const auditAction: HourAuditAction =
    !unlimited && (exhausted || finalAvailable <= 0) ? 'session_exhausted' : 'session_end';
  const auditEntry: HourAuditEntry = {
    id: makeAuditId(auditAction, safeNow),
    action: auditAction,
    deltaSeconds: 0,
    balanceAfterSeconds: finalAvailable,
    timestamp: safeNow,
    reason: `${reason.slice(0, 140)} (consumo total da sessão: ${formatSecondsHMS(finalSessionBilled)}).`,
    actor: exhausted && !unlimited ? 'system' : 'streamer',
    sessionId: sess.sessionId,
    tiktokUsername: sess.tiktokUsername,
  };

  return {
    ...wallet,
    availableSeconds: finalAvailable,
    totalUsedSeconds: finalUsed,
    activeSession: null,
    usageHistory: [historyRecord, ...wallet.usageHistory].slice(0, MAX_USAGE_HISTORY_ENTRIES),
    auditLogs: [auditEntry, ...wallet.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
  };
}

export function adjustTimeWalletAdmin(
  current: LiveHoursWallet,
  params: {
    deltaSeconds: number;
    reason: string;
    actorEmail: string;
  },
  now = Date.now(),
): { ok: true; wallet: LiveHoursWallet } | { ok: false; error: string } {
  const wallet = sanitizeTimeWallet(current);
  const delta = Math.trunc(params.deltaSeconds);
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, error: 'Informe um ajuste diferente de zero.' };
  }
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'Informe o motivo do ajuste administrativo (mínimo 3 caracteres).' };
  }
  const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  const nextAvailable = Math.max(0, wallet.availableSeconds + delta);
  const nextGranted = delta > 0 ? wallet.totalGrantedSeconds + delta : wallet.totalGrantedSeconds;

  const auditEntry: HourAuditEntry = {
    id: makeAuditId('admin_adjustment', safeNow),
    action: 'admin_adjustment',
    deltaSeconds: nextAvailable - wallet.availableSeconds,
    balanceAfterSeconds: nextAvailable,
    timestamp: safeNow,
    reason: cleanReason.slice(0, 240),
    actor: params.actorEmail.slice(0, 120),
  };

  return {
    ok: true,
    wallet: {
      ...wallet,
      availableSeconds: nextAvailable,
      totalGrantedSeconds: nextGranted,
      auditLogs: [auditEntry, ...wallet.auditLogs].slice(0, MAX_AUDIT_LOG_ENTRIES),
    },
  };
}

export function formatSecondsHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHoursCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(safe % 60).padStart(2, '0')}s`;
  }
  return `${safe}s`;
}
