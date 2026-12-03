import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellOff,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Gamepad2,
  Globe,
  Loader2,
  Monitor,
  Pause,
  Pencil,
  RefreshCw,
  Save,
  Settings2,
  SlidersHorizontal,
  SwitchCamera,
  UserX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type {
  LiveControlButtonsSettings,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import type {
  LivePixAlertPosition,
  LivePixUserSettings,
} from '../types/livepix';
import type { LiveConnectionStatus } from '../types/tiktok';
import { CAMERA_SPLIT_LABELS, type CameraSplitPreset } from '../utils/cameraHelpers';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import {
  LIVEPIX_BUTTON_URL_PLACEHOLDER,
  LIVEPIX_PUBLIC_URL_PLACEHOLDER,
  LIVEPIX_WIDGET_PLACEHOLDER,
  createDefaultLivePixSettings,
  formatLivePixDisplayAddress,
  sanitizeLivePixButtonUrl,
  sanitizeLivePixWidgetUrl,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from '../utils/livepixHelpers';
import { LiveCameraStage } from './LiveCameraStage';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';
import { Button, Input, Select } from './ui/primitives';

type ConfigSectionFilter = 'all' | 'camera' | 'livepix' | 'controls' | 'profile';

interface LiveConfigViewProps {
  account: UserAccountPublic;
  status: LiveConnectionStatus;
  activeUsername: string;
  onOpenGamesHub: () => void;
  camera: LiveCameraController;
  cameraEnabledByDefault: boolean;
  onCameraEnabledByDefaultChange: (enabled: boolean) => void;
  autoReconnect: boolean;
  onAutoReconnectChange: (enabled: boolean) => void;
  processInitialData: boolean;
  onProcessInitialDataChange: (enabled: boolean) => void;
  livepixSettings: LivePixUserSettings;
  onReloadLivePixWidget: () => void;
  onLivePixSettingsChange: (patch: Partial<LivePixUserSettings>) => void;
  liveControlButtons: LiveControlButtonsSettings;
  onLiveControlButtonsChange: (next: LiveControlButtonsSettings) => void;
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
  account,
  status,
  activeUsername,
  onOpenGamesHub,
  camera,
  cameraEnabledByDefault,
  onCameraEnabledByDefaultChange,
  autoReconnect,
  onAutoReconnectChange,
  processInitialData,
  onProcessInitialDataChange,
  livepixSettings,
  onReloadLivePixWidget,
  onLivePixSettingsChange,
  liveControlButtons,
  onLiveControlButtonsChange,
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

  const effectiveLivePix = livepixSettings ?? createDefaultLivePixSettings();

  // LivePix widget-link + public display address + button link state
  const [widgetUrlDraft, setWidgetUrlDraft] = useState(() => effectiveLivePix.widgetUrl || '');
  const [publicUrlDraft, setPublicUrlDraft] = useState(() => effectiveLivePix.publicUrl || '');
  const [buttonUrlDraft, setButtonUrlDraft] = useState(() => effectiveLivePix.buttonUrl || '');
  const [showWidgetUrl, setShowWidgetUrl] = useState(true);
  const [widgetUrlError, setWidgetUrlError] = useState<string | null>(null);
  const [publicUrlError, setPublicUrlError] = useState<string | null>(null);
  const [buttonUrlError, setButtonUrlError] = useState<string | null>(null);
  const [copiedWidgetUrl, setCopiedWidgetUrl] = useState(false);
  const [savingWidget, setSavingWidget] = useState(false);
  const [livePixSavedConfirmation, setLivePixSavedConfirmation] = useState<string | null>(null);
  const [showLivePixLinkPreview, setShowLivePixLinkPreview] = useState(false);

  useEffect(() => {
    setWidgetUrlDraft(effectiveLivePix.widgetUrl || '');
  }, [effectiveLivePix.widgetUrl]);

  useEffect(() => {
    setPublicUrlDraft(effectiveLivePix.publicUrl || '');
  }, [effectiveLivePix.publicUrl]);

  useEffect(() => {
    setButtonUrlDraft(effectiveLivePix.buttonUrl || '');
  }, [effectiveLivePix.buttonUrl]);

  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);
  const availableSeconds = Math.max(0, account.timeWallet?.availableSeconds ?? 0);

  const enabledButtonsCount = [
    liveControlButtons.pauseResume.enabled,
    liveControlButtons.skipAlert.enabled,
  ].filter(Boolean).length;

  const formattedPublicAddress = formatLivePixDisplayAddress(effectiveLivePix.publicUrl);
  const configuredButtonUrl =
    sanitizeLivePixButtonUrl(effectiveLivePix.buttonUrl) ||
    (formattedPublicAddress ? `https://${formattedPublicAddress}` : '');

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

  const validateLivePixDrafts = ():
    | { ok: true; widgetUrl: string; publicUrl: string; buttonUrl: string }
    | { ok: false } => {
    const checkedButton = validateLivePixButtonUrl(buttonUrlDraft);
    if (!checkedButton.ok) {
      setButtonUrlError(checkedButton.error);
      toast.error(checkedButton.error);
      return { ok: false };
    }
    const checkedWidget = validateLivePixWidgetUrl(widgetUrlDraft);
    if (!checkedWidget.ok) {
      setWidgetUrlError(checkedWidget.error);
      toast.error(checkedWidget.error);
      return { ok: false };
    }
    const checkedPublic = validateLivePixPublicUrl(publicUrlDraft);
    if (!checkedPublic.ok) {
      setPublicUrlError(checkedPublic.error);
      toast.error(checkedPublic.error);
      return { ok: false };
    }
    setButtonUrlError(null);
    setWidgetUrlError(null);
    setPublicUrlError(null);

    let resolvedPublicUrl = checkedPublic.url;
    if (!resolvedPublicUrl && checkedButton.url) {
      const derivedPublic = validateLivePixPublicUrl(checkedButton.url);
      if (derivedPublic.ok) {
        resolvedPublicUrl = derivedPublic.url;
      }
    }
    const resolvedButtonUrl =
      checkedButton.url || (resolvedPublicUrl ? `https://${resolvedPublicUrl}` : '');

    return {
      ok: true,
      widgetUrl: checkedWidget.url,
      publicUrl: resolvedPublicUrl,
      buttonUrl: resolvedButtonUrl,
    };
  };

  const handleSaveLivePixConfig = async (overrideEnabled?: boolean): Promise<boolean> => {
    const validated = validateLivePixDrafts();
    if (!validated.ok) return false;

    setWidgetUrlDraft(validated.widgetUrl);
    setPublicUrlDraft(validated.publicUrl);
    setButtonUrlDraft(validated.buttonUrl);

    const hasAnyConfig = Boolean(validated.widgetUrl || validated.publicUrl || validated.buttonUrl);
    const nextEnabled =
      overrideEnabled !== undefined
        ? overrideEnabled
        : hasAnyConfig
          ? effectiveLivePix.enabled ||
            (!effectiveLivePix.widgetUrl &&
              !effectiveLivePix.publicUrl &&
              !effectiveLivePix.buttonUrl)
          : false;

    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      enabled: nextEnabled,
      widgetUrl: validated.widgetUrl,
      publicUrl: validated.publicUrl,
      buttonUrl: validated.buttonUrl,
    };

    onLivePixSettingsChange(nextLivePix);
    setSavingWidget(true);
    setLivePixSavedConfirmation(null);
    try {
      const ok = await onSaveAllSettings({ livepix: nextLivePix });
      if (ok) {
        setLivePixSavedConfirmation(
          validated.buttonUrl
            ? `Link do botão LivePix (${validated.buttonUrl}) e configurações salvos com sucesso.`
            : 'Configurações do LivePix salvas com sucesso.',
        );
        toast.success('Configurações do LivePix salvas!');
      } else {
        toast.error('Não foi possível salvar agora. Tente novamente.');
      }
      return ok;
    } finally {
      setSavingWidget(false);
    }
  };

  const handleTestLivePixButtonUrl = () => {
    const candidate = buttonUrlDraft.trim() || configuredButtonUrl;
    if (!candidate) {
      setButtonUrlError('Informe o link do seu LivePix antes de testar (ex.: https://livepix.gg/seunome).');
      toast.error('Informe o link do seu LivePix antes de testar.');
      return;
    }
    const checked = validateLivePixButtonUrl(candidate);
    if (!checked.ok) {
      setButtonUrlError(checked.error);
      toast.error(checked.error);
      return;
    }
    setButtonUrlError(null);
    setButtonUrlDraft(checked.url);
    setShowLivePixLinkPreview(true);
    toast.success(`Link validado: ${checked.url}`);
  };

  const handleReloadWidget = () => {
    onReloadLivePixWidget();
    toast.info('Widget LivePix recarregado.');
  };

  const handleManualSaveAll = async () => {
    const validated = validateLivePixDrafts();
    if (!validated.ok) return;

    setWidgetUrlDraft(validated.widgetUrl);
    setPublicUrlDraft(validated.publicUrl);
    setButtonUrlDraft(validated.buttonUrl);

    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      widgetUrl: validated.widgetUrl,
      publicUrl: validated.publicUrl,
      buttonUrl: validated.buttonUrl,
    };
    onLivePixSettingsChange(nextLivePix);

    setSavingAll(true);
    setSavedNotice(null);
    const ok = await onSaveAllSettings({
      livepix: nextLivePix,
      liveControlButtons,
    });
    setSavingAll(false);
    if (ok) {
      setSavedNotice('Configurações gerais salvas com sucesso.');
      toast.success('Configurações gerais salvas!');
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

  const showCamera = sectionFilter === 'all' || sectionFilter === 'camera';
  const showLivePix = sectionFilter === 'all' || sectionFilter === 'livepix';
  const showControls = sectionFilter === 'all' || sectionFilter === 'controls';
  const showProfile = sectionFilter === 'all' || sectionFilter === 'profile';

  return (
    <div data-testid="live-config-view" className="relative space-y-6 w-full min-w-0">
      {/* Top General Settings Hero & Quick Actions */}
      <SpotlightCard
        as="section"
        aria-label="Configurações gerais da transmissão"
        className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95"
      >
        <SubtleTopBeam />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400">
              <Settings2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Configurações Gerais</span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-black tracking-tight text-white text-balance">
              Configuração da Live
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-2xl">
              Ajuste opções globais da transmissão: câmera dividida, LivePix, botões de controle
              no cabeçalho do jogo e dados da conta. Configurações específicas de cada jogo ficam
              exclusivamente na aba do respectivo jogo.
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
              onClick={onOpenGamesHub}
              data-testid="live-config-open-game-btn"
              className="flex-1 sm:flex-initial"
            >
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
              <span>Escolher Jogo</span>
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

        {/* Global Readiness Checklist Grid */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Saldo de Horas
            </p>
            <p className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-emerald-300 tabular-nums">
              {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {isAdmin
                ? 'Acesso Administrador'
                : availableSeconds > 0
                  ? 'Plano ativo para transmitir'
                  : 'Contrate um plano pago'}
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
                effectiveLivePix.enabled &&
                (sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress)
                  ? 'text-emerald-300'
                  : 'text-slate-300'
              }`}
            >
              {effectiveLivePix.enabled &&
              (sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress)
                ? 'Ativo na Live'
                : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress
                  ? 'Configurado (Inativo)'
                  : 'Desativado'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {formattedPublicAddress || 'Configure o endereço'}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Botões da Live
            </p>
            <p
              data-testid="checklist-controls-status"
              className={`mt-0.5 text-xs sm:text-sm font-bold ${
                enabledButtonsCount > 0 ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {enabledButtonsCount === 0
                ? 'Nenhum ativo'
                : enabledButtonsCount === 1
                  ? '1 botão ativo'
                  : `${enabledButtonsCount} botões ativos`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              Cabeçalho ao lado de Voltar
            </p>
          </div>
        </div>

        {/* Category Filter Tabs (Strictly Global Options — No TikTok Tab, No Game-Specific Tab) */}
        <div
          role="tablist"
          aria-label="Filtrar seções de configuração da live"
          className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {(
            [
              { id: 'all', label: 'Tudo' },
              { id: 'camera', label: 'Câmera' },
              { id: 'livepix', label: 'LivePix' },
              { id: 'controls', label: 'Botões da Live' },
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

      {/* SECTION 1: CÂMERA AO VIVO & LAYOUT DIVIDIDO */}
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
                Ajuste enquadramento, lente frontal/traseira, espelhamento e proporção da tela
                dividida para suas transmissões.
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <ToggleRow
                  id="live-config-auto-reconnect"
                  label="Reconexão automática"
                  description="Recupera a transmissão se a internet oscilar, pausando o consumo de horas."
                  checked={autoReconnect}
                  onChange={onAutoReconnectChange}
                  testId="live-config-auto-reconnect-toggle"
                />
                <ToggleRow
                  id="live-config-process-initial"
                  label="Sincronizar dados iniciais"
                  description="Carrega dados recentes da sala ao conectar a transmissão."
                  checked={processInitialData}
                  onChange={onProcessInitialDataChange}
                  testId="live-config-initial-data-toggle"
                />
              </div>
            </div>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 2: LIVEPIX (SEM BOTÃO DE PRÉVIA + ENDEREÇO PÚBLICO PARA EXIBIÇÃO NO JOGO) */}
      {showLivePix && (
        <SpotlightCard
          as="section"
          aria-label="LivePix na transmissão"
          data-testid="live-config-livepix-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                  <Zap className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>LivePix</span>
                </h2>
                <span
                  data-testid="livepix-connection-badge"
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                    effectiveLivePix.enabled &&
                    (sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress)
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) ||
                          formattedPublicAddress
                        ? 'bg-sky-500/15 border-sky-500/35 text-sky-200'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  }`}
                >
                  {effectiveLivePix.enabled &&
                  (sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress)
                    ? 'Ativo nos Jogos'
                    : sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) || formattedPublicAddress
                      ? 'Configurado (Desativado)'
                      : 'Não configurado'}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Configure seu endereço público do LivePix (exibido na tela do jogo ao lado do site)
                e o link do widget para receber alertas durante a live.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {configuredButtonUrl && (
                <a
                  href={configuredButtonUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="livepix-open-configured-btn"
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 hover:text-white transition-colors"
                >
                  <Zap className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Abrir Meu LivePix</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
              <a
                href="https://dashboard.livepix.gg/widgets"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="livepix-open-dashboard-btn"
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
            description="Exibe seu endereço público do LivePix dentro da tela do jogo e ativa o widget de alertas durante a transmissão."
            checked={effectiveLivePix.enabled}
            onChange={(checked) => onLivePixSettingsChange({ enabled: checked })}
            testId="live-config-livepix-toggle"
          />

          {livePixSavedConfirmation && (
            <div
              role="status"
              data-testid="livepix-saved-confirmation"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{livePixSavedConfirmation}</span>
            </div>
          )}

          <div className="rounded-2xl border border-white/12 bg-[#0B1120] p-4 sm:p-5 space-y-4 shadow-inner">
            {/* Link do botão LivePix (exclusivo da aba LivePix) */}
            <div className="space-y-2">
              <label
                htmlFor="livepix-button-url-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-200"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Link do botão LivePix (seu link personalizado do LivePix)</span>
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Input
                  id="livepix-button-url-input"
                  data-testid="livepix-button-url-input"
                  type="url"
                  value={buttonUrlDraft}
                  onChange={(e) => {
                    setButtonUrlDraft(e.target.value);
                    if (buttonUrlError) setButtonUrlError(null);
                  }}
                  placeholder={LIVEPIX_BUTTON_URL_PLACEHOLDER}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono flex-1"
                />
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestLivePixButtonUrl}
                    data-testid="livepix-test-link-btn"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Testar / Visualizar Link</span>
                  </Button>
                  {configuredButtonUrl && (
                    <a
                      href={configuredButtonUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="livepix-direct-action-btn"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-sm transition-colors"
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Botão LivePix</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Insira aqui o link oficial do seu LivePix (ex.:{' '}
                <strong className="text-slate-200">https://livepix.gg/seunome</strong>). O botão
                LivePix fica centralizado exclusivamente nesta aba e direciona diretamente para o
                endereço configurado.
              </p>

              {buttonUrlError && (
                <div
                  role="alert"
                  data-testid="livepix-button-url-error"
                  className="mt-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{buttonUrlError}</span>
                </div>
              )}

              {(showLivePixLinkPreview || configuredButtonUrl) && (
                <div
                  data-testid="livepix-link-preview-card"
                  className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Destino configurado do botão LivePix
                    </p>
                    <p
                      data-testid="livepix-link-preview-url"
                      className="mt-0.5 font-mono text-xs text-slate-200 truncate"
                    >
                      {sanitizeLivePixButtonUrl(buttonUrlDraft) || configuredButtonUrl}
                    </p>
                  </div>
                  <a
                    href={sanitizeLivePixButtonUrl(buttonUrlDraft) || configuredButtonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="livepix-preview-open-link"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 hover:text-emerald-200 shrink-0"
                  >
                    <span>Acessar link agora</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>

            {/* Public LivePix Address displayed inside the live game */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <label
                htmlFor="livepix-public-url-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-200"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Endereço público do LivePix (exibido na tela do jogo)</span>
              </label>
              <Input
                id="livepix-public-url-input"
                data-testid="livepix-public-url-input"
                type="text"
                value={publicUrlDraft}
                onChange={(e) => {
                  setPublicUrlDraft(e.target.value);
                  if (publicUrlError) setPublicUrlError(null);
                }}
                placeholder={LIVEPIX_PUBLIC_URL_PLACEHOLDER}
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Quando o LivePix estiver ativo, este endereço aparecerá como texto simples ao lado
                direito de <strong className="text-slate-200">leveluplive.com.br</strong> dentro da
                tela do jogo para que seus espectadores possam digitar ou copiar.
              </p>
              {publicUrlError && (
                <div
                  role="alert"
                  data-testid="livepix-public-url-error"
                  className="mt-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{publicUrlError}</span>
                </div>
              )}
            </div>

            {/* Widget embed link */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <label
                htmlFor="livepix-widget-url-input"
                className="block text-xs font-bold text-slate-300"
              >
                Link do widget de alertas (incorporar no jogo)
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

            {/* Dimensão automática + Posição */}
            <div className="rounded-xl border border-white/10 bg-[#070B14]/85 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Dimensão do widget</span>
                </p>
                <span
                  data-testid="livepix-auto-size-badge"
                  className="text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 rounded-lg px-2 py-0.5"
                >
                  Automática por tela
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="rounded-xl border border-white/10 bg-[#0B1120]/90 px-3.5 py-2.5 space-y-1">
                  <p className="text-xs font-bold text-slate-100">
                    Ajuste automático ao formato do jogo
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    A largura e a altura se adaptam automaticamente conforme o modo escolhido
                    (Horizontal 16:9, Vertical 9:16, Tela Cheia ou Câmera Dividida).
                  </p>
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

            {/* Action bar: Recarregar / Salvar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReloadWidget}
                data-testid="livepix-reload-widget-btn"
                className="text-sky-300 hover:text-sky-200 hover:bg-sky-500/10"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Recarregar Widget</span>
              </Button>

              <Button
                type="button"
                variant="emerald"
                size="sm"
                disabled={savingWidget}
                onClick={() => void handleSaveLivePixConfig()}
                data-testid="livepix-save-link-btn"
              >
                {savingWidget ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{savingWidget ? 'Salvando...' : 'Salvar LivePix'}</span>
              </Button>
            </div>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 3: BOTÕES DE CONTROLE DURANTE A LIVE (SOMENTE CONTROLES DO JOGO — SEM LIVEPIX) */}
      {showControls && (
        <SpotlightCard
          as="section"
          aria-label="Botões de controle durante a live"
          data-testid="live-config-controls-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div>
            <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
              <span>Botões de Controle durante a Live</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              Escolha quais botões de controle aparecerão no cabeçalho do jogo durante a
              transmissão, ao lado do botão <strong className="text-slate-200">Voltar</strong> e
              seguindo o mesmo padrão visual. Apenas os botões ativados serão exibidos.
            </p>
          </div>

          <div className="space-y-4">
            {/* A) Pausar / Retomar */}
            <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-4 space-y-3">
              <ToggleRow
                id="live-control-pause-resume-toggle"
                label="Botão de pausar ou retomar"
                description="Pausa e retoma a execução real do jogo no cabeçalho, alternando automaticamente entre Pausar e Retomar sem reiniciar a partida."
                checked={liveControlButtons.pauseResume.enabled}
                onChange={(enabled) =>
                  onLiveControlButtonsChange({
                    ...liveControlButtons,
                    pauseResume: { ...liveControlButtons.pauseResume, enabled },
                  })
                }
                testId="live-control-pause-resume-toggle"
              />
              {liveControlButtons.pauseResume.enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="live-control-pause-label"
                      className="flex items-center gap-1.5 text-xs font-bold text-slate-300"
                    >
                      <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      <span>Texto quando ativo (Pausar)</span>
                    </label>
                    <Input
                      id="live-control-pause-label"
                      data-testid="live-control-pause-label"
                      maxLength={28}
                      value={liveControlButtons.pauseResume.label}
                      onChange={(e) =>
                        onLiveControlButtonsChange({
                          ...liveControlButtons,
                          pauseResume: {
                            ...liveControlButtons.pauseResume,
                            label: e.target.value,
                          },
                        })
                      }
                      placeholder="Pausar"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="live-control-resume-label"
                      className="block text-xs font-bold text-slate-300"
                    >
                      Texto quando pausado (Retomar)
                    </label>
                    <Input
                      id="live-control-resume-label"
                      data-testid="live-control-resume-label"
                      maxLength={28}
                      value={liveControlButtons.pauseResume.resumeLabel}
                      onChange={(e) =>
                        onLiveControlButtonsChange({
                          ...liveControlButtons,
                          pauseResume: {
                            ...liveControlButtons.pauseResume,
                            resumeLabel: e.target.value,
                          },
                        })
                      }
                      placeholder="Retomar"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* C) Pular Alerta */}
            <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-4 space-y-3">
              <ToggleRow
                id="live-control-skip-alert-toggle"
                label="Botão de pular alerta"
                description="Encerra ou avança apenas o alerta atual na tela, preservando intactos os próximos alertas na fila."
                checked={liveControlButtons.skipAlert.enabled}
                onChange={(enabled) =>
                  onLiveControlButtonsChange({
                    ...liveControlButtons,
                    skipAlert: { ...liveControlButtons.skipAlert, enabled },
                  })
                }
                testId="live-control-skip-alert-toggle"
              />
              {liveControlButtons.skipAlert.enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="live-control-skip-alert-label"
                      className="flex items-center gap-1.5 text-xs font-bold text-slate-300"
                    >
                      <BellOff className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      <span>Texto do botão</span>
                    </label>
                    <Input
                      id="live-control-skip-alert-label"
                      data-testid="live-control-skip-alert-label"
                      maxLength={28}
                      value={liveControlButtons.skipAlert.label}
                      onChange={(e) =>
                        onLiveControlButtonsChange({
                          ...liveControlButtons,
                          skipAlert: {
                            ...liveControlButtons.skipAlert,
                            label: e.target.value,
                          },
                        })
                      }
                      placeholder="Pular Alerta"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <p className="text-xs text-slate-400">
              Suas preferências ficam salvas automaticamente na sua conta e aplicadas no cabeçalho
              dos jogos.
            </p>
            <Button
              type="button"
              variant="emerald"
              size="sm"
              disabled={savingAll}
              data-testid="live-controls-save-btn"
              onClick={() => void handleManualSaveAll()}
            >
              {savingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Salvar Botões</span>
            </Button>
          </div>
        </SpotlightCard>
      )}

      {/* SECTION 4: CONTA E PERFIL */}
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
