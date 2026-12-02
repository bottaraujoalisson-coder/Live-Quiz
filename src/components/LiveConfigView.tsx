import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Gamepad2,
  Loader2,
  Monitor,
  Palette,
  Pencil,
  Play,
  Plug,
  Radio,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  SwitchCamera,
  Trophy,
  UserX,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { TikTokSyncState, VerifiedTikTokSync } from '../hooks/useTikTokLive';
import type {
  AccountBroadcastPosition,
  AccountBroadcastTheme,
  AccountDefaultGameTab,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import type {
  LivePixAlertPosition,
  LivePixUserSettings,
} from '../types/livepix';
import type { LiveConnectionStatus, QuizTtsVoiceName } from '../types/tiktok';
import { CAMERA_SPLIT_LABELS, type CameraSplitPreset } from '../utils/cameraHelpers';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import {
  LIVEPIX_DEFAULT_WIDGET_HEIGHT,
  LIVEPIX_DEFAULT_WIDGET_WIDTH,
  LIVEPIX_WIDGET_PLACEHOLDER,
  createDefaultLivePixSettings,
  sanitizeLivePixWidgetUrl,
  validateLivePixWidgetUrl,
} from '../utils/livepixHelpers';
import { sanitizeUsername } from '../utils/tiktokHelpers';
import { LiveCameraStage } from './LiveCameraStage';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';
import { Button, Input, Select } from './ui/primitives';

type ConfigSectionFilter = 'all' | 'tiktok' | 'camera' | 'livepix' | 'appearance' | 'profile';

interface LiveConfigViewProps {
  authToken: string | null;
  account: UserAccountPublic;
  usernameInput: string;
  onUsernameChange: (val: string) => void;
  status: LiveConnectionStatus;
  activeUsername: string;
  browserOnline: boolean;
  checkingStatus: boolean;
  syncState: TikTokSyncState;
  verifiedSync: VerifiedTikTokSync | null;
  validationError: string | null;
  onSyncTikTok: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onOpenGame: (tab: AccountDefaultGameTab) => void;
  camera: LiveCameraController;
  broadcastTitle: string;
  onBroadcastTitleChange: (val: string) => void;
  broadcastTheme: AccountBroadcastTheme;
  onBroadcastThemeChange: (theme: AccountBroadcastTheme) => void;
  broadcastPosition: AccountBroadcastPosition;
  onBroadcastPositionChange: (pos: AccountBroadcastPosition) => void;
  voiceEnabled: boolean;
  onVoiceEnabledChange: (enabled: boolean) => void;
  voiceName: QuizTtsVoiceName;
  onVoiceNameChange: (name: QuizTtsVoiceName) => void;
  antiIdleEnabled: boolean;
  onAntiIdleEnabledChange: (enabled: boolean) => void;
  antiIdleSoundEnabled: boolean;
  onAntiIdleSoundEnabledChange: (enabled: boolean) => void;
  defaultGameTab: AccountDefaultGameTab;
  onDefaultGameTabChange: (tab: AccountDefaultGameTab) => void;
  cameraEnabledByDefault: boolean;
  onCameraEnabledByDefaultChange: (enabled: boolean) => void;
  autoReconnect: boolean;
  onAutoReconnectChange: (enabled: boolean) => void;
  processInitialData: boolean;
  onProcessInitialDataChange: (enabled: boolean) => void;
  towerAutoPlay: boolean;
  onTowerAutoPlayChange: (enabled: boolean) => void;
  livepixSettings: LivePixUserSettings;
  livepixReloadNonce: number;
  onReloadLivePixWidget: () => void;
  onLivePixSettingsChange: (patch: Partial<LivePixUserSettings>) => void;
  onSaveAllSettings: (patch?: Partial<UserAccountSettings>) => Promise<boolean>;
  onUpdateProfile?: (
    displayName: string,
  ) => Promise<{ ok: boolean; account?: UserAccountPublic; error?: string }>;
  onDeleteAccount?: () => Promise<boolean>;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
  testId,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testId?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070B14]/75 px-3.5 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-semibold text-white cursor-pointer">
          {label}
        </label>
        {description && (
          <p className="mt-0.5 text-xs text-slate-400 leading-snug">{description}</p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
          checked
            ? 'bg-emerald-600 border-emerald-400/50'
            : 'bg-slate-800 border-white/15'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function LiveConfigView({
  authToken,
  account,
  usernameInput,
  onUsernameChange,
  status,
  activeUsername,
  browserOnline,
  checkingStatus,
  syncState,
  verifiedSync,
  validationError,
  onSyncTikTok,
  onConnect,
  onDisconnect,
  onOpenGame,
  camera,
  broadcastTitle,
  onBroadcastTitleChange,
  broadcastTheme,
  onBroadcastThemeChange,
  broadcastPosition,
  onBroadcastPositionChange,
  voiceEnabled,
  onVoiceEnabledChange,
  voiceName,
  onVoiceNameChange,
  antiIdleEnabled,
  onAntiIdleEnabledChange,
  antiIdleSoundEnabled,
  onAntiIdleSoundEnabledChange,
  defaultGameTab,
  onDefaultGameTabChange,
  cameraEnabledByDefault,
  onCameraEnabledByDefaultChange,
  autoReconnect,
  onAutoReconnectChange,
  processInitialData,
  onProcessInitialDataChange,
  towerAutoPlay,
  onTowerAutoPlayChange,
  livepixSettings,
  livepixReloadNonce,
  onReloadLivePixWidget,
  onLivePixSettingsChange,
  onSaveAllSettings,
  onUpdateProfile,
  onDeleteAccount,
}: LiveConfigViewProps) {
  const [sectionFilter, setSectionFilter] = useState<ConfigSectionFilter>('all');
  const [savingAll, setSavingAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState(account.displayName);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // LivePix widget-link state
  const [widgetUrlDraft, setWidgetUrlDraft] = useState(() => livepixSettings.widgetUrl || '');
  const [showWidgetUrl, setShowWidgetUrl] = useState(true);
  const [widgetUrlError, setWidgetUrlError] = useState<string | null>(null);
  const [copiedWidgetUrl, setCopiedWidgetUrl] = useState(false);
  const [savingWidget, setSavingWidget] = useState(false);
  const [showWidgetPreview, setShowWidgetPreview] = useState(false);

  useEffect(() => {
    setWidgetUrlDraft(livepixSettings.widgetUrl || '');
  }, [livepixSettings.widgetUrl]);

  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);
  const availableSeconds = Math.max(0, account.timeWallet?.availableSeconds ?? 0);
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'reconnecting';

  const sanitizedInput = sanitizeUsername(usernameInput);
  const normalizedTyped = sanitizedInput.ok ? sanitizedInput.username.toLowerCase() : '';
  const isVerifiedForCurrentInput = Boolean(
    verifiedSync &&
      normalizedTyped &&
      verifiedSync.username.toLowerCase() === normalizedTyped &&
      verifiedSync.expiresAt > Date.now(),
  );
  const canStartLive =
    (isAdmin || (availableSeconds > 0 && isVerifiedForCurrentInput)) && browserOnline && !isBusy;

  const handleCopyWidgetUrl = async () => {
    const candidate = (widgetUrlDraft || effectiveLivePix.widgetUrl).trim();
    if (!candidate) {
      toast.info('Cole o link do seu widget LivePix antes de copiar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(candidate);
      setCopiedWidgetUrl(true);
      toast.success('O conteúdo foi copiado.');
      window.setTimeout(() => setCopiedWidgetUrl(false), 2200);
    } catch {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie o link.');
    }
  };

  const handleSaveWidgetConfig = async (overrideEnabled?: boolean): Promise<boolean> => {
    const checked = validateLivePixWidgetUrl(widgetUrlDraft);
    if (!checked.ok) {
      setWidgetUrlError(checked.error);
      toast.error(checked.error);
      return false;
    }
    setWidgetUrlError(null);
    setWidgetUrlDraft(checked.url);
    const nextEnabled =
      overrideEnabled !== undefined
        ? overrideEnabled
        : checked.url
          ? effectiveLivePix.enabled || !effectiveLivePix.widgetUrl
          : false;
    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      enabled: nextEnabled,
      widgetUrl: checked.url,
    };
    onLivePixSettingsChange(nextLivePix);
    setSavingWidget(true);
    try {
      const ok = await onSaveAllSettings({ livepix: nextLivePix });
      if (ok) {
        toast.success(
          checked.url ? 'Link do widget LivePix salvo!' : 'Link do widget LivePix removido.',
        );
      } else {
        toast.error('Não foi possível salvar o link agora. Tente novamente.');
      }
      return ok;
    } finally {
      setSavingWidget(false);
    }
  };

  const handleTestWidget = () => {
    const checked = validateLivePixWidgetUrl(widgetUrlDraft);
    if (!checked.ok) {
      setWidgetUrlError(checked.error);
      toast.error(checked.error);
      return;
    }
    if (!checked.url) {
      const msg = 'Cole o link do widget LivePix (https://widget.livepix.gg/embed/...) para testar.';
      setWidgetUrlError(msg);
      toast.info(msg);
      return;
    }
    setWidgetUrlError(null);
    setWidgetUrlDraft(checked.url);
    onLivePixSettingsChange({ widgetUrl: checked.url });
    setShowWidgetPreview(true);
    onReloadLivePixWidget();
  };

  const handleReloadWidget = () => {
    onReloadLivePixWidget();
    toast.info('Widget LivePix recarregado.');
  };

  const handleManualSaveAll = async () => {
    const checked = validateLivePixWidgetUrl(widgetUrlDraft);
    if (!checked.ok) {
      setWidgetUrlError(checked.error);
      toast.error(checked.error);
      return;
    }
    setWidgetUrlError(null);
    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      widgetUrl: checked.url,
    };
    onLivePixSettingsChange({ widgetUrl: checked.url });
    setSavingAll(true);
    setSavedNotice(null);
    const ok = await onSaveAllSettings({ livepix: nextLivePix });
    setSavingAll(false);
    if (ok) {
      setSavedNotice('Configurações da live salvas com sucesso.');
      toast.success('Configurações da live salvas!');
      window.setTimeout(() => setSavedNotice(null), 3500);
    } else {
      toast.error('Não foi possível salvar agora. Tente novamente.');
    }
  };

  const handleSaveProfileName = async () => {
    if (!onUpdateProfile) return;
    setProfileError(null);
    setSavingProfile(true);
    try {
      const res = await onUpdateProfile(profileNameDraft);
      if (!res.ok) {
        setProfileError(res.error || 'Não foi possível atualizar o nome do perfil.');
        return;
      }
      setEditingProfile(false);
      toast.success('Nome do perfil atualizado!');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteAccountConfirm = async () => {
    if (!onDeleteAccount) return;
    setDeletingAccount(true);
    try {
      const ok = await onDeleteAccount();
      if (!ok) {
        toast.error('Não foi possível excluir a conta agora.');
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const showTikTok = sectionFilter === 'all' || sectionFilter === 'tiktok';
  const showCamera = sectionFilter === 'all' || sectionFilter === 'camera';
  const showLivePix = sectionFilter === 'all' || sectionFilter === 'livepix';
  const showAppearance = sectionFilter === 'all' || sectionFilter === 'appearance';
  const showProfile = sectionFilter === 'all' || sectionFilter === 'profile';

  const effectiveLivePix = livepixSettings ?? createDefaultLivePixSettings();

  return (
    <div data-testid="live-config-view" className="relative space-y-6 w-full min-w-0">
      {/* Top Pre-Live Readiness Hero & Quick Actions */}
      <SpotlightCard
        as="section"
        aria-label="Resumo pré-live"
        className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95"
      >
        <SubtleTopBeam />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400">
              <Settings2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Central Pré-Live</span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-black tracking-tight text-white text-balance">
              Configuração da Live
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-2xl">
              Ajuste canal do TikTok, câmera dividida, alertas do LivePix, narração por voz e
              aparência antes de abrir sua transmissão.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleManualSaveAll()}
              disabled={savingAll}
              data-testid="live-config-save-btn"
              className="flex-1 sm:flex-initial"
            >
              {savingAll ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{savingAll ? 'Salvando...' : 'Salvar Tudo'}</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              onClick={() => onOpenGame(defaultGameTab)}
              data-testid="live-config-open-game-btn"
              className="flex-1 sm:flex-initial"
            >
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
              <span>
                Abrir {defaultGameTab === 'tower' ? 'Torre Espiral 3D' : 'Quiz Interativo'}
              </span>
            </Button>
          </div>
        </div>

        {savedNotice && (
          <div
            role="status"
            data-testid="live-config-saved-notice"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Pre-Live Checklist Summary Grid */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Canal TikTok
            </p>
            <p className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-white truncate">
              @{activeUsername}
            </p>
            <p
              className={`mt-0.5 text-[11px] font-semibold ${
                isConnected || isVerifiedForCurrentInput ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {isConnected
                ? 'Ao vivo agora'
                : isVerifiedForCurrentInput
                  ? 'Live sincronizada'
                  : 'Pendente sincronizar'}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Saldo de Horas
            </p>
            <p className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-emerald-300 tabular-nums">
              {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {isAdmin ? 'Acesso Administrador' : availableSeconds > 0 ? 'Pronto para iniciar' : 'Recarregue horas'}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Câmera</p>
            <p
              data-testid="checklist-camera-status"
              className={`mt-0.5 text-xs sm:text-sm font-bold ${
                camera.enabled ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {camera.enabled ? 'Ativada (Topo)' : 'Desativada'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {CAMERA_SPLIT_LABELS[camera.splitPreset]}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">LivePix</p>
            <p
              data-testid="checklist-livepix-status"
              className={`mt-0.5 text-xs sm:text-sm font-bold ${
                effectiveLivePix.enabled && sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                  ? 'text-emerald-300'
                  : 'text-slate-300'
              }`}
            >
              {effectiveLivePix.enabled && sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                ? 'Widget Ativo'
                : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                  ? 'Link Salvo'
                  : 'Desativado'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                ? `${effectiveLivePix.widgetWidthPx}×${effectiveLivePix.widgetHeightPx}px`
                : 'Cole o link do widget'}
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Voz & Palco
            </p>
            <p className="mt-0.5 text-xs sm:text-sm font-bold text-white">
              {voiceEnabled ? 'Voz Ativada' : 'Silenciado'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 capitalize truncate">
              Tema {broadcastTheme === 'chroma' ? 'Chroma Key' : broadcastTheme === 'light' ? 'Claro' : 'Escuro'}
            </p>
          </div>
        </div>

        {/* Category Filter Tabs (Mobile-friendly horizontal scroll) */}
        <div
          role="tablist"
          aria-label="Filtrar seções de configuração da live"
          className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {(
            [
              { id: 'all', label: 'Tudo' },
              { id: 'tiktok', label: 'TikTok & Live' },
              { id: 'camera', label: 'Câmera' },
              { id: 'livepix', label: 'LivePix' },
              { id: 'appearance', label: 'Aparência & Áudio' },
              { id: 'profile', label: 'Conta e Perfil' },
            ] as Array<{ id: ConfigSectionFilter; label: string }>
          ).map((tab) => {
            const active = sectionFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`live-config-filter-${tab.id}`}
                onClick={() => setSectionFilter(tab.id)}
                className={`min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                    : 'bg-[#070B14]/80 text-slate-300 border-white/10 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </SpotlightCard>

      {/* SECTION 1: CANAL TIKTOK & CONTROLE DA LIVE */}
      {showTikTok && (
        <SpotlightCard
          as="section"
          aria-label="Configurações do canal TikTok e transmissão"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Radio className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                <span>Canal TikTok & Conexão</span>
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
                Defina o perfil do TikTok, o jogo padrão e as preferências de estabilidade antes de
                iniciar.
              </p>
            </div>
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0 ${
                isConnected
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              {isConnected ? 'Conectado' : 'Pré-live'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label
                htmlFor="live-config-tiktok-username"
                className="block text-xs font-bold uppercase tracking-wider text-slate-300"
              >
                Perfil do TikTok (@usuario)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-slate-400"
                  >
                    @
                  </span>
                  <Input
                    id="live-config-tiktok-username"
                    data-testid="live-config-tiktok-input"
                    value={usernameInput.replace(/^@+/, '')}
                    onChange={(e) => onUsernameChange(e.target.value)}
                    placeholder="seu_perfil_tiktok"
                    className="pl-8 font-mono"
                    disabled={isConnected || isBusy}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onSyncTikTok}
                  disabled={checkingStatus || syncState === 'validating' || !browserOnline}
                  data-testid="live-config-sync-tiktok-btn"
                  className="shrink-0"
                >
                  {checkingStatus || syncState === 'validating' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Sincronizar TikTok</span>
                </Button>
              </div>
              {validationError && (
                <p role="alert" className="text-xs text-rose-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{validationError}</span>
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="live-config-broadcast-title"
                className="block text-xs font-bold uppercase tracking-wider text-slate-300"
              >
                Título exibido na Live
              </label>
              <Input
                id="live-config-broadcast-title"
                data-testid="live-config-title-input"
                value={broadcastTitle}
                onChange={(e) => onBroadcastTitleChange(e.target.value.slice(0, 40))}
                maxLength={40}
                placeholder="Quiz Heróis × Vilão"
              />
            </div>
          </div>

          {/* Default Game Selection */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Jogo principal da Live
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="live-config-game-ranking"
                onClick={() => onDefaultGameTabChange('ranking')}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer min-h-[56px] ${
                  defaultGameTab === 'ranking'
                    ? 'border-rose-500/60 bg-rose-950/30 text-white'
                    : 'border-white/10 bg-[#070B14]/75 text-slate-300 hover:bg-white/[0.04]'
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-rose-600/20 border border-rose-500/35 flex items-center justify-center text-rose-300 shrink-0">
                  <Trophy className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Quiz Interativo</p>
                  <p className="text-xs text-slate-400">Batalha Heróis × Vilão com presentes</p>
                </div>
              </button>

              <button
                type="button"
                data-testid="live-config-game-tower"
                onClick={() => onDefaultGameTabChange('tower')}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer min-h-[56px] ${
                  defaultGameTab === 'tower'
                    ? 'border-rose-500/60 bg-rose-950/30 text-white'
                    : 'border-white/10 bg-[#070B14]/75 text-slate-300 hover:bg-white/[0.04]'
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-cyan-600/20 border border-cyan-500/35 flex items-center justify-center text-cyan-300 shrink-0">
                  <Boxes className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Torre Espiral 3D</p>
                  <p className="text-xs text-slate-400">Escalada 3D controlada pela audiência</p>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleRow
              id="live-config-auto-reconnect"
              label="Reconexão automática inteligente"
              description="Recupera a transmissão automaticamente se a internet oscilar, pausando a cobrança de horas."
              checked={autoReconnect}
              onChange={onAutoReconnectChange}
              testId="live-config-auto-reconnect-toggle"
            />
            <ToggleRow
              id="live-config-process-initial"
              label="Carregar dados iniciais da sala"
              description="Sincroniza ranking e presentes recentes assim que a live conectar."
              checked={processInitialData}
              onChange={onProcessInitialDataChange}
              testId="live-config-initial-data-toggle"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isConnected || isBusy ? (
              <Button
                type="button"
                variant="destructive"
                onClick={onDisconnect}
                data-testid="live-config-disconnect-btn"
              >
                <Plug className="w-4 h-4" aria-hidden="true" />
                <span>Encerrar Live</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="emerald"
                onClick={onConnect}
                disabled={!canStartLive}
                data-testid="live-config-start-live-btn"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Iniciar Live</span>
              </Button>
            )}
            <p className="text-xs text-slate-400">
              {isConnected
                ? 'Transmissão em andamento com contagem de horas controlada no servidor.'
                : isAdmin
                  ? 'Modo Administrador: acesso ilimitado liberado para iniciar quando desejar.'
                  : isVerifiedForCurrentInput
                    ? 'Perfil verificado ao vivo! Você já pode iniciar a live.'
                    : 'Clique em Sincronizar TikTok enquanto estiver ao vivo para liberar o botão Iniciar Live.'}
            </p>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 2: CÂMERA AO VIVO & LAYOUT DIVIDIDO */}
      {showCamera && (
        <SpotlightCard
          as="section"
          aria-label="Configurações de câmera ao vivo"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Camera className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span>Câmera ao Vivo (Live em Cima + Jogo Embaixo)</span>
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
                Teste enquadramento, lente frontal/traseira, espelhamento e proporção da tela antes
                de entrar ao vivo.
              </p>
            </div>

            <Button
              type="button"
              variant={camera.enabled ? 'emerald' : 'secondary'}
              onClick={() => void camera.toggleCamera()}
              data-testid="live-config-camera-toggle-btn"
              className="shrink-0"
            >
              {camera.enabled ? (
                <CameraOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Camera className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{camera.enabled ? 'Desativar Câmera' : 'Ativar Câmera Agora'}</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Camera Live Preview */}
            <div className="lg:col-span-5 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Pré-visualização da Câmera
              </p>
              <div
                data-testid="live-config-camera-preview-box"
                className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/15 bg-[#060912]"
              >
                {camera.enabled ? (
                  <LiveCameraStage
                    camera={camera}
                    username={activeUsername}
                    liveStatus={status}
                    compact
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-5 text-center">
                    <span className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400">
                      <Camera className="w-6 h-6" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-bold text-slate-200">Câmera desativada</p>
                    <p className="text-xs text-slate-400 max-w-[260px]">
                      Ative a câmera para aparecer na parte superior da transmissão com o jogo na
                      parte inferior.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Camera Options */}
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Proporção da Câmera no Topo (Split-Screen)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['compact', 'standard', 'balanced'] as CameraSplitPreset[]).map((preset) => {
                    const active = camera.splitPreset === preset;
                    const labels: Record<CameraSplitPreset, { title: string; ratio: string }> = {
                      compact: { title: 'Jogo +', ratio: '32% / 68%' },
                      standard: { title: 'Padrão', ratio: '38% / 62%' },
                      balanced: { title: '50 / 50', ratio: '48% / 52%' },
                    };
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`live-config-camera-preset-${preset}`}
                        aria-pressed={active}
                        onClick={() => camera.setSplitPreset(preset)}
                        className={`min-h-[54px] rounded-xl border px-3 py-2 text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-600/20 border-rose-500 text-white'
                            : 'bg-[#070B14]/80 border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="block text-xs sm:text-sm font-bold">
                          {labels[preset].title}
                        </span>
                        <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                          {labels[preset].ratio}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void camera.switchCamera()}
                  data-testid="live-config-camera-switch-btn"
                  className="flex-1 sm:flex-initial"
                >
                  <SwitchCamera className="w-4 h-4" aria-hidden="true" />
                  <span>
                    Lente: {camera.facingMode === 'user' ? 'Frontal (Selfie)' : 'Traseira'}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant={camera.mirrored ? 'secondary' : 'outline'}
                  onClick={camera.toggleMirror}
                  data-testid="live-config-camera-mirror-btn"
                  className="flex-1 sm:flex-initial"
                >
                  <FlipHorizontal2 className="w-4 h-4" aria-hidden="true" />
                  <span>Espelhar: {camera.mirrored ? 'Ligado' : 'Desligado'}</span>
                </Button>
              </div>

              <ToggleRow
                id="live-config-camera-default"
                label="Preferir transmissão com câmera ativada"
                description="Salva sua preferência de layout dividido para suas próximas lives."
                checked={cameraEnabledByDefault}
                onChange={onCameraEnabledByDefaultChange}
                testId="live-config-camera-default-toggle"
              />
            </div>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 3: LIVEPIX POR LINK (INCORPORAR WIDGET) */}
      {showLivePix && (
        <SpotlightCard
          as="section"
          aria-label="LivePix via link do widget"
          data-testid="live-config-livepix-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                  <Zap className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>LivePix via Link do Widget</span>
                </h2>
                <span
                  data-testid="livepix-connection-badge"
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                    effectiveLivePix.enabled && sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                        ? 'bg-sky-500/15 border-sky-500/35 text-sky-200'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  }`}
                >
                  {effectiveLivePix.enabled && sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                    ? 'Widget Ativo nos Jogos'
                    : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)
                      ? 'Link Salvo (Desativado)'
                      : 'Cole o Link do Widget'}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Conecte seu LivePix sem credenciais de API: basta copiar o{' '}
                <strong className="text-slate-200">Link do widget</strong> no painel do LivePix e
                colar abaixo para exibir os alertas direto nos jogos.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://dashboard.livepix.gg/widgets"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl border border-white/15 bg-[#070B14]/80 text-xs font-semibold text-slate-300 hover:text-white hover:border-white/25"
              >
                <span>Abrir LivePix Widgets</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <ToggleRow
            id="live-config-livepix-enabled"
            label="Ativar LivePix na Live"
            description="Exibe o widget LivePix incorporado em transparência durante as partidas do Quiz Interativo e da Torre Espiral 3D."
            checked={effectiveLivePix.enabled}
            onChange={(checked) => onLivePixSettingsChange({ enabled: checked })}
            testId="live-config-livepix-toggle"
          />

          {/* Incorporar widget card matching dashboard.livepix.gg/widgets */}
          <div className="rounded-2xl border border-white/12 bg-[#0B1120] p-4 sm:p-5 space-y-4 shadow-inner">
            <div>
              <h3 className="font-display text-base sm:text-lg font-extrabold text-white">
                Incorporar widget
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Adicione uma fonte de navegador no OBS ou cole diretamente o link do seu widget
                LivePix abaixo para incorporá-lo aos jogos da live.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="livepix-widget-url-input"
                className="block text-xs font-bold text-slate-300"
              >
                Link do widget
              </label>
              <div className="relative flex items-center rounded-xl border border-white/15 bg-[#070B14]/90 focus-within:border-emerald-400/70 focus-within:ring-2 focus-within:ring-emerald-500/30 transition-colors">
                <input
                  id="livepix-widget-url-input"
                  data-testid="livepix-widget-url-input"
                  type={showWidgetUrl || !widgetUrlDraft ? 'text' : 'password'}
                  value={widgetUrlDraft}
                  onChange={(e) => {
                    setWidgetUrlDraft(e.target.value);
                    if (widgetUrlError) setWidgetUrlError(null);
                  }}
                  placeholder={LIVEPIX_WIDGET_PLACEHOLDER}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[46px] bg-transparent pl-3.5 pr-24 py-2.5 font-mono text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <div className="absolute right-1.5 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyWidgetUrl()}
                    aria-label="Copiar link do widget"
                    data-testid="livepix-copy-link-btn"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {copiedWidgetUrl ? (
                      <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWidgetUrl((prev) => !prev)}
                    aria-label={showWidgetUrl ? 'Ocultar link do widget' : 'Mostrar link do widget'}
                    data-testid="livepix-toggle-visibility-btn"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {showWidgetUrl ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {widgetUrlError && (
                <div
                  role="alert"
                  data-testid="livepix-url-error"
                  className="mt-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{widgetUrlError}</span>
                </div>
              )}
            </div>

            {/* Tamanho recomendado (800px x 600px) + Posição na tela */}
            <div className="rounded-xl border border-white/10 bg-[#070B14]/85 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Tamanho recomendado</span>
                </p>
                <span className="text-[11px] font-mono text-slate-400">
                  Padrão OBS: {LIVEPIX_DEFAULT_WIDGET_WIDTH}px × {LIVEPIX_DEFAULT_WIDGET_HEIGHT}px
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="livepix-width-px"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Largura em pixels
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="livepix-width-px"
                      data-testid="livepix-width-input"
                      type="number"
                      min={320}
                      max={1920}
                      value={effectiveLivePix.widgetWidthPx}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          onLivePixSettingsChange({ widgetWidthPx: val });
                        }
                      }}
                      className="font-mono font-bold"
                    />
                    <span className="text-xs font-mono text-slate-400 shrink-0">px</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="livepix-height-px"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Altura em pixels
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="livepix-height-px"
                      data-testid="livepix-height-input"
                      type="number"
                      min={240}
                      max={1080}
                      value={effectiveLivePix.widgetHeightPx}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          onLivePixSettingsChange({ widgetHeightPx: val });
                        }
                      }}
                      className="font-mono font-bold"
                    />
                    <span className="text-xs font-mono text-slate-400 shrink-0">px</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="livepix-position"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Posição na tela
                  </label>
                  <Select
                    id="livepix-position"
                    data-testid="livepix-position-select"
                    value={effectiveLivePix.alertPosition}
                    onChange={(e) =>
                      onLivePixSettingsChange({
                        alertPosition: e.target.value as LivePixAlertPosition,
                      })
                    }
                  >
                    <option value="top">Topo do jogo</option>
                    <option value="center">Centro do jogo</option>
                    <option value="bottom">Rodapé do jogo</option>
                  </Select>
                </div>
              </div>
            </div>

            {/* Action bar matching Testar / Recarregar / Salvar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleTestWidget}
                  data-testid="livepix-test-widget-btn"
                  className="text-sky-300 hover:text-sky-200 hover:bg-sky-500/10"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Testar</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleReloadWidget}
                  data-testid="livepix-reload-widget-btn"
                  className="text-sky-300 hover:text-sky-200 hover:bg-sky-500/10"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Recarregar</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {showWidgetPreview && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowWidgetPreview(false)}
                    data-testid="livepix-close-preview-btn"
                  >
                    Fechar prévia
                  </Button>
                )}
                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  disabled={savingWidget}
                  onClick={() => void handleSaveWidgetConfig()}
                  data-testid="livepix-save-link-btn"
                >
                  {savingWidget ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{savingWidget ? 'Salvando...' : 'Salvar Link'}</span>
                </Button>
              </div>
            </div>

            {/* Optional inline widget iframe preview triggered by Testar */}
            {showWidgetPreview && sanitizeLivePixWidgetUrl(widgetUrlDraft || effectiveLivePix.widgetUrl) && (
              <div
                data-testid="livepix-widget-preview-box"
                className="rounded-xl border border-emerald-500/35 bg-[#050811] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Prévia ao vivo do widget incorporado ({effectiveLivePix.widgetWidthPx}×
                    {effectiveLivePix.widgetHeightPx}px)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Os alertas disparados no LivePix aparecerão aqui
                  </span>
                </div>
                <div
                  className="w-full max-w-[540px] mx-auto rounded-lg border border-white/10 bg-black/40 overflow-hidden"
                  style={{
                    aspectRatio: `${effectiveLivePix.widgetWidthPx} / ${effectiveLivePix.widgetHeightPx}`,
                  }}
                >
                  <iframe
                    key={`${sanitizeLivePixWidgetUrl(widgetUrlDraft || effectiveLivePix.widgetUrl)}:${livepixReloadNonce}`}
                    src={sanitizeLivePixWidgetUrl(widgetUrlDraft || effectiveLivePix.widgetUrl) ?? ''}
                    title="Prévia do Widget LivePix"
                    allow="autoplay"
                    referrerPolicy="no-referrer"
                    sandbox="allow-scripts allow-same-origin"
                    className="w-full h-full border-0 bg-transparent"
                  />
                </div>
              </div>
            )}
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 4: APARÊNCIA, ÁUDIO & JOGOS */}
      {showAppearance && (
        <SpotlightCard
          as="section"
          aria-label="Aparência, narração por voz e automação dos jogos"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div>
            <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <Palette className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Aparência, Áudio & Automação</span>
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
              Personalize o visual do palco, a voz do narrador e o comportamento automático do Quiz
              e da Torre Espiral 3D.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="live-config-theme"
                className="block text-xs font-bold uppercase tracking-wider text-slate-300"
              >
                Tema do Palco
              </label>
              <Select
                id="live-config-theme"
                data-testid="live-config-theme-select"
                value={broadcastTheme}
                onChange={(e) => onBroadcastThemeChange(e.target.value as AccountBroadcastTheme)}
              >
                <option value="dark">Escuro (Padrão Level Up)</option>
                <option value="light">Claro</option>
                <option value="chroma">Chroma Key Verde (OBS)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="live-config-position"
                className="block text-xs font-bold uppercase tracking-wider text-slate-300"
              >
                Posição do Overlay (Quiz)
              </label>
              <Select
                id="live-config-position"
                data-testid="live-config-position-select"
                value={broadcastPosition}
                onChange={(e) =>
                  onBroadcastPositionChange(e.target.value as AccountBroadcastPosition)
                }
              >
                <option value="top">Topo</option>
                <option value="center">Centro</option>
                <option value="bottom">Rodapé</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="live-config-voice-name"
                className="block text-xs font-bold uppercase tracking-wider text-slate-300"
              >
                Voz do Narrador (TTS)
              </label>
              <Select
                id="live-config-voice-name"
                data-testid="live-config-voice-select"
                value={voiceName}
                onChange={(e) => onVoiceNameChange(e.target.value as QuizTtsVoiceName)}
                disabled={!voiceEnabled}
              >
                <option value="antonio_normal">Antônio — Normal</option>
                <option value="antonio_grave">Antônio — Grave</option>
                <option value="antonio_animado">Antônio — Animado</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleRow
              id="live-config-voice-enabled"
              label="Narração por voz ativada"
              description="Lê perguntas, reações e alertas de áudio durante a transmissão."
              checked={voiceEnabled}
              onChange={onVoiceEnabledChange}
              testId="live-config-voice-toggle"
            />
            <ToggleRow
              id="live-config-anti-idle"
              label="Modo Anti-Ociosidade (Quiz)"
              description="Mantém a live dinâmica com avisos automáticos quando o chat esfriar."
              checked={antiIdleEnabled}
              onChange={onAntiIdleEnabledChange}
              testId="live-config-anti-idle-toggle"
            />
            <ToggleRow
              id="live-config-anti-idle-sound"
              label="Som de aviso anti-ociosidade"
              description="Reproduz áudio suave ao acionar chamadas anti-ociosidade."
              checked={antiIdleSoundEnabled}
              onChange={onAntiIdleSoundEnabledChange}
              testId="live-config-anti-idle-sound-toggle"
            />
            <ToggleRow
              id="live-config-tower-autoplay"
              label="Torre Espiral 3D — Modo Automático"
              description="Move o personagem automaticamente pela torre entre os presentes recebidos."
              checked={towerAutoPlay}
              onChange={onTowerAutoPlayChange}
              testId="live-config-tower-autoplay-toggle"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              {voiceEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              )}
              <span>
                Todas as alterações são sincronizadas automaticamente com sua conta na nuvem.
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleManualSaveAll()}
                disabled={savingAll}
              >
                {savingAll ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Salvar Configurações</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => onOpenGame(defaultGameTab)}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>Ir para o Estúdio da Live</span>
              </Button>
            </div>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 5: CONTA E PERFIL */}
      {showProfile && (
        <SpotlightCard
          as="section"
          aria-label="Conta e Perfil do Usuário"
          data-testid="live-config-profile-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-black text-white">
                Conta e Perfil
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 truncate">
                {account.email.endsWith('@oauth.tiktok.local')
                  ? 'Conta conectada via TikTok'
                  : account.email}{' '}
                · Perfil: <strong className="text-white">{account.displayName}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onUpdateProfile && !editingProfile && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="live-config-edit-profile-btn"
                  onClick={() => {
                    setProfileNameDraft(account.displayName);
                    setProfileError(null);
                    setEditingProfile(true);
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  Editar perfil
                </Button>
              )}

              {onDeleteAccount && !confirmDeleteAccount && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="live-config-delete-account-btn"
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="text-rose-300 border-rose-500/35 hover:bg-rose-500/15"
                >
                  <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                  Excluir conta
                </Button>
              )}

              {onDeleteAccount && confirmDeleteAccount && (
                <div className="inline-flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={deletingAccount}
                    data-testid="live-config-confirm-delete-account-btn"
                    onClick={() => void handleDeleteAccountConfirm()}
                  >
                    {deletingAccount ? 'Excluindo...' : 'Excluir minha conta permanentemente'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmDeleteAccount(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          </div>

          {editingProfile && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
              <Input
                type="text"
                aria-label="Novo nome do perfil"
                data-testid="live-config-profile-name-input"
                maxLength={60}
                value={profileNameDraft}
                onChange={(e) => setProfileNameDraft(e.target.value)}
                className="h-11 sm:h-9 w-full sm:w-64 text-base sm:text-sm"
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={savingProfile}
                data-testid="live-config-save-profile-btn"
                onClick={() => void handleSaveProfileName()}
              >
                {savingProfile ? 'Salvando...' : 'Salvar nome'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingProfile(false);
                  setProfileError(null);
                }}
              >
                Cancelar
              </Button>
              {profileError && (
                <span className="text-xs font-medium text-rose-400">{profileError}</span>
              )}
            </div>
          )}
        </SpotlightCard>
      )}

    </div>
  );
}
