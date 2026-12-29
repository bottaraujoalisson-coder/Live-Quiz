import type { AdminHoursBackupRow, UserAccountPublic } from '../types/account.ts';
import { formatSecondsHMS } from '../utils/hoursHelpers.ts';

export const ADMIN_HOURS_BACKUP_COLUMNS = [
  'id_antigo',
  'email',
  'nome',
  'arroba_atual',
  'horas_restantes',
  'plano_ativo',
  'status',
  'data_ultimo_acesso',
] as const;

export const ADMIN_HOURS_BACKUP_SQL_QUERY = `SELECT
  a.id AS id_antigo,
  a.email AS email,
  a.display_name AS nome,
  COALESCE(
    NULLIF(trim(both '@' from COALESCE(a.tiktok_binding->>'username', '')), ''),
    NULLIF(trim(both '@' from COALESCE(a.settings->>'tiktokUsername', '')), ''),
    ''
  ) AS arroba_atual,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'ILIMITADO'
    ELSE (
      LPAD((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) / 3600)::text, 2, '0')
      || ':' ||
      LPAD(((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) % 3600) / 60)::text, 2, '0')
      || ':' ||
      LPAD((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) % 60)::text, 2, '0')
    )
  END AS horas_restantes,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'Admin Ilimitado'
    WHEN EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(a.metrics->'wallet'->'orders', '[]'::jsonb)) ord
      WHERE ord->>'status' = 'approved'
    ) THEN (
      SELECT ord->>'packageName'
      FROM jsonb_array_elements(COALESCE(a.metrics->'wallet'->'orders', '[]'::jsonb)) ord
      WHERE ord->>'status' = 'approved'
      ORDER BY COALESCE((ord->>'creditedAt')::bigint, (ord->>'updatedAt')::bigint, 0) DESC
      LIMIT 1
    )
    WHEN COALESCE((a.metrics->'timeWallet'->>'freeTrialGrantedAt')::bigint, 0) > 0
      AND GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0
      THEN 'Bônus Inicial (1h)'
    WHEN GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0
      THEN 'Saldo Administrativo / Avulso'
    ELSE 'Sem plano ativo'
  END AS plano_ativo,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'admin'
    WHEN a.metrics->'timeWallet'->'activeSession' IS NOT NULL
      AND jsonb_typeof(a.metrics->'timeWallet'->'activeSession') = 'object' THEN 'em_live'
    WHEN GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0 THEN 'ativo'
    ELSE 'sem_saldo'
  END AS status,
  TO_CHAR(
    TO_TIMESTAMP(
      GREATEST(
        COALESCE((SELECT MAX(s.created_at) FROM public.app_sessions s WHERE s.user_id = a.id), 0),
        COALESCE((a.metrics->>'lastLiveAt')::bigint, 0),
        COALESCE(a.created_at, 0)
      ) / 1000.0
    ) AT TIME ZONE 'America/Sao_Paulo',
    'YYYY-MM-DD HH24:MI:SS'
  ) AS data_ultimo_acesso
FROM public.app_accounts a
WHERE a.id NOT LIKE '__t_%'
ORDER BY a.created_at ASC;`;

function formatBackupTimestampBrazil(tsMs: number): string {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(tsMs));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`;
  } catch {
    return new Date(tsMs).toISOString().replace('T', ' ').slice(0, 19);
  }
}

export function buildAdminHoursBackupRow(
  account: UserAccountPublic,
  latestSessionAtMs?: number,
): AdminHoursBackupRow {
  const availSec = Math.max(0, Math.floor(account.timeWallet?.availableSeconds ?? 0));
  const rawHandle = (
    account.tiktokUsername ||
    account.tiktokBinding?.username ||
    account.settings?.tiktokUsername ||
    ''
  )
    .trim()
    .replace(/^@+/, '');

  const approvedOrders = (account.wallet?.orders ?? [])
    .filter((o) => o.status === 'approved')
    .sort((a, b) => (b.creditedAt || b.updatedAt || 0) - (a.creditedAt || a.updatedAt || 0));

  let planoAtivo = 'Sem plano ativo';
  if (account.isAdmin || account.unlimitedAccess) {
    planoAtivo = 'Admin Ilimitado';
  } else if (approvedOrders.length > 0 && approvedOrders[0].packageName) {
    planoAtivo = approvedOrders[0].packageName;
  } else if (account.timeWallet?.freeTrialGrantedAt && availSec > 0) {
    planoAtivo = 'Bônus Inicial (1h)';
  } else if (availSec > 0) {
    planoAtivo = 'Saldo Administrativo / Avulso';
  }

  let status = 'sem_saldo';
  if (account.isAdmin || account.unlimitedAccess) {
    status = 'admin';
  } else if (account.timeWallet?.activeSession) {
    status = 'em_live';
  } else if (availSec > 0) {
    status = 'ativo';
  }

  const lastAccessTs = Math.max(
    latestSessionAtMs || 0,
    account.lastLoginAt || 0,
    account.metrics?.lastLiveAt || 0,
    account.createdAt || 0,
  );

  return {
    id_antigo: account.id,
    email: account.email,
    nome: account.displayName,
    arroba_atual: rawHandle ? `@${rawHandle}` : '',
    horas_restantes:
      account.isAdmin || account.unlimitedAccess ? 'ILIMITADO' : formatSecondsHMS(availSec),
    plano_ativo: planoAtivo,
    status,
    data_ultimo_acesso: formatBackupTimestampBrazil(lastAccessTs),
    availableSeconds: availSec,
    tiktokOpenId: account.tiktokOpenId ?? null,
    authProvider: account.tiktokOpenId ? 'tiktok_oauth' : 'legacy_email',
  };
}

/**
 * Escapes CSV cell for semicolon-delimited Excel/Google Sheets exports and guards against
 * spreadsheet formula injection (=, +, -, @, \t, \r leading characters).
 */
export function escapeCsvCell(rawValue: unknown): string {
  let str = String(rawValue ?? '');
  // Neutralize spreadsheet formula triggers unless it's a benign TikTok @handle display
  // Wait: Excel treats leading `@` as a formula trigger in some locales (e.g. `@SUM(...)`),
  // so neutralize leading =, +, -, @, \t, \r safely except keep handle clean without leading `@` or quote safely.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const needsQuotes = /[;"\r\n]/.test(str);
  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAdminHoursBackupCsv(rows: AdminHoursBackupRow[]): string {
  const header = ADMIN_HOURS_BACKUP_COLUMNS.join(';');
  const lines = rows.map((row) =>
    [
      row.id_antigo,
      row.email,
      row.nome,
      // Export clean handle (without leading @ so Excel never triggers formula parsing)
      row.arroba_atual.replace(/^@+/, ''),
      row.horas_restantes,
      row.plano_ativo,
      row.status,
      row.data_ultimo_acesso,
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(';'),
  );
  // UTF-8 BOM + CRLF line endings for seamless Excel / Google Sheets opening
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}
