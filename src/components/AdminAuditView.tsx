import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  AtSign,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  Gift,
  Handshake,
  KeyRound,
  Play,
  Radio,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
  Eye,
  Link2,
} from 'lucide-react';
import type {
  AdminHoursBackupRow,
  LegacyHoursTransferRecord,
  PartnershipRequestRecord,
  PartnershipStatus,
  PlatformSystemEventRecord,
  UserAccountPublic,
} from '../types/account';
import { adminUpdateUserTikTokUsername } from '../utils/accountApi';
import { copyTextToClipboard } from '../utils/clipboard';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import { resolveAccountBoundHandle } from '../utils/tiktokBindingRules';
import {
  DEFAULT_CREDIT_PACKAGES,
  type CreditPackageOverride,
  setRuntimeCreditPackages,
} from '../utils/paymentsHelpers';
import {
  type ConfigurableGiftGameId,
  type DefaultGameGiftsMap,
  type GlobalGiftConfigItem,
  createDefaultGlobalGiftConfigs,
  sanitizeDefaultGameGiftsMap,
  setRuntimeDefaultGameGifts,
} from '../utils/globalGiftConfig';
import { GlobalGiftConfigPanel } from './GlobalGiftConfigPanel';
import { useSpiralTowerStore } from '../game/useSpiralTowerStore';
import type {
  AdminPartnerListItem,
  AdminPartnerProfileDetail,
  AdminReferralRow,
  MercadoPagoPayoutEnvironment,
  MercadoPagoPayoutsAdminConfigPublic,
  MercadoPagoPayoutsConnectionTestResult,
  PartnerAdminAuditLogRecord,
  PartnerProgramSettings,
  PartnerWithdrawalRequestRecord,
} from '../types/partner';
import {
  activateAdminPartner,
  deactivateAdminPartner,
  dispatchAdminWithdrawalPayout,
  fetchAdminPartnerDetail,
  fetchAdminPartnerReferrals,
  fetchAdminPartnerWithdrawals,
  fetchAdminPartners,
  fetchAdminPayoutsConfig,
  rejectAdminWithdrawal,
  syncAdminWithdrawalPayout,
  testAdminPayoutsConnection,
  updateAdminPartnerCommissionRate,
  updateAdminPayoutsConfig,
  updateGlobalPartnerCommissionRate,
} from '../utils/partnerApi';
import { formatCentsBrl, formatCommissionRatePercent } from '../utils/partnerHelpers';
import { AdminPartnerProfileModal } from './admin/AdminPartnerProfileModal';
import { AdminPartnersSection } from './admin/AdminPartnersSection';

interface AdminAuditAccountRow extends UserAccountPublic {
  activeSessionCount: number;
}

interface AdminAuditSessionRow {
  tokenPrefix: string;
  userId: string;
  userEmail: string;
  userDisplayName: string;
  createdAt: number;
  expiresAt: number;
  ttlRemainingMinutes: number;
}

interface AdminAuditLiveHistoryRow {
  id: string;
  user_id: string;
  tiktok_username: string;
  started_at: number;
  ended_at: number;
  duration_minutes: number;
  peak_viewers: number;
  rounds_played: number;
  heroes_wins: number;
  villain_wins: number;
  gifts_received: number;
  diamonds_earned: number;
  likes_received: number;
  new_followers: number;
  status?: string;
}

interface AdminActiveLiveBroadcast {
  userId: string;
  email: string;
  displayName: string;
  tiktokUsername: string;
  status: 'connected' | 'reconnecting' | 'connecting';
  roomId: string | null;
  viewerCount: number;
  diamondsEarned: number;
  giftsReceived: number;
  likesReceived: number;
  newFollowers: number;
  startedAt: number;
  durationSeconds: number;
  activeGame: string | null;
}

interface AdminAuditPayload {
  ok: boolean;
  generatedAt: number;
  activeLiveBroadcasts?: AdminActiveLiveBroadcast[];
  adminAccount: {
    id: string;
    email: string;
    displayName: string;
  };
  platformConfig?: {
    packageOverrides?: Record<string, CreditPackageOverride>;
    defaultGameGifts?: DefaultGameGiftsMap;
    updatedAt?: number;
  };
  database: {
    engine: string;
    projectUrl: string;
    healthy: boolean;
    configured: boolean;
    latencyMs: number | null;
    schemaSql?: string;
    tables: {
      app_accounts: {
        count: number;
        rows: AdminAuditAccountRow[];
      };
      app_sessions: {
        count: number;
        rows: AdminAuditSessionRow[];
      };
      live_session_history: {
        count: number;
        rows: AdminAuditLiveHistoryRow[];
      };
      quiz_questions: {
        count: number;
        categories: Array<{ category: string; count: number }>;
      };
      partnership_requests?: {
        count: number;
        rows: PartnershipRequestRecord[];
      };
      platform_events?: {
        count: number;
        rows: PlatformSystemEventRecord[];
      };
    };
  };
  system: {
    uptimeSeconds: number;
    nodeVersion: string;
    wsConnections: number;
    liveStatus: string;
    activeTikTokUsername: string;
    viewerCount: number;
    resources: {
      rssMb: number;
      heapUsedMb: number;
      heapTotalMb: number;
      cpuUserMs: number;
      cpuSystemMs: number;
    };
    apiMetrics: {
      totalRequests: number;
      totalErrors4xx: number;
      totalErrors5xx: number;
      avgLatencyMs: number;
      p50LatencyMs: number;
      p95LatencyMs: number;
      p99LatencyMs: number;
    };
  };
  compliance: {
    singleSourceOfTruth: string;
    localStorageEliminated: boolean;
    localJsonFilesEliminated: boolean;
    rlsEnabledOnAllTables: boolean;
    passwordHashing: string;
    sessionTransport: string;
    strictConfirmationBeforeVisualSuccess: boolean;
  };
}

interface SelfTestStep {
  id: string;
  label: string;
  table: string;
  operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
  ok: boolean;
  latencyMs: number;
  detail: string;
}

interface SelfTestResult {
  ok: boolean;
  executedAt: number;
  totalDurationMs: number;
  steps: SelfTestStep[];
}

interface AdminAuditViewProps {
  authToken?: string | null;
  currentAdminId: string;
  onAccountUpdated?: (account: UserAccountPublic) => void;
}

function formatDateTimePtBr(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

const PARTNERSHIP_STATUS_LABEL: Record<PartnershipStatus, { label: string; colorClass: string }> = {
  pending: { label: 'Pendente', colorClass: 'text-amber-300 border-amber-500/30 bg-amber-950/30' },
  reviewing: { label: 'Em Análise', colorClass: 'text-sky-300 border-sky-500/30 bg-sky-950/30' },
  approved: {
    label: 'Aprovada',
    colorClass: 'text-emerald-300 border-emerald-500/30 bg-emerald-950/30',
  },
  rejected: { label: 'Recusada', colorClass: 'text-rose-300 border-rose-500/30 bg-rose-950/30' },
};

const ACTIVE_GAME_LABELS: Record<string, string> = {
  'battle-tiktok': 'Batle Tik Tok',
  'community-tower': 'Torre da Comunidade',
  tower: 'Torre Espiral',
  'ranking-arena': 'Arena Ranking',
  ranking: 'Quiz ao Vivo',
};

export function AdminAuditView({
  authToken,
  currentAdminId,
  onAccountUpdated,
}: AdminAuditViewProps) {
  const [audit, setAudit] = useState<AdminAuditPayload | null>(null);
  const [liveBroadcasts, setLiveBroadcasts] = useState<AdminActiveLiveBroadcast[]>([]);
  const [liveBroadcastsUpdatedAt, setLiveBroadcastsUpdatedAt] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    | 'live_now'
    | 'accounts'
    | 'partners'
    | 'packages_gifts'
    | 'sessions'
    | 'history'
    | 'quiz'
    | 'partnerships'
    | 'events'
    | 'system'
  >('live_now');
  const [searchQuery, setSearchQuery] = useState('');
  const [selfTestLoading, setSelfTestLoading] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState<SelfTestResult | null>(null);
  const [purgingTestData, setPurgingTestData] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [exportingBackupCsv, setExportingBackupCsv] = useState(false);
  const [backupPreviewRows, setBackupPreviewRows] = useState<AdminHoursBackupRow[]>([]);
  const [legacyTransfers, setLegacyTransfers] = useState<LegacyHoursTransferRecord[]>([]);
  const [backupSqlQuery, setBackupSqlQuery] = useState('');
  const [showBackupSql, setShowBackupSql] = useState(false);
  const [backupSqlCopied, setBackupSqlCopied] = useState(false);
  const [missingUsernameWarningsCount, setMissingUsernameWarningsCount] = useState(0);
  const [transferLegacyAccountId, setTransferLegacyAccountId] = useState('');
  const [transferTargetOpenId, setTransferTargetOpenId] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferringHours, setTransferringHours] = useState(false);

  // Admin Package Overrides & Default Gifts per Game state
  const [packageDrafts, setPackageDrafts] = useState<
    Record<string, { priceInput: string; subtitle: string }>
  >(() => {
    const initial: Record<string, { priceInput: string; subtitle: string }> = {};
    for (const pkg of DEFAULT_CREDIT_PACKAGES) {
      initial[pkg.id] = {
        priceInput: pkg.priceBrl.toFixed(2),
        subtitle: pkg.subtitle,
      };
    }
    return initial;
  });
  const [savingPackages, setSavingPackages] = useState(false);

  const [selectedGiftGame, setSelectedGiftGame] =
    useState<ConfigurableGiftGameId>('community-tower');
  const [defaultGameGiftsDraft, setDefaultGameGiftsDraft] = useState<DefaultGameGiftsMap>(() =>
    sanitizeDefaultGameGiftsMap({}),
  );

  // Admin Hour Adjustment modal/inline state
  const [adjustTargetUser, setAdjustTargetUser] = useState<AdminAuditAccountRow | null>(null);
  const [adjustOperation, setAdjustOperation] = useState<'add' | 'remove' | 'zero'>('add');
  const [adjustMinutes, setAdjustMinutes] = useState('60');
  const [adjustReason, setAdjustReason] = useState('Liberação administrativa de horas');
  const [adjustZeroConfirmed, setAdjustZeroConfirmed] = useState(false);
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Admin TikTok @ editor modal state
  const [editTikTokTarget, setEditTikTokTarget] = useState<AdminAuditAccountRow | null>(null);
  const [editTikTokInput, setEditTikTokInput] = useState('');
  const [editTikTokReason, setEditTikTokReason] = useState(
    'Alteração administrativa de @ via Auditoria ADM',
  );
  const [editTikTokSaving, setEditTikTokSaving] = useState(false);
  const [editTikTokError, setEditTikTokError] = useState<string | null>(null);

  // Partnership inline edits
  const [partnerDrafts, setPartnerDrafts] = useState<
    Record<string, { status: PartnershipStatus; adminNote: string }>
  >({});
  const [savingPartnerId, setSavingPartnerId] = useState<string | null>(null);

  // Affiliate Partners management state
  const [affiliatePartners, setAffiliatePartners] = useState<AdminPartnerListItem[]>([]);
  const [partnerReferrals, setPartnerReferrals] = useState<AdminReferralRow[]>([]);
  const [partnerAuditLogs, setPartnerAuditLogs] = useState<PartnerAdminAuditLogRecord[]>([]);
  const [partnerProgramSettings, setPartnerProgramSettings] = useState<PartnerProgramSettings>({
    defaultCommissionRateBps: 1000,
    updatedByAdminId: null,
    updatedByAdminEmail: null,
    updatedAt: 0,
  });
  const [savingGlobalPartnerRate, setSavingGlobalPartnerRate] = useState(false);
  const [savingPartnerRate, setSavingPartnerRate] = useState(false);
  const [partnerDedicatedTablesReady, setPartnerDedicatedTablesReady] = useState(true);
  const [mutatingPartnerUserId, setMutatingPartnerUserId] = useState<string | null>(null);
  const [selectedPartnerDetail, setSelectedPartnerDetail] =
    useState<AdminPartnerProfileDetail | null>(null);
  const [partnerDetailLoading, setPartnerDetailLoading] = useState(false);
  const [copiedRowLinkUserId, setCopiedRowLinkUserId] = useState<string | null>(null);
  const [partnerWithdrawals, setPartnerWithdrawals] = useState<PartnerWithdrawalRequestRecord[]>([]);
  const [payoutsConfig, setPayoutsConfig] =
    useState<MercadoPagoPayoutsAdminConfigPublic | null>(null);
  const [savingPayoutsConfig, setSavingPayoutsConfig] = useState(false);
  const [testingPayoutsConnection, setTestingPayoutsConnection] = useState(false);
  const [payoutConnectionTestResult, setPayoutConnectionTestResult] =
    useState<MercadoPagoPayoutsConnectionTestResult | null>(null);
  const [mutatingWithdrawalId, setMutatingWithdrawalId] = useState<string | null>(null);
  const [confirmingActionKey, setConfirmingActionKey] = useState<string | null>(null);
  const hoursManagerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!confirmingActionKey) return;
    const timer = window.setTimeout(() => setConfirmingActionKey(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmingActionKey]);

  useEffect(() => {
    if (adjustTargetUser) {
      hoursManagerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [adjustTargetUser?.id]);

  const requestConfirmedAction = (key: string, action: () => void | Promise<void>) => {
    if (confirmingActionKey === key) {
      setConfirmingActionKey(null);
      void action();
    } else {
      setConfirmingActionKey(key);
    }
  };

  const buildHeaders = useCallback(
    (includeJson = false): Record<string, string> => {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      return headers;
    },
    [authToken],
  );

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/audit', {
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | (AdminAuditPayload & { error?: string })
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível carregar os dados de auditoria do Supabase.');
        setLoading(false);
        return;
      }
      setAudit(data);
      if (Array.isArray(data.activeLiveBroadcasts)) {
        setLiveBroadcasts(data.activeLiveBroadcasts);
        setLiveBroadcastsUpdatedAt(data.generatedAt || Date.now());
      }
      if (data.platformConfig) {
        const overrides = data.platformConfig.packageOverrides ?? {};
        setRuntimeCreditPackages(overrides);
        const nextPkgDrafts: Record<string, { priceInput: string; subtitle: string }> = {};
        for (const base of DEFAULT_CREDIT_PACKAGES) {
          const ov = overrides[base.id];
          nextPkgDrafts[base.id] = {
            priceInput: (ov?.priceBrl ?? base.priceBrl).toFixed(2),
            subtitle: ov?.subtitle ?? base.subtitle,
          };
        }
        setPackageDrafts(nextPkgDrafts);

        const nextGifts = sanitizeDefaultGameGiftsMap(data.platformConfig.defaultGameGifts);
        setRuntimeDefaultGameGifts(nextGifts);
        setDefaultGameGiftsDraft(nextGifts);
      }
      setAdjustTargetUser((prev) => {
        if (!prev) return null;
        return data.database.tables.app_accounts.rows.find((r) => r.id === prev.id) ?? prev;
      });
    } catch {
      setError('Falha de comunicação com o servidor de auditoria.');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  const fetchLiveBroadcasts = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/live-sessions', {
        headers: buildHeaders(false),
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        generatedAt?: number;
        broadcasts?: AdminActiveLiveBroadcast[];
      } | null;
      if (data?.ok && Array.isArray(data.broadcasts)) {
        setLiveBroadcasts(data.broadcasts);
        setLiveBroadcastsUpdatedAt(data.generatedAt || Date.now());
      }
    } catch {
      // Ignore transient poll error
    }
  }, [buildHeaders]);

  const fetchHoursBackupPreview = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/hours-backup/preview', {
        headers: buildHeaders(false),
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        rows?: AdminHoursBackupRow[];
        transfers?: LegacyHoursTransferRecord[];
        sqlQuery?: string;
        missingUsernameWarningsCount?: number;
      } | null;
      if (data?.ok) {
        if (Array.isArray(data.rows)) setBackupPreviewRows(data.rows);
        if (Array.isArray(data.transfers)) setLegacyTransfers(data.transfers);
        if (typeof data.sqlQuery === 'string') setBackupSqlQuery(data.sqlQuery);
        if (typeof data.missingUsernameWarningsCount === 'number') {
          setMissingUsernameWarningsCount(data.missingUsernameWarningsCount);
        }
      }
    } catch {
      // Non-fatal preview error
    }
  }, [buildHeaders]);

  const fetchPartnersData = useCallback(async () => {
    try {
      const [data, allReferrals, allWithdrawals, mpConfig] = await Promise.all([
        fetchAdminPartners(authToken ?? ''),
        fetchAdminPartnerReferrals(authToken ?? ''),
        fetchAdminPartnerWithdrawals(authToken ?? ''),
        fetchAdminPayoutsConfig(authToken ?? ''),
      ]);
      setAffiliatePartners(data.partners);
      setPartnerAuditLogs(data.auditLogs);
      if (data.programSettings) {
        setPartnerProgramSettings(data.programSettings);
      }
      setPartnerDedicatedTablesReady(data.dedicatedTablesReady);
      setPartnerReferrals(allReferrals);
      setPartnerWithdrawals(allWithdrawals);
      setPayoutsConfig(mpConfig);
    } catch {
      // Non-fatal; audit error state covers general network failures
    }
  }, [authToken]);

  const handleInspectPartner = useCallback(
    async (userId: string) => {
      setPartnerDetailLoading(true);
      setError(null);
      try {
        const detail = await fetchAdminPartnerDetail(authToken ?? '', userId);
        setSelectedPartnerDetail(detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao abrir perfil do parceiro.');
      } finally {
        setPartnerDetailLoading(false);
      }
    },
    [authToken],
  );

  const handleActivateAffiliatePartner = useCallback(
    async (userId: string) => {
      setMutatingPartnerUserId(userId);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await activateAdminPartner(authToken ?? '', userId);
        setActionFeedback(
          res.wasReactivated
            ? `Parceiro reativado com sucesso (código ${res.detail?.partner.referralCode ?? ''}).`
            : `Usuário promovido a parceiro com sucesso! Código exclusivo ${res.detail?.partner.referralCode ?? ''} e carteira financeira criados.`,
        );
        await Promise.all([fetchAudit(), fetchPartnersData()]);
        if (selectedPartnerDetail?.partner.userId === userId && res.detail) {
          setSelectedPartnerDetail(res.detail);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao ativar parceiro.');
      } finally {
        setMutatingPartnerUserId(null);
      }
    },
    [authToken, fetchAudit, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  const handleDeactivateAffiliatePartner = useCallback(
    async (userId: string) => {
      setMutatingPartnerUserId(userId);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await deactivateAdminPartner(authToken ?? '', userId);
        setActionFeedback(
          'Condição de parceiro removida. Acesso ao painel revogado imediatamente e histórico/saldo preservados.',
        );
        await Promise.all([fetchAudit(), fetchPartnersData()]);
        if (selectedPartnerDetail?.partner.userId === userId && res.detail) {
          setSelectedPartnerDetail(res.detail);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao remover condição de parceiro.');
      } finally {
        setMutatingPartnerUserId(null);
      }
    },
    [authToken, fetchAudit, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  const handleUpdateGlobalCommissionRate = useCallback(
    async (payload: {
      commissionRatePercent: string;
      applyToExistingPartners: boolean;
      adminNote?: string;
    }) => {
      setSavingGlobalPartnerRate(true);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await updateGlobalPartnerCommissionRate(authToken ?? '', payload);
        setPartnerProgramSettings(res.settings);
        setActionFeedback(
          `Percentual padrão atualizado para ${formatCommissionRatePercent(res.settings.defaultCommissionRateBps)}${
            payload.applyToExistingPartners
              ? ` (aplicado a ${res.updatedPartnersCount} parceiro(s) existente(s)).`
              : '.'
          }`,
        );
        await fetchPartnersData();
        if (selectedPartnerDetail?.partner.userId) {
          const refreshed = await fetchAdminPartnerDetail(
            authToken ?? '',
            selectedPartnerDetail.partner.userId,
          );
          setSelectedPartnerDetail(refreshed);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao atualizar percentual padrão de comissão.',
        );
      } finally {
        setSavingGlobalPartnerRate(false);
      }
    },
    [authToken, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  const handleUpdatePartnerCommissionRate = useCallback(
    async (userId: string, payload: { commissionRatePercent: string; adminNote?: string }) => {
      setSavingPartnerRate(true);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await updateAdminPartnerCommissionRate(authToken ?? '', userId, payload);
        if (res.detail) {
          setSelectedPartnerDetail(res.detail);
        }
        setActionFeedback(
          `Percentual de comissão do parceiro atualizado para ${formatCommissionRatePercent(
            res.detail?.partner.commissionRateBps ?? 1000,
          )}.`,
        );
        await fetchPartnersData();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao atualizar percentual de comissão do parceiro.',
        );
      } finally {
        setSavingPartnerRate(false);
      }
    },
    [authToken, fetchPartnersData],
  );

  const handleCopyPartnerRowLink = async (userId: string, referralCode: string) => {
    const url = `${window.location.origin}/cadastro?ref=${encodeURIComponent(referralCode)}`;
    const copied = await copyTextToClipboard(url);
    if (copied) {
      setCopiedRowLinkUserId(userId);
      window.setTimeout(() => setCopiedRowLinkUserId(null), 1800);
    }
  };

  const handleSavePayoutsConfig = useCallback(
    async (payload: {
      environment?: MercadoPagoPayoutEnvironment;
      realTransfersEnabled?: boolean;
      testAccessToken?: string;
      prodAccessToken?: string;
      clearTestAccessToken?: boolean;
      clearProdAccessToken?: boolean;
      ed25519PrivateKeyPem?: string;
      generateNewEd25519Keys?: boolean;
      webhookSecret?: string;
      clearWebhookSecret?: boolean;
      webhookUrl?: string;
    }) => {
      setSavingPayoutsConfig(true);
      setError(null);
      setActionFeedback(null);
      try {
        const updated = await updateAdminPayoutsConfig(authToken ?? '', payload);
        setPayoutsConfig(updated);
        setActionFeedback(
          payload.generateNewEd25519Keys
            ? 'Novo par de chaves Ed25519 gerado com segurança no backend. Copie a chave pública para registrar no Mercado Pago.'
            : 'Configurações do Mercado Pago Payouts atualizadas no backend.',
        );
        await fetchPartnersData();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao salvar configuração Mercado Pago Payouts.',
        );
      } finally {
        setSavingPayoutsConfig(false);
      }
    },
    [authToken, fetchPartnersData],
  );

  const handleTestPayoutsConnection = useCallback(
    async (payload: {
      environment: MercadoPagoPayoutEnvironment;
      runSandboxPayoutTest?: boolean;
    }) => {
      setTestingPayoutsConnection(true);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await testAdminPayoutsConnection(authToken ?? '', payload);
        setPayoutsConfig(res.config);
        setPayoutConnectionTestResult(res.result);
        setActionFeedback(res.result.message);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao testar conexão Mercado Pago Payouts.',
        );
      } finally {
        setTestingPayoutsConnection(false);
      }
    },
    [authToken],
  );

  const handleDispatchWithdrawalPayout = useCallback(
    async (withdrawalId: string) => {
      setMutatingWithdrawalId(withdrawalId);
      setError(null);
      setActionFeedback(null);
      try {
        const w = await dispatchAdminWithdrawalPayout(authToken ?? '', withdrawalId);
        setActionFeedback(
          `Payout PIX ${formatCentsBrl(w.amountCents)} enviado ao Mercado Pago (${w.payoutId || 'enviado'}).`,
        );
        await fetchPartnersData();
        if (selectedPartnerDetail?.partner.userId === w.partnerUserId) {
          const detail = await fetchAdminPartnerDetail(authToken ?? '', w.partnerUserId);
          setSelectedPartnerDetail(detail);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Falha ao enviar saque PIX via Mercado Pago.',
        );
        await fetchPartnersData();
      } finally {
        setMutatingWithdrawalId(null);
      }
    },
    [authToken, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  const handleSyncWithdrawalPayout = useCallback(
    async (withdrawalId: string) => {
      setMutatingWithdrawalId(withdrawalId);
      setError(null);
      setActionFeedback(null);
      try {
        const w = await syncAdminWithdrawalPayout(authToken ?? '', withdrawalId);
        setActionFeedback(
          `Status do Payout atualizado: ${w.mpStatus || w.status}${w.mpStatusDetail ? ` (${w.mpStatusDetail})` : ''}.`,
        );
        await fetchPartnersData();
        if (selectedPartnerDetail?.partner.userId === w.partnerUserId) {
          const detail = await fetchAdminPartnerDetail(authToken ?? '', w.partnerUserId);
          setSelectedPartnerDetail(detail);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Falha ao consultar status no Mercado Pago.',
        );
      } finally {
        setMutatingWithdrawalId(null);
      }
    },
    [authToken, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  const handleRejectWithdrawal = useCallback(
    async (withdrawalId: string, adminNote?: string) => {
      setMutatingWithdrawalId(withdrawalId);
      setError(null);
      setActionFeedback(null);
      try {
        const w = await rejectAdminWithdrawal(authToken ?? '', withdrawalId, adminNote);
        setActionFeedback(
          `Saque PIX ${formatCentsBrl(w.amountCents)} recusado e estornado ao saldo disponível do parceiro.`,
        );
        await fetchPartnersData();
        if (selectedPartnerDetail?.partner.userId === w.partnerUserId) {
          const detail = await fetchAdminPartnerDetail(authToken ?? '', w.partnerUserId);
          setSelectedPartnerDetail(detail);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao recusar/estornar saque.');
      } finally {
        setMutatingWithdrawalId(null);
      }
    },
    [authToken, fetchPartnersData, selectedPartnerDetail?.partner.userId],
  );

  useEffect(() => {
    void fetchAudit();
    void fetchPartnersData();
    void fetchHoursBackupPreview();
  }, [fetchAudit, fetchPartnersData, fetchHoursBackupPreview]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchLiveBroadcasts();
    }, 5_000);
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void fetchLiveBroadcasts();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchLiveBroadcasts]);

  const handleRunSelfTest = async () => {
    setSelfTestLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch('/api/admin/audit/self-test', {
        method: 'POST',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | (SelfTestResult & { error?: string })
        | null;
      if (!data || !Array.isArray(data.steps)) {
        setError(data?.error || 'Falha ao executar diagnóstico CRUD no Supabase.');
      } else {
        setSelfTestResult(data);
        await fetchAudit();
      }
    } catch {
      setError('Erro de conexão ao executar diagnóstico CRUD no Supabase.');
    } finally {
      setSelfTestLoading(false);
    }
  };

  const handlePurgeSyntheticTestData = async () => {
    setPurgingTestData(true);
    setError(null);
    setActionFeedback(null);
    try {
      const res = await fetch('/api/admin/purge-test-data', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ confirm: true }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        purgedAccountsCount?: number;
        purgedPartnershipsCount?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível executar a limpeza de dados de teste.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Dados fictícios e registros de teste removidos do banco (${data.purgedAccountsCount ?? 0} contas de teste e ${data.purgedPartnershipsCount ?? 0} parcerias de teste limpas).`,
      );
      await fetchAudit();
    } catch {
      setError('Falha de comunicação ao limpar dados de teste.');
    } finally {
      setPurgingTestData(false);
    }
  };

  const handleSavePackageOverrides = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPackages(true);
    setError(null);
    setActionFeedback(null);
    try {
      const overrides: Record<string, CreditPackageOverride> = {};
      for (const base of DEFAULT_CREDIT_PACKAGES) {
        const draft = packageDrafts[base.id];
        const parsedPrice = Number.parseFloat(
          String(draft?.priceInput ?? base.priceBrl).replace(',', '.'),
        );
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0.5 || parsedPrice > 10_000) {
          setError(`Valor inválido para o pacote ${base.name}. Informe um valor entre R$ 0,50 e R$ 10.000,00.`);
          setSavingPackages(false);
          return;
        }
        overrides[base.id] = {
          priceBrl: Math.round(parsedPrice * 100) / 100,
          subtitle: (draft?.subtitle || base.subtitle).trim().slice(0, 80),
        };
      }

      const res = await fetch('/api/admin/config/packages', {
        method: 'PUT',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ packageOverrides: overrides }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        packageOverrides?: Record<string, CreditPackageOverride>;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível salvar os valores dos pacotes.');
        return;
      }
      setRuntimeCreditPackages(data.packageOverrides);
      setActionFeedback(
        '[Confirmado] Valores dos pacotes de horas salvos no Supabase e aplicados em toda a plataforma.',
      );
      await fetchAudit();
    } catch {
      setError('Erro de conexão ao salvar os valores dos pacotes.');
    } finally {
      setSavingPackages(false);
    }
  };

  const handleSaveDefaultGameGifts = async (
    gameId: ConfigurableGiftGameId,
    nextConfigs: GlobalGiftConfigItem[],
  ): Promise<boolean> => {
    setError(null);
    setActionFeedback(null);
    const nextMap: DefaultGameGiftsMap = {
      ...defaultGameGiftsDraft,
      [gameId]: nextConfigs,
    };
    setDefaultGameGiftsDraft(nextMap);
    try {
      const res = await fetch('/api/admin/config/default-gifts', {
        method: 'PUT',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ defaultGameGifts: nextMap }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        defaultGameGifts?: DefaultGameGiftsMap;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível salvar os presentes padrão do jogo.');
        return false;
      }
      setRuntimeDefaultGameGifts(data.defaultGameGifts);
      if (gameId === 'spiral-tower') {
        useSpiralTowerStore.getState().resetGiftRulesToDefault();
      }
      setActionFeedback(
        `[Confirmado] Presentes padrão do jogo "${gameId === 'community-tower' ? 'Torre da Comunidade 2D' : 'Torre Espiral 3D'}" salvos no Supabase!`,
      );
      return true;
    } catch {
      setError('Erro de conexão ao salvar presentes padrão do jogo.');
      return false;
    }
  };

  const handleExportHoursBackupCsv = async () => {
    setActionFeedback(null);
    setError(null);
    setExportingBackupCsv(true);
    try {
      const res = await fetch('/api/admin/hours-backup.csv', {
        headers: buildHeaders(false),
        credentials: 'include',
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(errData?.error || 'Não foi possível exportar a planilha CSV de backup de horas.');
        return;
      }
      // Preserve exact UTF-8 BOM bytes (0xEF 0xBB 0xBF) sent by server so Excel opens accents cleanly
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `levelup-backup-horas-${dateStamp}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setActionFeedback(
        `[Confirmado] Planilha CSV de backup exportada com sucesso (UTF-8 BOM, separador ";", ${backupPreviewRows.length || audit?.database.tables.app_accounts.count || 0} contas).`,
      );
    } catch {
      setError('Erro de conexão ao exportar a planilha CSV de backup de horas.');
    } finally {
      setExportingBackupCsv(false);
    }
  };

  const handleTransferLegacyHours = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionFeedback(null);
    setError(null);
    const cleanLegacyId = transferLegacyAccountId.trim();
    const cleanTargetOpenId = transferTargetOpenId.trim();
    if (!cleanLegacyId || !cleanTargetOpenId) {
      setError('Selecione a conta antiga e informe/selecione o tiktok_open_id de destino.');
      return;
    }
    setTransferringHours(true);
    try {
      const res = await fetch('/api/admin/hours-backup/transfer', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({
          legacyAccountId: cleanLegacyId,
          targetTikTokOpenId: cleanTargetOpenId,
          note: transferNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        transfer?: LegacyHoursTransferRecord;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.transfer) {
        setError(data?.error || 'Não foi possível transferir o saldo de horas.');
        return;
      }
      setTransferLegacyAccountId('');
      setTransferTargetOpenId('');
      setTransferNote('');
      setActionFeedback(
        `[Confirmado] ${formatSecondsHMS(data.transfer.transferredSeconds)} transferidas de ${data.transfer.legacyEmail} para o TikTok open_id ${data.transfer.targetTikTokOpenId}. A conta antiga foi preservada sem exclusão.`,
      );
      await Promise.all([fetchAudit(), fetchHoursBackupPreview()]);
    } catch {
      setError('Erro de conexão ao transferir horas da conta antiga.');
    } finally {
      setTransferringHours(false);
    }
  };

  const handleDeleteAccount = async (userId: string, email: string) => {
    setActionFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/accounts/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível excluir a conta no Supabase.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Conta ${email} (${userId}) e suas sessões removidas fisicamente de public.app_accounts no Supabase.`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao comunicar exclusão de conta ao Supabase.');
    }
  };

  const handleAdjustHours = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTargetUser) return;

    const cleanReason = adjustReason.trim();
    if (cleanReason.length < 3) {
      setError('Informe o motivo da alteração (mínimo de 3 caracteres).');
      return;
    }

    if (adjustOperation === 'zero') {
      if (!adjustZeroConfirmed) {
        setError('Confirme a operação destrutiva marcando a caixa de confirmação antes de zerar as horas.');
        return;
      }
      setAdjustSaving(true);
      setError(null);
      setActionFeedback(null);
      try {
        const res = await fetch(
          `/api/admin/accounts/${encodeURIComponent(adjustTargetUser.id)}/time-zero`,
          {
            method: 'POST',
            headers: buildHeaders(true),
            credentials: 'include',
            body: JSON.stringify({
              reason: cleanReason,
              confirmZero: true,
              idempotencyKey: `zero_${adjustTargetUser.id}_${Date.now()}`,
            }),
          },
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          setError(data?.error || 'Não foi possível zerar o saldo de horas.');
          return;
        }
        setActionFeedback(
          `[Confirmado] Saldo de horas de ${adjustTargetUser.email} zerado com preservação integral do histórico de auditoria (${cleanReason}).`,
        );
        setAdjustZeroConfirmed(false);
        await fetchAudit();
      } catch {
        setError('Falha de comunicação ao zerar saldo de horas.');
      } finally {
        setAdjustSaving(false);
      }
      return;
    }

    const rawMins = Math.abs(Number.parseInt(adjustMinutes.trim(), 10));
    if (!Number.isFinite(rawMins) || rawMins <= 0) {
      setError('Informe uma quantidade de minutos positiva válida (ex.: 60).');
      return;
    }
    const signedMins = adjustOperation === 'remove' ? -rawMins : rawMins;
    setAdjustSaving(true);
    setError(null);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/accounts/${encodeURIComponent(adjustTargetUser.id)}/time-adjust`,
        {
          method: 'POST',
          headers: buildHeaders(true),
          credentials: 'include',
          body: JSON.stringify({
            operation: adjustOperation,
            deltaSeconds: signedMins * 60,
            reason: cleanReason,
            idempotencyKey: `${adjustOperation}_${adjustTargetUser.id}_${Date.now()}`,
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível ajustar o saldo de horas.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Saldo de horas de ${adjustTargetUser.email} ${signedMins > 0 ? `adicionado em +${rawMins}` : `reduzido em -${rawMins}`} min (${cleanReason}).`,
      );
      await fetchAudit();
    } catch {
      setError('Falha de comunicação ao ajustar saldo de horas.');
    } finally {
      setAdjustSaving(false);
    }
  };

  const handleOpenEditTikTokModal = (acc: AdminAuditAccountRow) => {
    const currentHandle = resolveAccountBoundHandle({
      tiktokBinding: acc.tiktokBinding,
      tiktokUsername: acc.tiktokUsername,
      settingsTikTokUsername: acc.settings.tiktokUsername,
    });
    setEditTikTokTarget(acc);
    setEditTikTokInput(currentHandle ?? '');
    setEditTikTokReason('Alteração administrativa de @ via Auditoria ADM');
    setEditTikTokError(null);
  };

  const handleSaveAdminTikTokHandle = async (clearHandle = false) => {
    if (!editTikTokTarget || editTikTokSaving) return;
    const nextValue = clearHandle ? '' : editTikTokInput.trim().replace(/^@+/, '');
    if (!clearHandle && !nextValue) {
      setEditTikTokError(
        'Digite o novo @ do TikTok ou clique em "Desvincular @" para deixar em branco.',
      );
      return;
    }

    setEditTikTokSaving(true);
    setEditTikTokError(null);
    setError(null);
    setActionFeedback(null);

    try {
      const res = await adminUpdateUserTikTokUsername(
        authToken ?? null,
        editTikTokTarget.id,
        nextValue,
        editTikTokReason.trim() || 'Alteração administrativa de @ via Auditoria ADM',
      );
      if (!res.ok) {
        setEditTikTokError(res.error);
        return;
      }

      const updatedHandle = resolveAccountBoundHandle({
        tiktokBinding: res.account.tiktokBinding,
        tiktokUsername: res.account.tiktokUsername,
        settingsTikTokUsername: res.account.settings.tiktokUsername,
      });

      setActionFeedback(
        updatedHandle
          ? `[Confirmado] @ do TikTok de ${editTikTokTarget.displayName || editTikTokTarget.email} atualizado para @${updatedHandle}.`
          : `[Confirmado] @ do TikTok de ${editTikTokTarget.displayName || editTikTokTarget.email} desvinculado (campo liberado em branco).`,
      );
      if (editTikTokTarget.id === currentAdminId) {
        onAccountUpdated?.(res.account);
      }
      setEditTikTokTarget(null);
      setEditTikTokInput('');
      setEditTikTokError(null);
      await fetchAudit();
    } catch {
      setEditTikTokError('Falha de comunicação ao atualizar o @ do usuário.');
    } finally {
      setEditTikTokSaving(false);
    }
  };

  const handleUpdatePartnership = async (row: PartnershipRequestRecord) => {
    const draft = partnerDrafts[row.id] ?? {
      status: row.status,
      adminNote: row.adminNote || '',
    };
    setSavingPartnerId(row.id);
    setError(null);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/admin/partnerships/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({
          status: draft.status,
          adminNote: draft.adminNote,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível atualizar a solicitação de parceria.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Parceria de ${row.fullName} (@${row.tiktokUsername}) atualizada para "${PARTNERSHIP_STATUS_LABEL[draft.status].label}".`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao atualizar parceria.');
    } finally {
      setSavingPartnerId(null);
    }
  };

  const handleRevokeSession = async (tokenPrefix: string, userEmail: string) => {
    setActionFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/sessions/${encodeURIComponent(tokenPrefix)}`, {
        method: 'DELETE',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; revokedCount?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível revogar a sessão no Supabase.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Sessão ${tokenPrefix}... (${userEmail}) revogada e excluída de public.app_sessions no Supabase.`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao revogar sessão no Supabase.');
    }
  };

  const handleCopySql = async () => {
    const sqlText = audit?.database.schemaSql || '';
    if (!sqlText) return;
    const copied = await copyTextToClipboard(sqlText);
    setSqlCopied(copied);
    if (copied) {
      window.setTimeout(() => setSqlCopied(false), 3000);
    }
  };

  const browserLocalStorageCount =
    typeof window !== 'undefined' ? window.localStorage.length : 0;
  const browserSessionStorageCount =
    typeof window !== 'undefined' ? window.sessionStorage.length : 0;

  const filteredAccounts = (audit?.database.tables.app_accounts.rows ?? []).filter((acc) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      acc.email.toLowerCase().includes(q) ||
      acc.displayName.toLowerCase().includes(q) ||
      acc.id.toLowerCase().includes(q) ||
      (acc.settings.tiktokUsername || '').toLowerCase().includes(q)
    );
  });

  const partnerships = audit?.database.tables.partnership_requests?.rows ?? [];
  const systemEvents = audit?.database.tables.platform_events?.rows ?? [];

  return (
    <div data-testid="admin-audit-view" className="space-y-6">
      {/* Top Hero Banner */}
      <section className="rounded-2xl bg-[#121726] text-white border border-white/10 p-4 sm:p-8 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Central de Auditoria Administrativa · Level Up Live</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Auditoria Completa do Sistema e Banco de Dados
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-3xl leading-relaxed">
              Inspeção em tempo real do Supabase PostgreSQL, gestão administrativa de saldo de horas,
              solicitações de parceria, log de reconexões e diagnóstico CRUD ao vivo.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="admin-purge-test-data-btn"
              disabled={purgingTestData}
              onClick={() =>
                requestConfirmedAction('purge-test-data', () => handlePurgeSyntheticTestData())
              }
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl disabled:opacity-60 text-white font-bold text-xs sm:text-sm transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
                confirmingActionKey === 'purge-test-data'
                  ? 'bg-amber-600 hover:bg-amber-500 ring-2 ring-amber-400/50'
                  : 'bg-[#FF1E56] hover:bg-[#E01447]'
              }`}
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {purgingTestData
                  ? 'Limpando Dados de Teste...'
                  : confirmingActionKey === 'purge-test-data'
                    ? 'Toque novamente para confirmar limpeza'
                    : 'Limpar Dados Fictícios / Testes'}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-run-selftest-btn"
              disabled={selfTestLoading}
              onClick={() => void handleRunSelfTest()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 text-emerald-200 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {selfTestLoading
                  ? 'Executando CRUD no Supabase...'
                  : 'Testar CRUD no Supabase (Ao Vivo)'}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-export-hours-csv-hero-btn"
              disabled={exportingBackupCsv}
              onClick={() => void handleExportHoursBackupCsv()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/12 hover:bg-[#00D8FF]/20 disabled:opacity-60 text-[#7CEBFF] font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {exportingBackupCsv
                  ? 'Exportando CSV...'
                  : 'Exportar Backup de Horas (Planilha CSV)'}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-refresh-audit-btn"
              disabled={loading}
              onClick={() => {
                void fetchAudit();
                void fetchHoursBackupPreview();
              }}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#090C15] hover:bg-[#1A2136] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm border border-white/15 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar Dados</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {audit && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-white/10">
            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Status Supabase
              </p>
              <p className="text-base font-bold text-emerald-400 mt-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>{audit.database.healthy ? 'Conectado' : 'Indisponível'}</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                Latência: {audit.database.latencyMs ?? '—'} ms
              </p>
            </div>

            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                app_accounts
              </p>
              <p
                data-testid="audit-count-accounts"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.app_accounts.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Contas no banco</p>
            </div>

            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                app_sessions
              </p>
              <p
                data-testid="audit-count-sessions"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.app_sessions.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Sessões ativas</p>
            </div>

            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Parcerias
              </p>
              <p className="text-xl font-bold text-[#00D8FF] mt-1 font-mono">
                {partnerships.length}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Propostas recebidas</p>
            </div>

            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                quiz_questions
              </p>
              <p
                data-testid="audit-count-questions"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.quiz_questions.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Perguntas no banco</p>
            </div>

            <div className="rounded-xl bg-[#090C15]/85 border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Storage Local
              </p>
              <p
                data-testid="audit-local-storage-zero"
                className="text-xl font-bold text-emerald-400 mt-1 font-mono"
              >
                {browserLocalStorageCount + browserSessionStorageCount} chaves
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">localStorage / sessionStorage</p>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-200"
        >
          {error}
        </div>
      )}

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-200"
        >
          {actionFeedback}
        </div>
      )}

      {/* Adjust Hours & Permanent Audit Ledger Modal/Drawer */}
      {adjustTargetUser && (
        <section
          ref={hoursManagerRef}
          data-testid="admin-hours-manager"
          className="scroll-mt-24 rounded-2xl border border-amber-500/40 bg-[#121726] p-5 sm:p-6 space-y-5 shadow-xl ui-fade-up"
        >
          <form onSubmit={(e) => void handleAdjustHours(e)} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Auditoria e Gerenciamento Administrativo de Horas
                </p>
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {adjustTargetUser.displayName} ({adjustTargetUser.email}) — Saldo atual:{' '}
                  <span
                    data-testid="admin-hours-current-balance"
                    className="font-mono text-emerald-300"
                  >
                    {formatSecondsHMS(adjustTargetUser.timeWallet?.availableSeconds ?? 0)}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdjustTargetUser(null);
                  setAdjustZeroConfirmed(false);
                }}
                className="min-h-[44px] sm:min-h-0 px-3 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Fechar Painel
              </button>
            </div>

            {/* Operation Selector: Add / Remove / Zero */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                data-testid="admin-hours-op-add"
                onClick={() => {
                  setAdjustOperation('add');
                  setAdjustZeroConfirmed(false);
                  if (!adjustReason.trim() || adjustReason.includes('Zerar') || adjustReason.includes('Remoção')) {
                    setAdjustReason('Adição administrativa de horas');
                  }
                }}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  adjustOperation === 'add'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#090C15] border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                + Adicionar Horas
              </button>

              <button
                type="button"
                data-testid="admin-hours-op-remove"
                onClick={() => {
                  setAdjustOperation('remove');
                  setAdjustZeroConfirmed(false);
                  if (!adjustReason.trim() || adjustReason.includes('Adição') || adjustReason.includes('Liberação')) {
                    setAdjustReason('Remoção administrativa de horas');
                  }
                }}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  adjustOperation === 'remove'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#090C15] border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                − Excluir / Remover Horas
              </button>

              <button
                type="button"
                data-testid="admin-hours-op-zero"
                onClick={() => {
                  setAdjustOperation('zero');
                  setAdjustZeroConfirmed(false);
                  setAdjustReason('Zeramento administrativo de saldo de horas');
                }}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  adjustOperation === 'zero'
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#090C15] border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                Zerar Horas do Usuário (00:00:00)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {adjustOperation !== 'zero' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {adjustOperation === 'add'
                      ? 'Quantidade a adicionar (minutos)'
                      : 'Quantidade a excluir (minutos)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    data-testid="admin-hours-minutes-input"
                    value={adjustMinutes}
                    onChange={(e) => setAdjustMinutes(e.target.value)}
                    required
                    className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              <div className={adjustOperation === 'zero' ? 'sm:col-span-3' : 'sm:col-span-2'}>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motivo obrigatório da alteração (registrado permanentemente na auditoria)
                </label>
                <input
                  type="text"
                  data-testid="admin-hours-reason-input"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  required
                  minLength={3}
                  placeholder="Informe o motivo detalhado desta operação..."
                  className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {adjustOperation === 'zero' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="admin-hours-confirm-zero-checkbox"
                  checked={adjustZeroConfirmed}
                  onChange={(e) => setAdjustZeroConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-rose-400 text-rose-500 focus:ring-rose-500"
                />
                <span>
                  <strong>Confirmação obrigatória de operação destrutiva:</strong> Confirmo que desejo
                  zerar o saldo de horas disponíveis de <strong>{adjustTargetUser.email}</strong>{' '}
                  (de{' '}
                  <code className="font-mono">
                    {formatSecondsHMS(adjustTargetUser.timeWallet?.availableSeconds ?? 0)}
                  </code>{' '}
                  para <code className="font-mono">00:00:00</code>), mantendo intacto todo o histórico
                  permanente de auditoria.
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                data-testid="admin-hours-submit-btn"
                disabled={adjustSaving || (adjustOperation === 'zero' && !adjustZeroConfirmed)}
                className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50 ${
                  adjustOperation === 'zero'
                    ? 'bg-[#FF1E56] hover:bg-[#E01447] text-white'
                    : adjustOperation === 'remove'
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                {adjustSaving
                  ? 'Registrando transação...'
                  : adjustOperation === 'zero'
                    ? 'Confirmar e Zerar Horas no Banco'
                    : adjustOperation === 'remove'
                      ? 'Confirmar Exclusão de Horas'
                      : 'Confirmar Adição de Horas'}
              </button>
            </div>
          </form>

          {/* Permanent Hour Audit Ledger for this account */}
          <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-200">
                Histórico Permanente de Auditoria de Horas ({adjustTargetUser.timeWallet?.auditLogs?.length ?? 0} registros)
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                Imutável · Zeramento de saldo não apaga o histórico
              </span>
            </div>

            {(adjustTargetUser.timeWallet?.auditLogs?.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#161D31] p-4 text-center text-xs text-slate-400">
                Nenhuma operação registrada no histórico de horas deste usuário.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#161D31]">
                <table
                  data-testid="admin-hours-audit-table"
                  className="w-full text-left border-collapse text-xs"
                >
                  <thead className="sticky top-0 bg-[#161D31] border-b border-white/10 text-slate-400 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Data e Horário</th>
                      <th className="py-2.5 px-3 font-semibold">Operador (Quem)</th>
                      <th className="py-2.5 px-3 font-semibold">Operação</th>
                      <th className="py-2.5 px-3 font-semibold">Valor Anterior</th>
                      <th className="py-2.5 px-3 font-semibold">Variação</th>
                      <th className="py-2.5 px-3 font-semibold">Valor Atualizado</th>
                      <th className="py-2.5 px-3 font-semibold">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {(adjustTargetUser.timeWallet?.auditLogs ?? []).map((entry) => {
                      const beforeSec = Math.max(
                        0,
                        typeof entry.balanceBeforeSeconds === 'number'
                          ? entry.balanceBeforeSeconds
                          : entry.balanceAfterSeconds - entry.deltaSeconds,
                      );
                      const afterSec = Math.max(0, entry.balanceAfterSeconds);
                      const isPositive = entry.deltaSeconds > 0;
                      const isNegative = entry.deltaSeconds < 0;
                      return (
                        <tr key={entry.id} className="hover:bg-white/[0.03]">
                          <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {formatDateTimePtBr(entry.timestamp)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                            {entry.actor || 'system'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                entry.action === 'admin_zero'
                                  ? 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
                                  : entry.action === 'admin_adjustment'
                                    ? 'bg-amber-950/70 text-amber-300 border border-amber-500/40'
                                    : entry.action === 'credit_purchase' || entry.action === 'signup_bonus'
                                      ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {entry.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {formatSecondsHMS(beforeSec)}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${
                              isPositive
                                ? 'text-emerald-400'
                                : isNegative
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {isPositive ? '+' : isNegative ? '−' : ''}
                            {formatSecondsHMS(Math.abs(entry.deltaSeconds))}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-white whitespace-nowrap">
                            {formatSecondsHMS(afterSec)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-200">{entry.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Live CRUD Self-Test Results */}
      {selfTestResult && (
        <section
          data-testid="admin-selftest-results"
          className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Resultado do Diagnóstico Transacional CRUD no Supabase
              </h2>
              <p className="text-xs text-slate-400">
                Executado em {formatDateTimePtBr(selfTestResult.executedAt)} · Tempo total:{' '}
                <strong className="font-mono text-white">{selfTestResult.totalDurationMs} ms</strong>
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                selfTestResult.ok
                  ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-950/50 text-rose-300 border-rose-500/30'
              }`}
            >
              {selfTestResult.ok
                ? '[Confirmado] 100% APROVADO NO SUPABASE'
                : 'FALHA DETECTADA'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {selfTestResult.steps.map((step) => (
              <div
                key={step.id}
                className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                  step.ok
                    ? 'border-emerald-500/30 bg-emerald-950/20'
                    : 'border-rose-500/30 bg-rose-950/20'
                }`}
              >
                {step.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{step.label}</span>
                    <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                      {step.operation} · {step.latencyMs} ms
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400">{step.table}</p>
                  <p className="text-xs text-slate-300">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-navigation Tabs */}
      <div className="relative border-b border-white/10 pb-3">
        <div
          role="tablist"
          aria-label="Abas de auditoria administrativa"
          className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar snap-x pr-8 sm:pr-0"
        >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'live_now'}
          data-testid="audit-tab-live-now"
          onClick={() => setActiveSubTab('live_now')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'live_now'
              ? 'bg-emerald-600 text-white'
              : 'bg-[#121726] border border-emerald-500/35 text-emerald-300 hover:bg-emerald-950/50'
          }`}
        >
          <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Ao Vivo Agora ({liveBroadcasts.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'accounts'}
          data-testid="audit-tab-accounts"
          onClick={() => setActiveSubTab('accounts')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'accounts'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Contas & Horas ({audit?.database.tables.app_accounts.count ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'partners'}
          data-testid="audit-tab-partners"
          onClick={() => setActiveSubTab('partners')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'partners'
              ? 'bg-emerald-600 text-white'
              : 'bg-[#121726] border border-emerald-500/30 text-emerald-300 hover:bg-emerald-950/40'
          }`}
        >
          <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Parceiros ({affiliatePartners.filter((p) => p.status === 'active').length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'packages_gifts'}
          data-testid="audit-tab-packages-gifts"
          onClick={() => setActiveSubTab('packages_gifts')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'packages_gifts'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Pacotes & Presentes</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'partnerships'}
          data-testid="audit-tab-partnerships"
          onClick={() => setActiveSubTab('partnerships')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'partnerships'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Handshake className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Parcerias ({partnerships.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'events'}
          data-testid="audit-tab-events"
          onClick={() => setActiveSubTab('events')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'events'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Eventos & Reconexões ({systemEvents.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'sessions'}
          data-testid="audit-tab-sessions"
          onClick={() => setActiveSubTab('sessions')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'sessions'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Sessões ({audit?.database.tables.app_sessions.count ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'history'}
          data-testid="audit-tab-history"
          onClick={() => setActiveSubTab('history')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'history'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Lives ({audit?.database.tables.live_session_history.count ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'quiz'}
          data-testid="audit-tab-quiz"
          onClick={() => setActiveSubTab('quiz')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'quiz'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Quiz ({audit?.database.tables.quiz_questions.count ?? 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'system'}
          data-testid="audit-tab-system"
          onClick={() => setActiveSubTab('system')}
          className={`inline-flex items-center gap-2 min-h-[44px] lg:min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 snap-start transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
            activeSubTab === 'system'
              ? 'bg-[#FF1E56] text-white'
              : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Infraestrutura</span>
        </button>
        </div>
        <div
          aria-hidden="true"
          className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-3 w-8 bg-gradient-to-l from-[#090C15] to-transparent"
        />
      </div>

      {/* 0. TAB: Ao Vivo Agora (Monitoramento em Tempo Real Exclusivo ADM) */}
      {activeSubTab === 'live_now' && (
        <section
          data-testid="admin-live-now-panel"
          className="rounded-2xl bg-[#121726] border border-emerald-500/30 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                <h2 className="text-base sm:text-lg font-bold text-white">
                  Criadores Ao Vivo em Tempo Real
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Visível exclusivamente para o administrador · Atualização automática a cada 5 segundos
                {liveBroadcastsUpdatedAt > 0
                  ? ` · Última checagem: ${formatDateTimePtBr(liveBroadcastsUpdatedAt)}`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchLiveBroadcasts()}
              data-testid="admin-refresh-live-now-btn"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] w-full sm:w-auto px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-950/40 hover:bg-emerald-950/70 text-xs font-bold text-emerald-200 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Atualizar Agora
            </button>
          </div>

          {liveBroadcasts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-6 sm:p-8 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-200">
                Nenhuma conta está transmitindo ao vivo neste momento.
              </p>
              <p className="text-xs text-slate-400">
                Assim que qualquer criador conectar uma live na plataforma, ela aparecerá aqui automaticamente.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile cards for Live Now */}
              <div className="md:hidden space-y-3">
                {liveBroadcasts.map((live) => (
                  <div
                    key={live.userId}
                    className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{live.displayName}</p>
                        <p className="font-mono text-[11px] text-rose-300 truncate">@{live.tiktokUsername}</p>
                        <p className="font-mono text-[11px] text-slate-400 truncate">{live.email}</p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                          live.status === 'connected'
                            ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-950/70 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            live.status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        {live.status === 'connected' ? 'Ao Vivo' : 'Reconectando'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 font-mono text-[11px]">
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Jogo</span>
                        <span className="text-slate-100 font-semibold font-sans">
                          {live.activeGame ? ACTIVE_GAME_LABELS[live.activeGame] || live.activeGame : 'Estúdio'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Tempo ao Vivo</span>
                        <span className="text-slate-200 tabular-nums">{formatSecondsHMS(live.durationSeconds)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Espectadores</span>
                        <span className="text-white font-bold tabular-nums">{live.viewerCount.toLocaleString('pt-BR')}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-sans">Diamantes</span>
                        <span className="text-amber-300 font-bold tabular-nums">{live.diamondsEarned.toLocaleString('pt-BR')} 💎</span>
                      </div>
                    </div>
                    <p className="font-mono text-[11px] text-slate-300 pt-1 border-t border-white/5">
                      {live.likesReceived.toLocaleString('pt-BR')} ❤️ · {live.giftsReceived.toLocaleString('pt-BR')} 🎁
                    </p>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 pr-3 font-semibold">Criador / Conta</th>
                      <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                      <th className="py-2.5 px-3 font-semibold">Jogo</th>
                      <th className="py-2.5 px-3 font-semibold">Espectadores</th>
                      <th className="py-2.5 px-3 font-semibold">Diamantes</th>
                      <th className="py-2.5 px-3 font-semibold">Curtidas / Presentes</th>
                      <th className="py-2.5 px-3 font-semibold">Tempo ao Vivo</th>
                      <th className="py-2.5 pl-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {liveBroadcasts.map((live) => (
                      <tr key={live.userId} className="hover:bg-white/[0.03]">
                        <td className="py-3 pr-3">
                          <div className="font-bold text-white">{live.displayName}</div>
                          <div className="font-mono text-slate-400">{live.email}</div>
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-rose-300">
                          @{live.tiktokUsername}
                        </td>
                        <td className="py-3 px-3 text-slate-200 font-semibold">
                          {live.activeGame ? ACTIVE_GAME_LABELS[live.activeGame] || live.activeGame : 'Estúdio'}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold tabular-nums text-white">
                          {live.viewerCount.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold tabular-nums text-amber-300">
                          {live.diamondsEarned.toLocaleString('pt-BR')} 💎
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-300">
                          {live.likesReceived.toLocaleString('pt-BR')} ❤️ · {live.giftsReceived.toLocaleString('pt-BR')} 🎁
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-300">
                          {formatSecondsHMS(live.durationSeconds)}
                        </td>
                        <td className="py-3 pl-3">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              live.status === 'connected'
                                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                                : 'bg-amber-950/70 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                live.status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
                              }`}
                            />
                            {live.status === 'connected' ? 'Ao Vivo' : 'Reconectando'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* 1. TAB: public.app_accounts + Hours Balance Management */}
      {activeSubTab === 'accounts' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Contas e Saldo de Horas em{' '}
                <code className="font-mono text-rose-400">public.app_accounts</code>
              </h2>
              <p className="text-xs text-slate-400">
                Gerencie horas disponíveis, tempo consumido, contas e sessões diretamente no banco.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar e-mail, nome, @tiktok ou ID..."
                className="w-full h-11 sm:h-9 pl-9 pr-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {missingUsernameWarningsCount > 0 && (
            <div
              role="status"
              data-testid="admin-missing-username-scope-alert"
              className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-100"
            >
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold text-amber-200">
                  {missingUsernameWarningsCount} conta(s) TikTok autenticadas somente com perfil básico
                </p>
                <p className="text-amber-100/85 leading-relaxed">
                  O login pelo <code className="font-mono">open_id</code> e{' '}
                  <code className="font-mono">display_name</code> funcionou normalmente via escopo{' '}
                  <code className="font-mono">user.info.basic</code> (sem campo{' '}
                  <code className="font-mono">@username</code>).
                </p>
              </div>
            </div>
          )}

          {/* Safety Backup CSV + SQL Query + Legacy Account Hours Transfer Panel */}
          <div
            data-testid="admin-hours-backup-and-migration-card"
            className="rounded-2xl border border-cyan-500/30 bg-[#0D1322] p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span>Backup de Segurança das Horas &amp; Vínculo de Contas Antigas</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Exporte todos os saldos atuais em planilha CSV (UTF-8 BOM, separador &ldquo;;&rdquo;)
                  para Excel/Google Sheets e transfira manualmente horas de contas antigas para o novo{' '}
                  <code className="font-mono text-cyan-300">tiktok_open_id</code> sem apagar nenhum registro.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="admin-export-hours-csv-btn"
                  disabled={exportingBackupCsv}
                  onClick={() => void handleExportHoursBackupCsv()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {exportingBackupCsv
                      ? 'Gerando CSV...'
                      : 'Exportar Backup de Horas (Planilha CSV)'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="admin-toggle-backup-sql-btn"
                  onClick={() => setShowBackupSql((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-white/15 bg-[#121726] hover:bg-white/10 text-slate-200 font-semibold text-xs cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span>{showBackupSql ? 'Ocultar SQL' : 'Query SQL de Backup'}</span>
                </button>
              </div>
            </div>

            {showBackupSql && backupSqlQuery && (
              <div className="rounded-xl border border-white/10 bg-[#090C15] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-cyan-300 font-bold">
                    SQL — Backup completo de horas (8 colunas oficiais)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(backupSqlQuery).then((ok) => {
                        if (ok) {
                          setBackupSqlCopied(true);
                          window.setTimeout(() => setBackupSqlCopied(false), 2200);
                        }
                      });
                    }}
                    className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3 lg:px-2.5 py-1.5 lg:py-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 text-cyan-200 text-xs lg:text-[11px] font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{backupSqlCopied ? 'Copiado!' : 'Copiar SQL'}</span>
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto max-h-56 leading-relaxed">
                  {backupSqlQuery}
                </pre>
              </div>
            )}

            {/* Manual Transfer: Legacy Account -> TikTok open_id */}
            <form
              onSubmit={(e) => void handleTransferLegacyHours(e)}
              className="rounded-xl border border-white/10 bg-[#121726]/80 p-3.5 sm:p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <ArrowRightLeft className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Transferir / Vincular Horas de Conta Antiga para Novo TikTok open_id</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="admin-transfer-legacy-select"
                    className="block text-[11px] font-semibold text-slate-300 mb-1"
                  >
                    1. Conta antiga (origem com horas)
                  </label>
                  <select
                    id="admin-transfer-legacy-select"
                    data-testid="admin-transfer-legacy-select"
                    value={transferLegacyAccountId}
                    onChange={(e) => setTransferLegacyAccountId(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="">Selecione a conta antiga...</option>
                    {audit.database.tables.app_accounts.rows
                      .filter((a) => !a.tiktokOpenId && (a.timeWallet?.availableSeconds ?? 0) > 0)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.email} · {formatSecondsHMS(a.timeWallet?.availableSeconds ?? 0)} ({a.id})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-transfer-target-openid"
                    className="block text-[11px] font-semibold text-slate-300 mb-1"
                  >
                    2. Conta TikTok destino (tiktok_open_id)
                  </label>
                  <select
                    id="admin-transfer-target-openid"
                    data-testid="admin-transfer-target-select"
                    value={transferTargetOpenId}
                    onChange={(e) => setTransferTargetOpenId(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="">Selecione a conta TikTok destino...</option>
                    {audit.database.tables.app_accounts.rows
                      .filter((a) => Boolean(a.tiktokOpenId))
                      .map((a) => (
                        <option key={a.id} value={a.tiktokOpenId || ''}>
                          {a.displayName} ({a.tiktokUsername ? `@${a.tiktokUsername}` : 'sem @'}) ·{' '}
                          {a.tiktokOpenId}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-transfer-note"
                    className="block text-[11px] font-semibold text-slate-300 mb-1"
                  >
                    3. Observação (opcional)
                  </label>
                  <input
                    id="admin-transfer-note"
                    data-testid="admin-transfer-note-input"
                    type="text"
                    maxLength={200}
                    value={transferNote}
                    onChange={(e) => setTransferNote(e.target.value)}
                    placeholder="Ex: Migração solicitada via suporte"
                    className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-400">
                  A transferência credita 100% do saldo restante no novo{' '}
                  <code className="font-mono text-slate-200">tiktok_open_id</code> e preserva o
                  registro original na auditoria.
                </p>
                <button
                  type="submit"
                  data-testid="admin-transfer-submit-btn"
                  disabled={transferringHours || !transferLegacyAccountId || !transferTargetOpenId}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {transferringHours
                      ? 'Transferindo saldo...'
                      : 'Transferir Saldo para TikTok open_id'}
                  </span>
                </button>
              </div>
            </form>

            {legacyTransfers.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Histórico de Transferências Legado → TikTok open_id ({legacyTransfers.length})
                </p>
                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#090C15] border-b border-white/10 text-slate-400">
                        <th className="py-2 px-3">Data</th>
                        <th className="py-2 px-3">Conta Antiga</th>
                        <th className="py-2 px-3">Destino (tiktok_open_id)</th>
                        <th className="py-2 px-3">Horas Transferidas</th>
                        <th className="py-2 px-3">Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {legacyTransfers.slice(0, 10).map((tr) => (
                        <tr key={tr.id} className="hover:bg-white/[0.02]">
                          <td className="py-2 px-3 font-mono text-slate-400">
                            {formatDateTimePtBr(tr.transferredAt)}
                          </td>
                          <td className="py-2 px-3">
                            <span className="font-semibold text-white">{tr.legacyEmail}</span>{' '}
                            <span className="font-mono text-slate-500">({tr.legacyAccountId})</span>
                          </td>
                          <td className="py-2 px-3">
                            <span className="font-semibold text-cyan-300 font-mono">
                              {tr.targetTikTokOpenId}
                            </span>{' '}
                            <span className="font-mono text-slate-500">({tr.targetAccountId})</span>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-emerald-300">
                            {formatSecondsHMS(tr.transferredSeconds)}
                          </td>
                          <td className="py-2 px-3 text-slate-400 font-mono">
                            {tr.adminEmail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Mobile cards for Accounts & Hours */}
          <div className="md:hidden space-y-3">
            {filteredAccounts.map((acc) => {
              const isSelf = acc.id === currentAdminId;
              const availSec = acc.timeWallet?.availableSeconds ?? 0;
              const usedSec = acc.timeWallet?.totalUsedSeconds ?? 0;
              const isActivePartner = Boolean(acc.isPartner || acc.partnerStatus === 'active');
              const hasPartnerProfile = Boolean(acc.partnerStatus);
              const partnerMutating = mutatingPartnerUserId === acc.id;
              const boundHandle = resolveAccountBoundHandle({
                tiktokBinding: acc.tiktokBinding,
                tiktokUsername: acc.tiktokUsername,
                settingsTikTokUsername: acc.settings.tiktokUsername,
              });
              return (
                <div
                  key={`mob-${acc.id}`}
                  className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{acc.displayName}</p>
                      <p className="font-mono text-[11px] text-slate-300 truncate">{acc.email}</p>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        {acc.tiktokOpenId ? `open_id: ${acc.tiktokOpenId}` : `id: ${acc.id}`}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold shrink-0 text-right">
                      {acc.isAdmin ? (
                        <span className="text-emerald-300">∞ Ilimitado</span>
                      ) : (
                        <span className={availSec > 0 ? 'text-emerald-300' : 'text-rose-400'}>
                          {formatSecondsHMS(availSec)}
                        </span>
                      )}
                      <span className="block text-[10px] text-slate-400 font-normal">
                        usadas: {formatSecondsHMS(usedSec)}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        acc.isAdmin
                          ? 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {acc.isAdmin ? 'ADMIN' : 'CRIADOR'}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        acc.tiktokOpenId
                          ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                          : 'bg-slate-700/60 text-slate-300 border border-white/10'
                      }`}
                    >
                      {acc.tiktokOpenId ? 'TIKTOK' : 'LEGADO'}
                    </span>
                    {isActivePartner && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        PARCEIRO
                      </span>
                    )}
                    {!isActivePartner && acc.partnerStatus === 'inactive' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-700/60 text-slate-300 border border-white/10">
                        EX-PARCEIRO
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
                    <div className="min-w-0">
                      <span className="text-slate-400 block text-[10px]">@TikTok</span>
                      <span className={boundHandle ? 'font-mono font-bold text-white truncate block' : 'text-slate-500'}>
                        {boundHandle ? `@${boundHandle}` : 'Sem @ vinculado'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-400 block text-[10px]">Lives / Diamantes</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {Number(acc.metrics.totalSessions || 0).toLocaleString('pt-BR')} ·{' '}
                        {Number(acc.metrics.totalDiamondsEarned || 0).toLocaleString('pt-BR')} 💎
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => handleOpenEditTikTokModal(acc)}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-950/40 font-semibold text-xs cursor-pointer"
                    >
                      <AtSign className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Trocar @</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAdjustTargetUser(acc);
                        setAdjustMinutes('60');
                      }}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border border-amber-500/35 text-amber-300 hover:bg-amber-950/40 font-semibold text-xs cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Horas</span>
                    </button>

                    {isActivePartner ? (
                      <button
                        type="button"
                        disabled={partnerMutating}
                        onClick={() =>
                          requestConfirmedAction(`remove-partner:${acc.id}`, () =>
                            handleDeactivateAffiliatePartner(acc.id),
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border font-semibold text-xs disabled:opacity-50 cursor-pointer ${
                          confirmingActionKey === `remove-partner:${acc.id}`
                            ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                            : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                        }`}
                      >
                        <UserMinus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {confirmingActionKey === `remove-partner:${acc.id}`
                            ? 'Confirmar?'
                            : 'Remover Parc.'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={partnerMutating}
                        onClick={() => void handleActivateAffiliatePartner(acc.id)}
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{hasPartnerProfile ? 'Reativar Parc.' : 'Tornar Parceiro'}</span>
                      </button>
                    )}

                    {hasPartnerProfile ? (
                      <button
                        type="button"
                        onClick={() => void handleInspectPartner(acc.id)}
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border border-sky-500/35 text-sky-300 hover:bg-sky-950/40 font-semibold text-xs cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Perfil Parceiro</span>
                      </button>
                    ) : isSelf ? (
                      <span className="inline-flex items-center justify-center min-h-[44px] text-[11px] font-semibold text-slate-500">
                        Sessão Atual
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirmedAction(`delete-acc:${acc.id}`, () =>
                            handleDeleteAccount(acc.id, acc.email),
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-lg border font-semibold text-xs cursor-pointer ${
                          confirmingActionKey === `delete-acc:${acc.id}`
                            ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                            : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {confirmingActionKey === `delete-acc:${acc.id}`
                            ? 'Confirmar?'
                            : 'Excluir'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Usuário / E-mail</th>
                  <th className="py-2.5 px-3 font-semibold">Papel</th>
                  <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                  <th className="py-2.5 px-3 font-semibold">Horas Disp. / Usadas</th>
                  <th className="py-2.5 px-3 font-semibold">Lives / Diamantes</th>
                  <th className="py-2.5 px-3 font-semibold">Criado em</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filteredAccounts.map((acc) => {
                  const isSelf = acc.id === currentAdminId;
                  const availSec = acc.timeWallet?.availableSeconds ?? 0;
                  const usedSec = acc.timeWallet?.totalUsedSeconds ?? 0;
                  const isActivePartner = Boolean(acc.isPartner || acc.partnerStatus === 'active');
                  const hasPartnerProfile = Boolean(acc.partnerStatus);
                  const partnerMutating = mutatingPartnerUserId === acc.id;
                  return (
                    <tr key={acc.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-3">
                        <div className="font-bold text-white">{acc.displayName}</div>
                        <div className="text-slate-300 font-mono">{acc.email}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {acc.tiktokOpenId ? `open_id: ${acc.tiktokOpenId}` : `id: ${acc.id}`}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              acc.isAdmin
                                ? 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
                                : 'bg-white/10 text-slate-200'
                            }`}
                          >
                            {acc.isAdmin ? 'ADMIN' : 'CRIADOR'}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              acc.tiktokOpenId
                                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                                : 'bg-slate-700/60 text-slate-300 border border-white/10'
                            }`}
                          >
                            {acc.tiktokOpenId ? 'TIKTOK' : 'LEGADO'}
                          </span>
                          {isActivePartner && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                              PARCEIRO
                            </span>
                          )}
                          {!isActivePartner && acc.partnerStatus === 'inactive' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-700/60 text-slate-300 border border-white/10">
                              EX-PARCEIRO
                            </span>
                          )}
                        </div>
                        {acc.partnerReferralCode && (
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-amber-300">
                            <span>ref: {acc.partnerReferralCode}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyPartnerRowLink(acc.id, acc.partnerReferralCode!)
                              }
                              className="inline-flex items-center gap-0.5 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              title="Copiar link exclusivo do parceiro"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>{copiedRowLinkUserId === acc.id ? 'Copiado' : 'Link'}</span>
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-200">
                        {(() => {
                          const boundHandle = resolveAccountBoundHandle({
                            tiktokBinding: acc.tiktokBinding,
                            tiktokUsername: acc.tiktokUsername,
                            settingsTikTokUsername: acc.settings.tiktokUsername,
                          });
                          return (
                            <>
                              <span
                                data-testid={`admin-account-tiktok-${acc.id}`}
                                className={boundHandle ? 'text-white' : 'text-slate-500 font-sans text-xs'}
                              >
                                {boundHandle ? `@${boundHandle}` : 'Sem @ vinculado'}
                              </span>
                              {acc.tiktokBinding?.updatedByAdminEmail && (
                                <div className="text-[10px] font-sans text-sky-300 mt-0.5">
                                  alterado por ADM
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {acc.isAdmin ? (
                          <div className="text-emerald-300 font-bold">∞ Ilimitado</div>
                        ) : (
                          <div className={availSec > 0 ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'}>
                            {formatSecondsHMS(availSec)}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400">
                          usadas: {formatSecondsHMS(usedSec)}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-300">
                        {Number(acc.metrics.totalSessions || 0).toLocaleString('pt-BR')} lives ·{' '}
                        {Number(acc.metrics.totalDiamondsEarned || 0).toLocaleString('pt-BR')} 💎
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-mono">
                        {formatDateTimePtBr(acc.createdAt)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          {isActivePartner ? (
                            <button
                              type="button"
                              data-testid={`admin-remove-partner-btn-${acc.id}`}
                              disabled={partnerMutating}
                              onClick={() =>
                                requestConfirmedAction(`remove-partner:${acc.id}`, () =>
                                  handleDeactivateAffiliatePartner(acc.id),
                                )
                              }
                              className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-2.5 py-2 lg:py-1.5 rounded-lg border font-semibold text-xs disabled:opacity-50 cursor-pointer ${
                                confirmingActionKey === `remove-partner:${acc.id}`
                                  ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                                  : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                              }`}
                            >
                              <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {confirmingActionKey === `remove-partner:${acc.id}`
                                  ? 'Confirmar?'
                                  : 'Remover Parceiro'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid={`admin-make-partner-btn-${acc.id}`}
                              disabled={partnerMutating}
                              onClick={() => void handleActivateAffiliatePartner(acc.id)}
                              className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-2.5 py-2 lg:py-1.5 rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{hasPartnerProfile ? 'Reativar Parceiro' : 'Tornar Parceiro'}</span>
                            </button>
                          )}

                          {hasPartnerProfile && (
                            <button
                              type="button"
                              data-testid={`admin-view-partner-btn-${acc.id}`}
                              onClick={() => void handleInspectPartner(acc.id)}
                              className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-2.5 py-2 lg:py-1.5 rounded-lg border border-sky-500/35 text-sky-300 hover:bg-sky-950/40 font-semibold text-xs cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Perfil Parceiro</span>
                            </button>
                          )}

                          <button
                            type="button"
                            data-testid={`admin-edit-tiktok-btn-${acc.id}`}
                            onClick={() => handleOpenEditTikTokModal(acc)}
                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-3 lg:px-2.5 py-2 lg:py-1.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-950/40 font-semibold text-xs cursor-pointer"
                          >
                            <AtSign className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Trocar @</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTargetUser(acc);
                              setAdjustMinutes('60');
                            }}
                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-3 lg:px-2.5 py-2 lg:py-1.5 rounded-lg border border-amber-500/35 text-amber-300 hover:bg-amber-950/40 font-semibold text-xs cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Horas</span>
                          </button>

                          {isSelf ? (
                            <span className="text-[11px] font-semibold text-slate-500 px-2">
                              Sessão Atual
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirmedAction(`delete-acc:${acc.id}`, () =>
                                  handleDeleteAccount(acc.id, acc.email),
                                )
                              }
                              className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-3 lg:px-2.5 py-2 lg:py-1.5 rounded-lg border font-semibold text-xs cursor-pointer ${
                                confirmingActionKey === `delete-acc:${acc.id}`
                                  ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                                  : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {confirmingActionKey === `delete-acc:${acc.id}`
                                  ? 'Confirmar?'
                                  : 'Excluir'}
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 1B. TAB: Parceiros & Afiliados */}
      {activeSubTab === 'partners' && audit && (
        <AdminPartnersSection
          partners={affiliatePartners}
          referrals={partnerReferrals}
          auditLogs={partnerAuditLogs}
          withdrawals={partnerWithdrawals}
          payoutsConfig={payoutsConfig}
          savingPayoutsConfig={savingPayoutsConfig}
          testingPayoutsConnection={testingPayoutsConnection}
          payoutConnectionTestResult={payoutConnectionTestResult}
          mutatingWithdrawalId={mutatingWithdrawalId}
          programSettings={partnerProgramSettings}
          savingGlobalRate={savingGlobalPartnerRate}
          dedicatedTablesReady={partnerDedicatedTablesReady}
          mutatingUserId={mutatingPartnerUserId}
          onInspectPartner={(uid) => void handleInspectPartner(uid)}
          onActivatePartner={(uid) => void handleActivateAffiliatePartner(uid)}
          onDeactivatePartner={(uid) => void handleDeactivateAffiliatePartner(uid)}
          onUpdateGlobalRate={(payload) => handleUpdateGlobalCommissionRate(payload)}
          onSavePayoutsConfig={(payload) => handleSavePayoutsConfig(payload)}
          onTestPayoutsConnection={(payload) => handleTestPayoutsConnection(payload)}
          onDispatchWithdrawalPayout={(wid) => handleDispatchWithdrawalPayout(wid)}
          onSyncWithdrawalPayout={(wid) => handleSyncWithdrawalPayout(wid)}
          onRejectWithdrawal={(wid, note) => handleRejectWithdrawal(wid, note)}
          onCopySchemaSql={audit.database.schemaSql ? () => {
            void copyTextToClipboard(audit.database.schemaSql || '').then((ok) => {
              if (ok) {
                setSqlCopied(true);
                setActionFeedback('SQL completo copiado para a área de transferência! Cole no SQL Editor do Supabase.');
                window.setTimeout(() => setSqlCopied(false), 2500);
              }
            });
          } : undefined}
          onGoToAccounts={() => setActiveSubTab('accounts')}
        />
      )}

      {/* 2. TAB: Parcerias */}
      {activeSubTab === 'partnerships' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Solicitações de Parceria Level Up Live
            </h2>
            <p className="text-xs text-slate-400">
              Analise propostas enviadas por criadores e atualize o status e observações internas.
            </p>
          </div>

          {partnerships.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-8 text-center text-xs text-slate-400">
              Nenhuma solicitação de parceria registrada até o momento.
            </div>
          ) : (
            <div className="space-y-4">
              {partnerships.map((row) => {
                const draft = partnerDrafts[row.id] ?? {
                  status: row.status,
                  adminNote: row.adminNote || '',
                };
                const badge = PARTNERSHIP_STATUS_LABEL[row.status];
                return (
                  <div
                    key={row.id}
                    className="rounded-xl border border-white/10 bg-[#161D31] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-white">
                            {row.fullName}
                          </h3>
                          <span className="font-mono text-xs text-rose-400">
                            @{row.tiktokUsername}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${badge.colorClass}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {row.partnershipType} · {row.followersCount.toLocaleString('pt-BR')} seguidores ·{' '}
                          <span className="font-mono text-slate-300">{row.email}</span> · WhatsApp:{' '}
                          <span className="font-mono text-slate-300">{row.whatsapp}</span>
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        {formatDateTimePtBr(row.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-200 bg-[#090C15] border border-white/10 rounded-lg p-3 leading-relaxed">
                      {row.proposal}
                    </p>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setPartnerDrafts((prev) => ({
                            ...prev,
                            [row.id]: {
                              status: e.target.value as PartnershipStatus,
                              adminNote: draft.adminNote,
                            },
                          }))
                        }
                        className="h-11 sm:h-9 px-3 rounded-lg border border-white/15 bg-[#090C15] text-base sm:text-xs font-semibold text-white cursor-pointer"
                      >
                        <option value="pending">Pendente</option>
                        <option value="reviewing">Em Análise</option>
                        <option value="approved">Aprovada</option>
                        <option value="rejected">Recusada</option>
                      </select>

                      <input
                        type="text"
                        value={draft.adminNote}
                        onChange={(e) =>
                          setPartnerDrafts((prev) => ({
                            ...prev,
                            [row.id]: {
                              status: draft.status,
                              adminNote: e.target.value,
                            },
                          }))
                        }
                        placeholder="Observação administrativa (opcional)..."
                        className="flex-1 h-11 sm:h-9 px-3 rounded-lg border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500"
                      />

                      <button
                        type="button"
                        disabled={savingPartnerId === row.id}
                        onClick={() => void handleUpdatePartnership(row)}
                        className="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {savingPartnerId === row.id ? 'Salvando...' : 'Salvar Status'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 3. TAB: Eventos & Reconexões */}
      {activeSubTab === 'events' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Eventos do Sistema, Sincronizações e Reconexões
            </h2>
            <p className="text-xs text-slate-400">
              Auditoria de quedas de rede, reconexões automáticas, encerramentos de saldo e ações administrativas.
            </p>
          </div>

          {systemEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-8 text-center text-xs text-slate-400">
              Nenhum evento de sistema registrado ainda.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {systemEvents.map((ev) => (
                  <div
                    key={`mob-ev-${ev.id}`}
                    className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                          ev.severity === 'error'
                            ? 'bg-rose-950/60 text-rose-300 border border-rose-500/30'
                            : ev.severity === 'warning'
                              ? 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {ev.category}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {formatDateTimePtBr(ev.timestamp)}
                      </span>
                    </div>
                    <div className="font-semibold text-white">{ev.message}</div>
                    {ev.detail && <p className="text-slate-300 break-words">{ev.detail}</p>}
                    <div className="text-[11px] font-mono text-slate-400 break-all pt-1 border-t border-white/5">
                      {ev.userEmail || '—'}
                      {ev.tiktokUsername ? ` (@${ev.tiktokUsername})` : ''}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 pr-3 font-semibold">Categoria</th>
                      <th className="py-2.5 px-3 font-semibold">Mensagem & Detalhes</th>
                      <th className="py-2.5 px-3 font-semibold">Conta / @TikTok</th>
                      <th className="py-2.5 pl-3 font-semibold">Data/Hora</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {systemEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-white/[0.03]">
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                              ev.severity === 'error'
                                ? 'bg-rose-950/60 text-rose-300 border border-rose-500/30'
                                : ev.severity === 'warning'
                                  ? 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
                                  : 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {ev.category}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-white">{ev.message}</div>
                          {ev.detail && <div className="text-slate-400 mt-0.5">{ev.detail}</div>}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-300">
                          {ev.userEmail || '—'}
                          {ev.tiktokUsername ? ` (@${ev.tiktokUsername})` : ''}
                        </td>
                        <td className="py-3 pl-3 font-mono text-slate-400 whitespace-nowrap">
                          {formatDateTimePtBr(ev.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* 4. TAB: public.app_sessions */}
      {activeSubTab === 'sessions' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Sessões Autenticadas em{' '}
              <code className="font-mono text-rose-400">public.app_sessions</code>
            </h2>
            <p className="text-xs text-slate-400">
              Tokens de sessão persistidos no Supabase com revogação instantânea pelo administrador.
            </p>
          </div>

          <div className="md:hidden space-y-2.5">
            {audit.database.tables.app_sessions.rows.map((ses) => {
              const key = `revoke-ses:${ses.tokenPrefix}`;
              const confirming = confirmingActionKey === key;
              return (
                <div
                  key={`mob-ses-${ses.tokenPrefix}-${ses.createdAt}`}
                  className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{ses.userDisplayName}</div>
                      <div className="font-mono text-[11px] text-slate-400 truncate">
                        {ses.userEmail}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-emerald-400 shrink-0">
                      {ses.ttlRemainingMinutes} min
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1 border-t border-white/5">
                    <span>Token: {ses.tokenPrefix}...</span>
                    <span>Exp: {formatDateTimePtBr(ses.expiresAt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirmedAction(key, () =>
                        handleRevokeSession(ses.tokenPrefix, ses.userEmail),
                      )
                    }
                    className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border font-semibold text-xs cursor-pointer ${
                      confirming
                        ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                        : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{confirming ? 'Toque novamente para revogar' : 'Revogar Sessão'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Token (Prefixo)</th>
                  <th className="py-2.5 px-3 font-semibold">Conta Vinculada</th>
                  <th className="py-2.5 px-3 font-semibold">Criada em</th>
                  <th className="py-2.5 px-3 font-semibold">Expira em</th>
                  <th className="py-2.5 px-3 font-semibold">TTL Restante</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {audit.database.tables.app_sessions.rows.map((ses) => {
                  const key = `revoke-ses:${ses.tokenPrefix}`;
                  const confirming = confirmingActionKey === key;
                  return (
                    <tr key={ses.tokenPrefix + ses.createdAt} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-3 font-mono font-bold text-white">
                        {ses.tokenPrefix}...
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-white">{ses.userDisplayName}</div>
                        <div className="font-mono text-slate-400">{ses.userEmail}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {formatDateTimePtBr(ses.createdAt)}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {formatDateTimePtBr(ses.expiresAt)}
                      </td>
                      <td className="py-3 px-3 font-mono text-emerald-400 font-semibold">
                        {ses.ttlRemainingMinutes} min
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirmedAction(key, () =>
                              handleRevokeSession(ses.tokenPrefix, ses.userEmail),
                            )
                          }
                          className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] px-3 lg:px-2.5 py-2 lg:py-1.5 rounded-lg border font-semibold text-xs cursor-pointer ${
                            confirming
                              ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                              : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{confirming ? 'Confirmar?' : 'Revogar'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. TAB: public.live_session_history */}
      {activeSubTab === 'history' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Histórico de Lives em{' '}
              <code className="font-mono text-rose-400">public.live_session_history</code>
            </h2>
            <p className="text-xs text-slate-400">
              Registros individuais de cada transmissão encerrada ou sincronizada no Supabase.
            </p>
          </div>

          {audit.database.tables.live_session_history.rows.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#161D31] p-6 text-center text-xs text-slate-400">
              Nenhuma sessão de live encerrada ainda em{' '}
              <code className="font-mono font-bold text-white">public.live_session_history</code>.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {audit.database.tables.live_session_history.rows.map((h) => (
                  <div
                    key={`mob-h-${h.id}`}
                    className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono font-bold text-white truncate">
                        @{h.tiktok_username}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {formatDateTimePtBr(Number(h.started_at))}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-white/10 font-mono text-[11px]">
                      <div>
                        <span className="text-slate-400 font-sans block text-[10px]">Duração / Pico</span>
                        <span className="text-slate-200">{h.duration_minutes} min · pico {h.peak_viewers}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-sans block text-[10px]">Rodadas</span>
                        <span className="text-slate-200">{h.rounds_played} ({h.heroes_wins}H × {h.villain_wins}V)</span>
                      </div>
                    </div>
                    <div className="font-mono text-[11px] text-slate-300 pt-1 border-t border-white/5">
                      {Number(h.diamonds_earned || 0).toLocaleString('pt-BR')} 💎 ·{' '}
                      {Number(h.likes_received || 0).toLocaleString('pt-BR')} ❤️
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 pr-3 font-semibold">ID / Usuário</th>
                      <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                      <th className="py-2.5 px-3 font-semibold">Duração / Pico</th>
                      <th className="py-2.5 px-3 font-semibold">Rodadas (H × V)</th>
                      <th className="py-2.5 px-3 font-semibold">Diamantes / Curtidas</th>
                      <th className="py-2.5 pl-3 font-semibold">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {audit.database.tables.live_session_history.rows.map((h) => (
                      <tr key={h.id} className="hover:bg-white/[0.03]">
                        <td className="py-3 pr-3 font-mono">
                          <div className="font-bold text-white">{h.id}</div>
                          <div className="text-slate-400">{h.user_id}</div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-200">
                          @{h.tiktok_username}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-300">
                          {h.duration_minutes} min · pico {h.peak_viewers}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-300">
                          {h.rounds_played} ({h.heroes_wins}H × {h.villain_wins}V)
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-300">
                          {Number(h.diamonds_earned || 0).toLocaleString('pt-BR')} 💎 ·{' '}
                          {Number(h.likes_received || 0).toLocaleString('pt-BR')} ❤️
                        </td>
                        <td className="py-3 pl-3 font-mono text-slate-400">
                          {formatDateTimePtBr(Number(h.started_at))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* 6. TAB: public.quiz_questions */}
      {activeSubTab === 'quiz' && audit && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Catálogo de Perguntas em{' '}
                <code className="font-mono text-rose-400">public.quiz_questions</code>
              </h2>
              <p className="text-xs text-slate-400">
                Total de{' '}
                <strong className="font-mono text-white">
                  {audit.database.tables.quiz_questions.count}
                </strong>{' '}
                perguntas distribuídas por categoria diretamente no Supabase PostgreSQL.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopySql()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-white/15 bg-[#161D31] hover:bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sqlCopied ? 'SQL Copiado!' : 'Copiar Schema SQL Completo'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {audit.database.tables.quiz_questions.categories.map((cat) => (
              <div
                key={cat.category}
                className="rounded-xl border border-white/10 bg-[#161D31] p-3.5"
              >
                <p className="text-xs font-bold text-white truncate">{cat.category}</p>
                <p className="text-lg font-bold font-mono text-rose-400 mt-1">
                  {cat.count} perguntas
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 1B. TAB: Pacotes de Horas & Presentes Padrão por Jogo */}
      {activeSubTab === 'packages_gifts' && (
        <div data-testid="admin-packages-gifts-section" className="space-y-6">
          {/* Package Prices Editor */}
          <section className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Coins className="w-4 h-4" aria-hidden="true" />
                  <span>Valores dos Pacotes de Jogos (PIX / Mercado Pago)</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  Editar Preços e Descrições dos Planos de Horas
                </h2>
                <p className="text-xs text-slate-400">
                  As alterações salvas aqui atualizam imediatamente a página pública de planos, a
                  tela de recarga e a cobrança PIX no servidor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const resetDrafts: Record<string, { priceInput: string; subtitle: string }> = {};
                  for (const pkg of DEFAULT_CREDIT_PACKAGES) {
                    resetDrafts[pkg.id] = {
                      priceInput: pkg.priceBrl.toFixed(2),
                      subtitle: pkg.subtitle,
                    };
                  }
                  setPackageDrafts(resetDrafts);
                }}
                className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto px-3 py-1.5 rounded-xl border border-white/15 bg-[#161D31] hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Restaurar Valores Originais
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePackageOverrides(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {DEFAULT_CREDIT_PACKAGES.map((pkg) => {
                  const draft = packageDrafts[pkg.id] ?? {
                    priceInput: pkg.priceBrl.toFixed(2),
                    subtitle: pkg.subtitle,
                  };
                  return (
                    <div
                      key={pkg.id}
                      data-testid={`admin-package-card-${pkg.id}`}
                      className="rounded-xl border border-white/10 bg-[#161D31] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-white">{pkg.name}</span>
                        <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/50 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                          {pkg.hours}h ({pkg.id})
                        </span>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                          Valor em Reais (R$)
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.50"
                          max="10000"
                          data-testid={`admin-package-price-${pkg.id}`}
                          value={draft.priceInput}
                          onChange={(e) =>
                            setPackageDrafts((prev) => ({
                              ...prev,
                              [pkg.id]: {
                                ...draft,
                                priceInput: e.target.value,
                              },
                            }))
                          }
                          className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                          Subtítulo do Pacote
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          data-testid={`admin-package-subtitle-${pkg.id}`}
                          value={draft.subtitle}
                          onChange={(e) =>
                            setPackageDrafts((prev) => ({
                              ...prev,
                              [pkg.id]: {
                                ...draft,
                                subtitle: e.target.value,
                              },
                            }))
                          }
                          className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  data-testid="admin-save-packages-btn"
                  disabled={savingPackages}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {savingPackages
                      ? 'Salvando Pacotes no Supabase...'
                      : 'Salvar Valores dos Pacotes'}
                  </span>
                </button>
              </div>
            </form>
          </section>

          {/* Default Gifts Per Game Editor */}
          <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-400">
                  <Gift className="w-4 h-4" aria-hidden="true" />
                  <span>Presentes Padrão por Jogo</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  Configurar Presentes Padrão de Cada Jogo
                </h2>
                <p className="text-xs text-slate-400">
                  Escolha o jogo abaixo e personalize os 6 presentes de Ajuda e 6 de Atrapalhar que
                  virão configurados por padrão para todos os streamers.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  data-testid="admin-gift-game-community-tower"
                  onClick={() => setSelectedGiftGame('community-tower')}
                  className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedGiftGame === 'community-tower'
                      ? 'bg-emerald-600 text-white border-emerald-400'
                      : 'bg-[#161D31] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  Torre da Comunidade 2D
                </button>
                <button
                  type="button"
                  data-testid="admin-gift-game-spiral-tower"
                  onClick={() => setSelectedGiftGame('spiral-tower')}
                  className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedGiftGame === 'spiral-tower'
                      ? 'bg-emerald-600 text-white border-emerald-400'
                      : 'bg-[#161D31] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  Torre Espiral 3D
                </button>
              </div>
            </div>

            <GlobalGiftConfigPanel
              authToken={authToken}
              configs={
                defaultGameGiftsDraft[selectedGiftGame] ?? createDefaultGlobalGiftConfigs()
              }
              onChange={(next) =>
                setDefaultGameGiftsDraft((prev) => ({
                  ...prev,
                  [selectedGiftGame]: next,
                }))
              }
              onSaveGlobal={(next) => handleSaveDefaultGameGifts(selectedGiftGame, next)}
            />
          </section>
        </div>
      )}

      {/* 7. TAB: Infrastructure, Performance & Security Compliance */}
      {activeSubTab === 'system' && audit && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-rose-400" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-white">
                Métricas de Infraestrutura e API em Tempo Real
              </h2>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#161D31] border border-white/10 p-3">
                <dt className="text-slate-400">Uptime do Servidor</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {formatUptime(audit.system.uptimeSeconds)} ({audit.system.nodeVersion})
                </dd>
              </div>
              <div className="rounded-xl bg-[#161D31] border border-white/10 p-3">
                <dt className="text-slate-400">Memória RAM (RSS / Heap)</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.resources.rssMb} MB / {audit.system.resources.heapUsedMb} MB
                </dd>
              </div>
              <div className="rounded-xl bg-[#161D31] border border-white/10 p-3">
                <dt className="text-slate-400">Latência API (P50 / P95 / P99)</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.apiMetrics.p50LatencyMs} / {audit.system.apiMetrics.p95LatencyMs} /{' '}
                  {audit.system.apiMetrics.p99LatencyMs} ms
                </dd>
              </div>
              <div className="rounded-xl bg-[#161D31] border border-white/10 p-3">
                <dt className="text-slate-400">Requisições / Erros 5xx</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.apiMetrics.totalRequests} reqs ·{' '}
                  <span className="text-emerald-400">
                    {audit.system.apiMetrics.totalErrors5xx} erros 5xx
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-white">
                Conformidade de Segurança e Persistência
              </h2>
            </div>

            <ul className="space-y-2.5 text-xs text-slate-300">
              <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Fonte Única de Dados (Single Source of Truth)</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] {audit.compliance.singleSourceOfTruth}
                </span>
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Chaves em window.localStorage / sessionStorage</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] {browserLocalStorageCount} / {browserSessionStorageCount} chaves
                </span>
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Arquivos JSON locais (.data/accounts.json)</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] Eliminados
                </span>
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Criptografia de Senhas</span>
                <span className="font-mono font-bold text-white">
                  {audit.compliance.passwordHashing}
                </span>
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>Transporte de Sessão</span>
                <span className="font-mono font-bold text-white">
                  {audit.compliance.sessionTransport}
                </span>
              </li>
            </ul>
          </section>
        </div>
      )}

      {(selectedPartnerDetail || partnerDetailLoading) && (
        <AdminPartnerProfileModal
          detail={selectedPartnerDetail}
          loading={partnerDetailLoading}
          mutating={
            Boolean(
              selectedPartnerDetail &&
                mutatingPartnerUserId === selectedPartnerDetail.partner.userId,
            )
          }
          savingRate={savingPartnerRate}
          mutatingWithdrawalId={mutatingWithdrawalId}
          onClose={() => {
            setSelectedPartnerDetail(null);
            setPartnerDetailLoading(false);
          }}
          onRefresh={(uid) => void handleInspectPartner(uid)}
          onActivate={(uid) => void handleActivateAffiliatePartner(uid)}
          onDeactivate={(uid) => void handleDeactivateAffiliatePartner(uid)}
          onUpdateCommissionRate={(uid, payload) =>
            handleUpdatePartnerCommissionRate(uid, payload)
          }
          onDispatchWithdrawalPayout={(wid) => handleDispatchWithdrawalPayout(wid)}
          onSyncWithdrawalPayout={(wid) => handleSyncWithdrawalPayout(wid)}
          onRejectWithdrawal={(wid, note) => handleRejectWithdrawal(wid, note)}
        />
      )}

      {editTikTokTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-tiktok-title"
          data-testid="admin-edit-tiktok-modal"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm ui-backdrop-fade"
          onClick={(e) => {
            if (e.target === e.currentTarget && !editTikTokSaving) {
              setEditTikTokTarget(null);
              setEditTikTokError(null);
            }
          }}
        >
          <div className="w-full max-w-md max-h-[92dvh] sm:max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#121726] border-t sm:border border-white/15 shadow-2xl overflow-hidden ui-sheet-up">
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-white/20" />
            </div>
            <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-3 sm:pt-5 pb-3.5 sm:pb-4 border-b border-white/10 shrink-0">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
                  <AtSign className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="admin-edit-tiktok-title"
                    className="font-display text-base font-bold text-white leading-snug"
                  >
                    Alterar @ do TikTok do Usuário
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {editTikTokTarget.displayName} · {editTikTokTarget.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={editTikTokSaving}
                onClick={() => {
                  setEditTikTokTarget(null);
                  setEditTikTokError(null);
                }}
                aria-label="Fechar modal de alteração de @"
                className="w-11 h-11 lg:w-9 lg:h-9 shrink-0 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveAdminTikTokHandle(false);
              }}
              className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] space-y-4"
            >
              {(() => {
                const currentBound = resolveAccountBoundHandle({
                  tiktokBinding: editTikTokTarget.tiktokBinding,
                  tiktokUsername: editTikTokTarget.tiktokUsername,
                  settingsTikTokUsername: editTikTokTarget.settings.tiktokUsername,
                });
                return (
                  <div className="rounded-xl bg-[#090C15] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">@ atual vinculado:</span>
                    <span className="font-mono font-bold text-white truncate">
                      {currentBound ? `@${currentBound}` : 'Sem @ vinculado'}
                    </span>
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-edit-tiktok-input"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Novo @ do TikTok
                </label>
                <div className="relative">
                  <AtSign
                    className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-edit-tiktok-input"
                    type="text"
                    data-testid="admin-edit-tiktok-input"
                    value={editTikTokInput}
                    onChange={(e) => {
                      setEditTikTokInput(e.target.value);
                      if (editTikTokError) setEditTikTokError(null);
                    }}
                    disabled={editTikTokSaving}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="novo_arroba_tiktok"
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#090C15] border border-white/15 text-base sm:text-sm font-mono font-semibold text-white placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  O novo @ entra em vigor imediatamente e permanece bloqueado para edição manual do
                  usuário comum.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-edit-tiktok-reason"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Motivo (registrado na auditoria)
                </label>
                <input
                  id="admin-edit-tiktok-reason"
                  type="text"
                  data-testid="admin-edit-tiktok-reason-input"
                  value={editTikTokReason}
                  onChange={(e) => setEditTikTokReason(e.target.value)}
                  disabled={editTikTokSaving}
                  placeholder="Ex.: Solicitação via suporte"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-xl bg-[#090C15] border border-white/15 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              {editTikTokError && (
                <div
                  role="alert"
                  data-testid="admin-edit-tiktok-error"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {editTikTokError}
                </div>
              )}

              <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
                <div className="grid grid-cols-2 sm:flex items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    data-testid="admin-edit-tiktok-cancel-btn"
                    disabled={editTikTokSaving}
                    onClick={() => {
                      setEditTikTokTarget(null);
                      setEditTikTokError(null);
                    }}
                    className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    data-testid="admin-edit-tiktok-save-btn"
                    disabled={editTikTokSaving}
                    className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    {editTikTokSaving ? 'Salvando...' : 'Salvar novo @'}
                  </button>
                </div>

                {resolveAccountBoundHandle({
                  tiktokBinding: editTikTokTarget.tiktokBinding,
                  tiktokUsername: editTikTokTarget.tiktokUsername,
                  settingsTikTokUsername: editTikTokTarget.settings.tiktokUsername,
                }) && (
                  <button
                    type="button"
                    data-testid="admin-edit-tiktok-clear-btn"
                    disabled={editTikTokSaving}
                    onClick={() => void handleSaveAdminTikTokHandle(true)}
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border border-amber-500/35 bg-amber-950/25 hover:bg-amber-950/45 text-xs font-semibold text-amber-200 disabled:opacity-50 cursor-pointer"
                  >
                    Desvincular @ (deixar em branco para o usuário vincular novamente)
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
