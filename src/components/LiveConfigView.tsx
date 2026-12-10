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
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Pencil,
  RefreshCw,
  Save,
  Settings2,
  SlidersHorizontal,
  SwitchCamera,
  Target,
  UserX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { changeAccountPassword } from '../utils/accountApi';
import {
  evaluatePasswordStrength,
  validatePasswordChangeInput,
} from '../utils/authHelpers';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type {
  AccountStudioSceneGame,
  LiveControlButtonsSettings,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import type {
  LivePixAlertPosition,
  LivePixUserSettings,
} from '../types/livepix';
import type { LiveConnectionStatus } from '../types/tiktok';
import {
  CAMERA_MAX_HEIGHT_PCT,
  CAMERA_MAX_SPLIT_HEIGHT_PCT,
  CAMERA_MAX_WIDTH_PCT,
  CAMERA_MIN_HEIGHT_PCT,
  CAMERA_MIN_SPLIT_HEIGHT_PCT,
  CAMERA_MIN_WIDTH_PCT,
  CAMERA_POSITION_LABELS,
  CAMERA_SPLIT_LABELS,
  isCameraPipPosition,
  type BroadcastFormatAspect,
  type CameraPosition,
  type CameraSplitPreset,
} from '../utils/cameraHelpers';
import type { BroadcastPreviewFormatMode } from '../utils/deviceDisplayHelpers';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import {
  LIVEPIX_ALERT_WIDTH_PRESETS,
  LIVEPIX_BUTTON_URL_PLACEHOLDER,
  LIVEPIX_DEFAULT_GOAL_HEIGHT,
  LIVEPIX_DEFAULT_GOAL_WIDTH,
  LIVEPIX_GOAL_WIDGET_PLACEHOLDER,
  LIVEPIX_GOAL_WIDTH_PRESETS,
  LIVEPIX_MAX_WIDGET_HEIGHT,
  LIVEPIX_MAX_WIDGET_WIDTH,
  LIVEPIX_MIN_WIDGET_HEIGHT,
  LIVEPIX_MIN_WIDGET_WIDTH,
  LIVEPIX_PUBLIC_URL_PLACEHOLDER,
  LIVEPIX_WIDGET_PLACEHOLDER,
  clampLivePixHeight,
  clampLivePixWidth,
  createDefaultLivePixSettings,
  formatLivePixDisplayAddress,
  resolveLivePixHref,
  sanitizeLivePixButtonUrl,
  sanitizeLivePixWidgetUrl,
  stripLivePixCurrencySymbols,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from '../utils/livepixHelpers';
import type { GlobalGiftConfigItem } from '../utils/globalGiftConfig';
import type { StudioElementId } from '../utils/studioEditorHelpers';
import { GlobalGiftConfigPanel } from './GlobalGiftConfigPanel';
import { LiveCameraStage } from './LiveCameraStage';
import { TikTokStudioPreview } from './TikTokStudioPreview';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';
import { Button, Input, Select } from './ui/primitives';

type ConfigSectionFilter = 'editor' | 'gifts' | 'camera' | 'livepix' | 'controls' | 'profile';

interface LiveConfigViewProps {
  authToken?: string | null;
  account: UserAccountPublic;
  status: LiveConnectionStatus;
  activeUsername: string;
  onOpenGamesHub: () => void;
  camera: LiveCameraController;
  broadcastFormat: BroadcastFormatAspect;
  onBroadcastFormatChange: (format: BroadcastFormatAspect) => void;
  previewFormatMode: BroadcastPreviewFormatMode;
  onPreviewFormatModeChange: (mode: BroadcastPreviewFormatMode) => void;
  studioSceneGame?: AccountStudioSceneGame;
  onStudioSceneGameChange?: (scene: AccountStudioSceneGame) => void;
  studioShowGuides?: boolean;
  onStudioShowGuidesChange?: (show: boolean) => void;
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
  globalGiftConfigs?: GlobalGiftConfigItem[];
  onGlobalGiftConfigsChange?: (next: GlobalGiftConfigItem[]) => void;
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
  status,
  activeUsername,
  onOpenGamesHub,
  camera,
  broadcastFormat,
  onBroadcastFormatChange,
  previewFormatMode,
  onPreviewFormatModeChange,
  studioSceneGame,
  onStudioSceneGameChange,
  studioShowGuides,
  onStudioShowGuidesChange,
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
  globalGiftConfigs,
  onGlobalGiftConfigsChange,
  onSaveAllSettings,
  onUpdateProfile,
  onDeleteAccount,
}: LiveConfigViewProps) {
  const [sectionFilter, setSectionFilter] = useState<ConfigSectionFilter>('editor');
  const [selectedElement, setSelectedElement] = useState<StudioElementId | null>('livepix');
  const [savingAll, setSavingAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState(account.displayName);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [currentPasswordDraft, setCurrentPasswordDraft] = useState('');
  const [newPasswordDraft, setNewPasswordDraft] = useState('');
  const [confirmNewPasswordDraft, setConfirmNewPasswordDraft] = useState('');
  const [showChangePasswords, setShowChangePasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordChangeError, setPasswordChangeError] = useState<string | null>(null);
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState<string | null>(null);

  const effectiveLivePix = livepixSettings ?? createDefaultLivePixSettings();

  // LivePix widget-link (Alert & Goal) + public display address + button link state
  const [widgetUrlDraft, setWidgetUrlDraft] = useState(() => effectiveLivePix.widgetUrl || '');
  const [goalWidgetUrlDraft, setGoalWidgetUrlDraft] = useState(
    () => effectiveLivePix.goalWidgetUrl || '',
  );
  const [publicUrlDraft, setPublicUrlDraft] = useState(() => effectiveLivePix.publicUrl || '');
  const [buttonUrlDraft, setButtonUrlDraft] = useState(() => effectiveLivePix.buttonUrl || '');
  const [widthInputDraft, setWidthInputDraft] = useState(() =>
    String(effectiveLivePix.widgetWidthPx),
  );
  const [heightInputDraft, setHeightInputDraft] = useState(() =>
    String(effectiveLivePix.widgetHeightPx),
  );
  const [goalWidthInputDraft, setGoalWidthInputDraft] = useState(() =>
    String(effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH),
  );
  const [goalHeightInputDraft, setGoalHeightInputDraft] = useState(() =>
    String(effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT),
  );
  const [showWidgetUrl, setShowWidgetUrl] = useState(true);
  const [showGoalWidgetUrl, setShowGoalWidgetUrl] = useState(true);
  const [widgetUrlError, setWidgetUrlError] = useState<string | null>(null);
  const [goalWidgetUrlError, setGoalWidgetUrlError] = useState<string | null>(null);
  const [publicUrlError, setPublicUrlError] = useState<string | null>(null);
  const [buttonUrlError, setButtonUrlError] = useState<string | null>(null);
  const [copiedWidgetUrl, setCopiedWidgetUrl] = useState(false);
  const [copiedGoalWidgetUrl, setCopiedGoalWidgetUrl] = useState(false);
  const [savingWidget, setSavingWidget] = useState(false);
  const [livePixSavedConfirmation, setLivePixSavedConfirmation] = useState<string | null>(null);
  const [showLivePixLinkPreview, setShowLivePixLinkPreview] = useState(false);

  useEffect(() => {
    setWidgetUrlDraft(effectiveLivePix.widgetUrl || '');
  }, [effectiveLivePix.widgetUrl]);

  useEffect(() => {
    setGoalWidgetUrlDraft(effectiveLivePix.goalWidgetUrl || '');
  }, [effectiveLivePix.goalWidgetUrl]);

  useEffect(() => {
    setPublicUrlDraft(effectiveLivePix.publicUrl || '');
  }, [effectiveLivePix.publicUrl]);

  useEffect(() => {
    setButtonUrlDraft(effectiveLivePix.buttonUrl || '');
  }, [effectiveLivePix.buttonUrl]);

  useEffect(() => {
    setWidthInputDraft(String(effectiveLivePix.widgetWidthPx));
  }, [effectiveLivePix.widgetWidthPx]);

  useEffect(() => {
    setHeightInputDraft(String(effectiveLivePix.widgetHeightPx));
  }, [effectiveLivePix.widgetHeightPx]);

  useEffect(() => {
    setGoalWidthInputDraft(String(effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH));
  }, [effectiveLivePix.goalWidthPx]);

  useEffect(() => {
    setGoalHeightInputDraft(String(effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT));
  }, [effectiveLivePix.goalHeightPx]);

  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);
  const availableSeconds = Math.max(0, account.timeWallet?.availableSeconds ?? 0);

  const enabledButtonsCount = [
    liveControlButtons.pauseResume.enabled,
    liveControlButtons.skipAlert.enabled,
  ].filter(Boolean).length;

  const formattedPublicAddress = formatLivePixDisplayAddress(effectiveLivePix.publicUrl, {
    hideCurrencySymbol: Boolean(effectiveLivePix.hideCurrencySymbol),
  });
  const configuredButtonValue = sanitizeLivePixButtonUrl(effectiveLivePix.buttonUrl);
  const configuredButtonHref = resolveLivePixHref(configuredButtonValue);
  const draftButtonValue = sanitizeLivePixButtonUrl(buttonUrlDraft);
  const draftButtonHref = resolveLivePixHref(draftButtonValue);
  const effectivePreviewValue = draftButtonValue || configuredButtonValue;
  const effectivePreviewHref = draftButtonHref || configuredButtonHref;
  const hasAnyLivePixField = Boolean(
    sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl) ||
      sanitizeLivePixWidgetUrl(effectiveLivePix.goalWidgetUrl) ||
      formattedPublicAddress ||
      configuredButtonValue,
  );
  const isAnyLivePixEnabled = Boolean(effectiveLivePix.enabled || effectiveLivePix.goalEnabled);

  const handleCopyWidgetUrl = async () => {
    const candidate = (widgetUrlDraft || effectiveLivePix.widgetUrl).trim();
    if (!candidate) {
      toast.info('Cole o link do seu widget de alerta LivePix antes de copiar.');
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

  const handleCopyGoalWidgetUrl = async () => {
    const candidate = (goalWidgetUrlDraft || effectiveLivePix.goalWidgetUrl || '').trim();
    if (!candidate) {
      toast.info('Cole o link do seu widget de meta LivePix antes de copiar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(candidate);
      setCopiedGoalWidgetUrl(true);
      toast.success('Link da meta copiado.');
      window.setTimeout(() => setCopiedGoalWidgetUrl(false), 2200);
    } catch {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie o link.');
    }
  };

  const validateLivePixDrafts = ():
    | {
        ok: true;
        widgetUrl: string;
        goalWidgetUrl: string;
        publicUrl: string;
        buttonUrl: string;
      }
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
    const checkedGoalWidget = validateLivePixWidgetUrl(goalWidgetUrlDraft);
    if (!checkedGoalWidget.ok) {
      setGoalWidgetUrlError(checkedGoalWidget.error);
      toast.error(checkedGoalWidget.error);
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
    setGoalWidgetUrlError(null);
    setPublicUrlError(null);

    return {
      ok: true,
      widgetUrl: checkedWidget.url,
      goalWidgetUrl: checkedGoalWidget.url,
      publicUrl: checkedPublic.url,
      buttonUrl: checkedButton.url,
    };
  };

  const resolveCurrentDraftDimensions = () => {
    const parsedW = Number(widthInputDraft);
    const parsedH = Number(heightInputDraft);
    const parsedGoalW = Number(goalWidthInputDraft);
    const parsedGoalH = Number(goalHeightInputDraft);
    const nextWidthPx = Number.isFinite(parsedW)
      ? clampLivePixWidth(parsedW)
      : effectiveLivePix.widgetWidthPx;
    const nextHeightPx = Number.isFinite(parsedH)
      ? clampLivePixHeight(parsedH)
      : effectiveLivePix.widgetHeightPx;
    const nextGoalWidthPx = Number.isFinite(parsedGoalW)
      ? clampLivePixWidth(parsedGoalW)
      : (effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH);
    const nextGoalHeightPx = Number.isFinite(parsedGoalH)
      ? clampLivePixHeight(parsedGoalH)
      : (effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT);
    return {
      widgetWidthPx: nextWidthPx,
      widgetHeightPx: nextHeightPx,
      goalWidthPx: nextGoalWidthPx,
      goalHeightPx: nextGoalHeightPx,
    };
  };

  const handleSaveLivePixConfig = async (overrideEnabled?: boolean): Promise<boolean> => {
    const validated = validateLivePixDrafts();
    if (!validated.ok) return false;

    setWidgetUrlDraft(validated.widgetUrl);
    setGoalWidgetUrlDraft(validated.goalWidgetUrl);
    setPublicUrlDraft(validated.publicUrl);
    setButtonUrlDraft(validated.buttonUrl);

    const dims = resolveCurrentDraftDimensions();
    setWidthInputDraft(String(dims.widgetWidthPx));
    setHeightInputDraft(String(dims.widgetHeightPx));
    setGoalWidthInputDraft(String(dims.goalWidthPx));
    setGoalHeightInputDraft(String(dims.goalHeightPx));

    const hasAlertOrGeneralConfig = Boolean(
      validated.widgetUrl || validated.publicUrl || validated.buttonUrl,
    );
    const nextEnabled =
      overrideEnabled !== undefined
        ? overrideEnabled
        : hasAlertOrGeneralConfig
          ? effectiveLivePix.enabled ||
            (!effectiveLivePix.widgetUrl &&
              !effectiveLivePix.publicUrl &&
              !effectiveLivePix.buttonUrl &&
              Boolean(validated.widgetUrl))
          : effectiveLivePix.enabled;

    const nextGoalEnabled =
      Boolean(effectiveLivePix.goalEnabled) ||
      (!effectiveLivePix.goalWidgetUrl && Boolean(validated.goalWidgetUrl));

    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      enabled: nextEnabled,
      widgetUrl: validated.widgetUrl,
      widgetWidthPx: dims.widgetWidthPx,
      widgetHeightPx: dims.widgetHeightPx,
      goalEnabled: nextGoalEnabled,
      goalWidgetUrl: validated.goalWidgetUrl,
      goalWidthPx: dims.goalWidthPx,
      goalHeightPx: dims.goalHeightPx,
      publicUrl: validated.publicUrl,
      buttonUrl: validated.buttonUrl,
    };

    onLivePixSettingsChange(nextLivePix);
    setSavingWidget(true);
    setLivePixSavedConfirmation(null);
    try {
      const ok = await onSaveAllSettings({
        livepix: nextLivePix,
        liveControlButtons,
        broadcastFormat,
        previewFormatMode,
        ...(studioSceneGame ? { studioSceneGame } : {}),
        ...(typeof studioShowGuides === 'boolean' ? { studioShowGuides } : {}),
        cameraEnabledByDefault: camera.enabled,
        cameraSplitPreset: camera.splitPreset,
        cameraPosition: camera.position,
        cameraPipSizePct: camera.pipSizePct,
        cameraHeightPct: camera.pipHeightPct,
        cameraSplitHeightPct: camera.splitHeightPct,
        cameraPosXPct: camera.posXPct,
        cameraPosYPct: camera.posYPct,
        cameraMirrored: camera.mirrored,
        cameraFacingMode: camera.facingMode,
      });
      if (ok) {
        setLivePixSavedConfirmation(
          validated.buttonUrl || validated.publicUrl
            ? 'Texto/link e configurações do LivePix salvos no seu perfil!'
            : 'Configurações do LivePix e visual salvos no seu perfil!',
        );
        toast.success('Configurações do LivePix salvas no seu perfil!');
      } else {
        toast.error('Não foi possível salvar agora. Tente novamente.');
      }
      return ok;
    } finally {
      setSavingWidget(false);
    }
  };

  const handleTestLivePixButtonUrl = () => {
    const candidate = buttonUrlDraft.trim() || configuredButtonValue;
    if (!candidate) {
      setButtonUrlError(null);
      setShowLivePixLinkPreview(false);
      toast.info('Campo vazio — este campo é opcional e pode ficar em branco.');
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
    const resolvedHref = resolveLivePixHref(checked.url);
    toast.success(resolvedHref ? `Link validado: ${resolvedHref}` : `Texto salvo para uso: ${checked.url}`);
  };

  const handleReloadWidget = () => {
    onReloadLivePixWidget();
    toast.info('Widget LivePix recarregado.');
  };

  const handleManualSaveAll = async (): Promise<boolean> => {
    const validated = validateLivePixDrafts();
    if (!validated.ok) return false;

    setWidgetUrlDraft(validated.widgetUrl);
    setGoalWidgetUrlDraft(validated.goalWidgetUrl);
    setPublicUrlDraft(validated.publicUrl);
    setButtonUrlDraft(validated.buttonUrl);

    const dims = resolveCurrentDraftDimensions();
    setWidthInputDraft(String(dims.widgetWidthPx));
    setHeightInputDraft(String(dims.widgetHeightPx));
    setGoalWidthInputDraft(String(dims.goalWidthPx));
    setGoalHeightInputDraft(String(dims.goalHeightPx));

    const nextLivePix: LivePixUserSettings = {
      ...effectiveLivePix,
      widgetUrl: validated.widgetUrl,
      widgetWidthPx: dims.widgetWidthPx,
      widgetHeightPx: dims.widgetHeightPx,
      goalWidgetUrl: validated.goalWidgetUrl,
      goalWidthPx: dims.goalWidthPx,
      goalHeightPx: dims.goalHeightPx,
      publicUrl: validated.publicUrl,
      buttonUrl: validated.buttonUrl,
    };
    onLivePixSettingsChange(nextLivePix);

    setSavingAll(true);
    setSavedNotice(null);
    const ok = await onSaveAllSettings({
      livepix: nextLivePix,
      liveControlButtons,
      broadcastFormat,
      previewFormatMode,
      ...(studioSceneGame ? { studioSceneGame } : {}),
      ...(typeof studioShowGuides === 'boolean' ? { studioShowGuides } : {}),
      cameraEnabledByDefault: camera.enabled,
      cameraSplitPreset: camera.splitPreset,
      cameraPosition: camera.position,
      cameraPipSizePct: camera.pipSizePct,
      cameraHeightPct: camera.pipHeightPct,
      cameraSplitHeightPct: camera.splitHeightPct,
      cameraPosXPct: camera.posXPct,
      cameraPosYPct: camera.posYPct,
      cameraMirrored: camera.mirrored,
      cameraFacingMode: camera.facingMode,
    });
    setSavingAll(false);
    if (ok) {
      setSavedNotice(
        'Visual salvo no seu perfil! Ao abrir sua conta em qualquer novo dispositivo, este layout será carregado automaticamente.',
      );
      toast.success('Visual salvo no seu perfil para todos os dispositivos!');
      window.setTimeout(() => setSavedNotice(null), 4500);
    } else {
      toast.error('Não foi possível salvar agora. Tente novamente.');
    }
    return ok;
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

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeError(null);
    setPasswordChangeSuccess(null);
    const check = validatePasswordChangeInput({
      currentPassword: currentPasswordDraft,
      newPassword: newPasswordDraft,
      confirmPassword: confirmNewPasswordDraft,
      email: account.email,
    });
    if (!check.ok) {
      setPasswordChangeError(check.error);
      return;
    }
    setChangingPassword(true);
    try {
      const res = await changeAccountPassword(authToken ?? null, check.data);
      if (!res.ok) {
        setPasswordChangeError(res.error);
        return;
      }
      setCurrentPasswordDraft('');
      setNewPasswordDraft('');
      setConfirmNewPasswordDraft('');
      setPasswordChangeSuccess(
        'Senha atualizada com segurança! Todas as sessões anteriores foram renovadas.',
      );
      toast.success('Senha alterada com sucesso!');
    } finally {
      setChangingPassword(false);
    }
  };

  const newPasswordStrength = evaluatePasswordStrength(newPasswordDraft, account.email);

  const showProfile = sectionFilter === 'profile';
  const showGifts = sectionFilter === 'gifts';
  const showVisualEditor = !showProfile && !showGifts;
  const showCamera = showVisualEditor && selectedElement === 'camera';
  const showLivePix =
    showVisualEditor && (selectedElement === 'livepix' || selectedElement === 'livepix-goal');
  const showPublicAddressPanel = showVisualEditor && selectedElement === 'public-address';
  const showControls = showVisualEditor && selectedElement === 'controls';

  const handleFilterTabSelect = (tabId: ConfigSectionFilter) => {
    setSectionFilter(tabId);
    if (tabId === 'livepix') {
      if (selectedElement !== 'livepix' && selectedElement !== 'livepix-goal') {
        setSelectedElement(
          !effectiveLivePix.enabled && effectiveLivePix.goalEnabled ? 'livepix-goal' : 'livepix',
        );
      }
    } else if (tabId === 'camera') setSelectedElement('camera');
    else if (tabId === 'controls') setSelectedElement('controls');
  };

  const handleToggleElementActive = (id: StudioElementId, nextActive: boolean) => {
    if (id === 'livepix') {
      onLivePixSettingsChange({ enabled: nextActive });
      if (nextActive) setSelectedElement('livepix');
      return;
    }
    if (id === 'livepix-goal') {
      onLivePixSettingsChange({ goalEnabled: nextActive });
      if (nextActive) setSelectedElement('livepix-goal');
      return;
    }
    if (id === 'camera') {
      if (nextActive !== camera.enabled) {
        void camera.toggleCamera();
      }
      if (nextActive) setSelectedElement('camera');
      return;
    }
    if (id === 'public-address') {
      onLivePixSettingsChange({ showPublicAddress: nextActive });
      if (nextActive) setSelectedElement('public-address');
      return;
    }
    if (id === 'controls') {
      onLiveControlButtonsChange({
        pauseResume: { ...liveControlButtons.pauseResume, enabled: nextActive },
        skipAlert: { ...liveControlButtons.skipAlert, enabled: nextActive },
      });
      if (nextActive) setSelectedElement('controls');
    }
  };

  return (
    <div data-testid="live-config-view" className="relative space-y-6 w-full min-w-0 pb-20">
      {/* Top General Settings Hero & Quick Actions */}
      <SpotlightCard
        as="section"
        aria-label="Level Up Studio"
        className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95"
      >
        <SubtleTopBeam />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400">
              <Settings2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Estúdio de Personalização</span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-black tracking-tight text-white text-balance">
              Level Up Studio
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
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Câmera ({broadcastFormat})
            </p>
            <p
              data-testid="checklist-camera-status"
              className={`mt-0.5 text-xs sm:text-sm font-bold ${
                camera.enabled ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {camera.enabled ? CAMERA_POSITION_LABELS[camera.position] : 'Desativada'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {isCameraPipPosition(camera.position)
                ? `Flutuante ${camera.pipSizePct}%`
                : CAMERA_SPLIT_LABELS[camera.splitPreset]}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">LivePix</p>
            <p
              data-testid="checklist-livepix-status"
              className={`mt-0.5 text-xs sm:text-sm font-bold ${
                isAnyLivePixEnabled && hasAnyLivePixField
                  ? 'text-emerald-300'
                  : 'text-slate-300'
              }`}
            >
              {effectiveLivePix.enabled && effectiveLivePix.goalEnabled
                ? 'Alerta + Meta Ativos'
                : effectiveLivePix.enabled
                  ? 'Alerta Ativo na Live'
                  : effectiveLivePix.goalEnabled
                    ? 'Meta Ativa na Live'
                    : hasAnyLivePixField
                      ? 'Configurado (Inativo)'
                      : 'Opcional / Desativado'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {formattedPublicAddress || configuredButtonValue || 'Alerta e/ou Meta opcionais'}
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

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filtrar seções de configuração da live"
          className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {(
            [
              { id: 'editor', label: 'Editor Visual' },
              { id: 'gifts', label: 'Presentes Globais' },
              { id: 'livepix', label: 'LivePix (Alerta & Meta)' },
              { id: 'camera', label: 'Câmera' },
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
                onClick={() => handleFilterTabSelect(tab.id)}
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

      {/* GLOBAL GIFT CONFIGURATION PANEL */}
      {showGifts && globalGiftConfigs && onGlobalGiftConfigsChange && (
        <GlobalGiftConfigPanel
          authToken={authToken}
          configs={globalGiftConfigs}
          onChange={onGlobalGiftConfigsChange}
          onSaveGlobal={async (next) => {
            onGlobalGiftConfigsChange(next);
            return onSaveAllSettings({ globalGiftConfigs: next });
          }}
        />
      )}

      {/* TOGGLEABLE SCREEN ELEMENTS LIST + VISUAL HANDLE EDITOR PREVIEW */}
      {showVisualEditor && (
        <>
          <section
            data-testid="studio-elements-list"
            aria-label="Elementos ativos na transmissão"
            className="rounded-2xl border border-white/10 bg-[#0B1120] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-200">
                  Elementos da Transmissão
                </h2>
                <p className="text-xs text-slate-400">
                  Ative ou desative cada item (você pode usar só o Alerta, só a Meta ou os dois do
                  LivePix) e clique para editar dimensões e posição na prévia.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Selecionado:{' '}
                <strong className="text-emerald-300">
                  {selectedElement === 'livepix'
                    ? 'LivePix · Alerta'
                    : selectedElement === 'livepix-goal'
                      ? 'LivePix · Meta'
                      : selectedElement === 'camera'
                        ? 'Câmera ao Vivo'
                        : selectedElement === 'public-address'
                          ? 'Endereço no Rodapé'
                          : selectedElement === 'controls'
                            ? 'Botões da Live'
                            : 'Nenhum'}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {(
                [
                  {
                    id: 'livepix' as StudioElementId,
                    title: 'LivePix · Alerta',
                    subtitle: `${effectiveLivePix.widgetWidthPx}×${effectiveLivePix.widgetHeightPx}px (Opcional)`,
                    active: effectiveLivePix.enabled,
                    accentClass: 'border-emerald-400 bg-emerald-950/25',
                    switchClass: 'bg-emerald-600 border-emerald-400/60',
                  },
                  {
                    id: 'livepix-goal' as StudioElementId,
                    title: 'LivePix · Meta',
                    subtitle: `${effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH}×${effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT}px (Opcional)`,
                    active: Boolean(effectiveLivePix.goalEnabled),
                    accentClass: 'border-violet-400 bg-violet-950/25',
                    switchClass: 'bg-violet-600 border-violet-400/60',
                  },
                  {
                    id: 'camera' as StudioElementId,
                    title: 'Câmera ao Vivo',
                    subtitle: camera.enabled
                      ? CAMERA_POSITION_LABELS[camera.position]
                      : 'Desativada na tela',
                    active: camera.enabled,
                    accentClass: 'border-cyan-400 bg-cyan-950/25',
                    switchClass: 'bg-cyan-600 border-cyan-400/60',
                  },
                  {
                    id: 'public-address' as StudioElementId,
                    title: 'Endereço no Rodapé',
                    subtitle: formattedPublicAddress || 'Texto LivePix na barra',
                    active: effectiveLivePix.showPublicAddress !== false,
                    accentClass: 'border-amber-400 bg-amber-950/20',
                    switchClass: 'bg-amber-600 border-amber-400/60',
                  },
                  {
                    id: 'controls' as StudioElementId,
                    title: 'Botões da Live',
                    subtitle:
                      enabledButtonsCount > 0
                        ? `${enabledButtonsCount} ativo(s) no topo`
                        : 'Ocultos no cabeçalho',
                    active: enabledButtonsCount > 0,
                    accentClass: 'border-rose-400 bg-rose-950/20',
                    switchClass: 'bg-rose-600 border-rose-400/60',
                  },
                ] as const
              ).map((item) => {
                const isSelected = selectedElement === item.id;
                return (
                  <div
                    key={item.id}
                    data-testid={`studio-element-row-${item.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                      isSelected
                        ? item.accentClass
                        : 'border-white/10 bg-[#070B14]/85 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`studio-element-select-${item.id}`}
                      onClick={() => setSelectedElement(item.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg p-0.5"
                    >
                      <span className="block text-xs font-bold text-white truncate">
                        {item.title}
                      </span>
                      <span className="block text-[11px] font-mono text-slate-400 truncate">
                        {item.subtitle}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.active}
                      aria-label={`${item.active ? 'Desativar' : 'Ativar'} ${item.title}`}
                      data-testid={`studio-element-toggle-${item.id}`}
                      onClick={() => handleToggleElementActive(item.id, !item.active)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                        item.active ? item.switchClass : 'bg-slate-800 border-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                          item.active ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <TikTokStudioPreview
            camera={camera}
            livepix={effectiveLivePix}
            liveControlButtons={liveControlButtons}
            broadcastFormat={broadcastFormat}
            previewFormatMode={previewFormatMode}
            sceneGame={studioSceneGame}
            onSceneGameChange={onStudioSceneGameChange}
            showGuides={studioShowGuides}
            onShowGuidesChange={onStudioShowGuidesChange}
            selectedElement={selectedElement}
            username={activeUsername}
            liveStatus={status}
            onBroadcastFormatChange={onBroadcastFormatChange}
            onPreviewFormatModeChange={onPreviewFormatModeChange}
            onSelectElement={setSelectedElement}
            onLivePixChange={onLivePixSettingsChange}
            onSaveVisualLayout={handleManualSaveAll}
            savingVisualLayout={savingAll}
            visualSavedNotice={savedNotice}
          />

          {selectedElement === null && (
            <section
              data-testid="studio-contextual-empty-panel"
              aria-label="Nenhum elemento selecionado"
              className="rounded-2xl border border-white/10 bg-[#0F172A]/95 p-5 text-center space-y-3"
            >
              <p className="text-sm font-bold text-slate-200">
                Clique em qualquer elemento na pré-visualização ou na lista acima para editar suas opções.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="emerald"
                  onClick={() => {
                    if (!effectiveLivePix.enabled) onLivePixSettingsChange({ enabled: true });
                    setSelectedElement('livepix');
                  }}
                >
                  Editar LivePix Alerta
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!effectiveLivePix.goalEnabled) onLivePixSettingsChange({ goalEnabled: true });
                    setSelectedElement('livepix-goal');
                  }}
                >
                  Editar LivePix Meta
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedElement('camera')}
                >
                  Editar Câmera
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedElement('controls')}
                >
                  Editar Botões da Live
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      {/* SECTION 1: CÂMERA AO VIVO & POSICIONAMENTO ESTILO TIKTOK STUDIO */}
      {showCamera && (
        <SpotlightCard
          as="section"
          aria-label="Configurações de câmera ao vivo"
          data-testid="live-config-camera-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Camera className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span>Câmera ao Vivo e Posicionamento</span>
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-400">
                Posicione sua câmera no topo, rodapé ou flutuante nos cantos (PiP), troque o formato
                entre 9:16 e 16:9 e acompanhe na prévia acima.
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
                Sinal Direto da Câmera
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
                      Ative a câmera para transmitir com ela na posição escolhida ({CAMERA_POSITION_LABELS[camera.position]}).
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Camera Options */}
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Posição da Câmera na Tela
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      'top',
                      'bottom',
                      'pip-top-left',
                      'pip-top-right',
                      'pip-bottom-left',
                      'pip-bottom-right',
                    ] as CameraPosition[]
                  ).map((pos) => {
                    const active = camera.position === pos;
                    return (
                      <button
                        key={pos}
                        type="button"
                        data-testid={`live-config-camera-position-${pos}`}
                        aria-pressed={active}
                        onClick={() => camera.setPosition(pos)}
                        className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-center text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-600/25 border-cyan-400 text-white'
                            : 'bg-[#070B14]/80 border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        {CAMERA_POSITION_LABELS[pos]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isCameraPipPosition(camera.position) ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-cyan-400/25 bg-[#070B14]/85 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="camera-pip-size-slider"
                          className="text-xs font-bold text-slate-200"
                        >
                          Largura da Câmera
                        </label>
                        <span
                          data-testid="live-config-camera-pip-size-value"
                          className="font-mono text-xs font-bold text-cyan-300 tabular-nums"
                        >
                          {Math.round(camera.pipSizePct)}%
                        </span>
                      </div>
                      <input
                        id="camera-pip-size-slider"
                        data-testid="live-config-camera-pip-size-slider"
                        type="range"
                        min={CAMERA_MIN_WIDTH_PCT}
                        max={CAMERA_MAX_WIDTH_PCT}
                        step={1}
                        value={camera.pipSizePct}
                        onChange={(e) => camera.setPipSizePct(Number(e.target.value))}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>

                    <div className="rounded-xl border border-cyan-400/25 bg-[#070B14]/85 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="camera-pip-height-slider"
                          className="text-xs font-bold text-slate-200"
                        >
                          Altura da Câmera
                        </label>
                        <span
                          data-testid="live-config-camera-pip-height-value"
                          className="font-mono text-xs font-bold text-cyan-300 tabular-nums"
                        >
                          {camera.pipHeightPct === null
                            ? 'Auto (16:9)'
                            : `${Math.round(camera.pipHeightPct)}%`}
                        </span>
                      </div>
                      <input
                        id="camera-pip-height-slider"
                        data-testid="live-config-camera-pip-height-slider"
                        type="range"
                        min={CAMERA_MIN_HEIGHT_PCT}
                        max={CAMERA_MAX_HEIGHT_PCT}
                        step={1}
                        value={camera.pipHeightPct ?? 24}
                        onChange={(e) => camera.setPipHeightPct(Number(e.target.value))}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                      {camera.pipHeightPct !== null && (
                        <button
                          type="button"
                          onClick={() => camera.setPipHeightPct(null)}
                          className="text-[11px] font-bold text-slate-400 hover:text-cyan-300 cursor-pointer"
                        >
                          Restaurar proporção 16:9
                        </button>
                      )}
                    </div>
                  </div>

                  {camera.posXPct !== null && camera.posYPct !== null && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2 text-xs text-slate-300">
                      <span className="font-mono tabular-nums">
                        Posição livre: X {Math.round(camera.posXPct)}% · Y{' '}
                        {Math.round(camera.posYPct)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => camera.setFloatingCoords(null, null)}
                        className="text-xs font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                      >
                        Encaixar no canto
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-cyan-400/25 bg-[#070B14]/85 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="camera-split-height-slider"
                        className="text-xs font-bold text-slate-200"
                      >
                        Altura da Câmera Dividida
                      </label>
                      <span
                        data-testid="live-config-camera-split-height-value"
                        className="font-mono text-xs font-bold text-cyan-300 tabular-nums"
                      >
                        {camera.splitHeightPct ??
                          (camera.splitPreset === 'compact'
                            ? 32
                            : camera.splitPreset === 'balanced'
                              ? 48
                              : 40)}
                        % da tela
                      </span>
                    </div>
                    <input
                      id="camera-split-height-slider"
                      data-testid="live-config-camera-split-height-slider"
                      type="range"
                      min={CAMERA_MIN_SPLIT_HEIGHT_PCT}
                      max={CAMERA_MAX_SPLIT_HEIGHT_PCT}
                      step={1}
                      value={
                        camera.splitHeightPct ??
                        (camera.splitPreset === 'compact'
                          ? 32
                          : camera.splitPreset === 'balanced'
                            ? 48
                            : 40)
                      }
                      onChange={(e) => camera.setSplitHeightPct(Number(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>

                  <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Proporção Rápida
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['compact', 'standard', 'balanced'] as CameraSplitPreset[]).map((preset) => {
                      const active = camera.splitPreset === preset && camera.splitHeightPct === null;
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
              )}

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

      {/* SECTION 2: LIVEPIX (DOIS WIDGETS OPCIONAIS: ALERTA E META + ENDEREÇO PÚBLICO) */}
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
                  <span>LivePix — Widget de Alerta &amp; Widget de Meta</span>
                </h2>
                <span
                  data-testid="livepix-connection-badge"
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                    isAnyLivePixEnabled && hasAnyLivePixField
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : hasAnyLivePixField
                        ? 'bg-sky-500/15 border-sky-500/35 text-sky-200'
                        : 'bg-slate-500/15 border-slate-500/35 text-slate-300'
                  }`}
                >
                  {effectiveLivePix.enabled && effectiveLivePix.goalEnabled
                    ? 'Alerta + Meta Ativos'
                    : effectiveLivePix.enabled
                      ? 'Alerta Ativo'
                      : effectiveLivePix.goalEnabled
                        ? 'Meta Ativa'
                        : hasAnyLivePixField
                          ? 'Configurado (Desativado)'
                          : 'Opcional (Não configurado)'}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Totalmente opcional: você pode usar apenas o <strong className="text-emerald-300">Widget de Alerta</strong>, apenas o <strong className="text-violet-300">Widget de Meta</strong> ou <strong className="text-white">os dois juntos</strong>, ajustando a largura (width), altura e posição de cada um livremente.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {configuredButtonHref && (
                <a
                  href={configuredButtonHref}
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

          {/* Dual Independent Toggles for Alert and Goal Widgets + Optional Currency Symbol Hiding */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleRow
              id="live-config-livepix-enabled"
              label="Usar Widget de Alerta (Opcional)"
              description="Exibe os alertas de mensagens/Pix enviados na tela do jogo com largura e posição livres."
              checked={effectiveLivePix.enabled}
              onChange={(checked) => {
                onLivePixSettingsChange({ enabled: checked });
                if (checked) setSelectedElement('livepix');
              }}
              testId="live-config-livepix-toggle"
            />
            <ToggleRow
              id="live-config-livepix-goal-enabled"
              label="Usar Widget de Meta (Opcional)"
              description="Exibe a barra de meta de arrecadação do LivePix na tela do jogo com largura e posição próprias."
              checked={Boolean(effectiveLivePix.goalEnabled)}
              onChange={(checked) => {
                onLivePixSettingsChange({ goalEnabled: checked });
                if (checked) setSelectedElement('livepix-goal');
              }}
              testId="live-config-livepix-goal-toggle"
            />
          </div>

          {/* Optional Currency Symbol (R$ / $) Detector & Hider for TikTok Live Safety */}
          <div
            data-testid="livepix-currency-filter-card"
            className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${
              effectiveLivePix.hideCurrencySymbol
                ? 'border-amber-400/50 bg-amber-950/20'
                : 'border-white/10 bg-[#070B14]/85'
            }`}
          >
            <ToggleRow
              id="live-config-livepix-hide-currency"
              label="Identificar e ocultar sinal de dinheiro (R$ / $) nos widgets (Opcional)"
              description="Detecta automaticamente símbolos de moeda (R$, $, US$, €) dentro do Widget de Alerta, do Widget de Meta e nos textos do LivePix e oculta apenas o sinal durante a live."
              checked={Boolean(effectiveLivePix.hideCurrencySymbol)}
              onChange={(checked) => {
                onLivePixSettingsChange({ hideCurrencySymbol: checked });
              }}
              testId="live-config-livepix-hide-currency-toggle"
            />

            <div
              data-testid="livepix-currency-filter-preview"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#050811]/90 px-3 py-2 text-xs"
            >
              <span className="font-bold text-slate-300">
                Como aparece no widget durante a live:
              </span>
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span
                  data-testid="livepix-currency-preview-alert-sample"
                  className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-bold"
                >
                  Alerta:{' '}
                  {stripLivePixCurrencySymbols(
                    'R$ 25,00',
                    Boolean(effectiveLivePix.hideCurrencySymbol),
                  )}
                </span>
                <span
                  data-testid="livepix-currency-preview-goal-sample"
                  className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/35 text-violet-200 font-bold"
                >
                  Meta:{' '}
                  {stripLivePixCurrencySymbols(
                    'R$ 250,00 / R$ 1.000,00',
                    Boolean(effectiveLivePix.hideCurrencySymbol),
                  )}
                </span>
                <span
                  data-testid="livepix-currency-filter-status-pill"
                  className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
                    effectiveLivePix.hideCurrencySymbol
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-slate-800 border-white/15 text-slate-300'
                  }`}
                >
                  {effectiveLivePix.hideCurrencySymbol
                    ? 'Sinal R$ Oculto na Live'
                    : 'Sinal R$ Visível (Padrão)'}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Focus Switcher between Alert and Goal in the Editor */}
          <div
            role="group"
            aria-label="Selecionar qual widget do LivePix destacar na pré-visualização"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#070B14]/80 p-2"
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1.5">
              Destacar na Prévia:
            </span>
            <button
              type="button"
              data-testid="livepix-focus-alert-tab"
              onClick={() => setSelectedElement('livepix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                selectedElement === 'livepix'
                  ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                  : 'bg-[#0B1120] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>1. Widget de Alerta ({effectiveLivePix.widgetWidthPx}×{effectiveLivePix.widgetHeightPx}px)</span>
            </button>
            <button
              type="button"
              data-testid="livepix-focus-goal-tab"
              onClick={() => setSelectedElement('livepix-goal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                selectedElement === 'livepix-goal'
                  ? 'bg-violet-600/25 border-violet-400 text-violet-200'
                  : 'bg-[#0B1120] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              <span>
                2. Widget de Meta ({effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH}×
                {effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT}px)
              </span>
            </button>
          </div>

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

          <div className="rounded-2xl border border-white/12 bg-[#0B1120] p-4 sm:p-5 space-y-5 shadow-inner">
            {/* Link ou texto personalizado do LivePix (opcional) */}
            <div className="space-y-2">
              <label
                htmlFor="livepix-button-url-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-200"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Link ou texto do LivePix (opcional — escreva o que quiser)</span>
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Input
                  id="livepix-button-url-input"
                  data-testid="livepix-button-url-input"
                  type="text"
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
                    <span>Visualizar</span>
                  </Button>
                  {configuredButtonHref && (
                    <a
                      href={configuredButtonHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="livepix-direct-action-btn"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-sm transition-colors"
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Abrir Link</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Campo livre e opcional: você pode colar um link (ex.:{' '}
                <strong className="text-slate-200">https://livepix.gg/seunome</strong>), escrever sua
                chave PIX, deixar qualquer observação ou manter em branco.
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

              {(showLivePixLinkPreview || effectivePreviewValue) && effectivePreviewValue && (
                <div
                  data-testid="livepix-link-preview-card"
                  className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Conteúdo configurado
                    </p>
                    <p
                      data-testid="livepix-link-preview-url"
                      className="mt-0.5 font-mono text-xs text-slate-200 truncate"
                    >
                      {effectivePreviewValue}
                    </p>
                  </div>
                  {effectivePreviewHref && (
                    <a
                      href={effectivePreviewHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="livepix-preview-open-link"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 hover:text-emerald-200 shrink-0"
                    >
                      <span>Acessar link agora</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Public LivePix text/address displayed inside the live game (optional) */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <label
                htmlFor="livepix-public-url-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-200"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Texto ou endereço exibido na tela do jogo (opcional)</span>
              </label>
              <Input
                id="livepix-public-url-input"
                data-testid="livepix-public-url-input"
                type="text"
                value={publicUrlDraft}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setPublicUrlDraft(nextVal);
                  if (publicUrlError) setPublicUrlError(null);
                  const validated = validateLivePixPublicUrl(nextVal);
                  if (validated.ok) {
                    onLivePixSettingsChange({ publicUrl: validated.url });
                  }
                }}
                placeholder={LIVEPIX_PUBLIC_URL_PLACEHOLDER}
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Campo opcional e livre: se preenchido com o LivePix ativo, o texto digitado aparecerá ao lado direito de{' '}
                <strong className="text-slate-200">leveluplive.com.br</strong> na tela do jogo. Se preferir não exibir nada, deixe em branco.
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

            {/* ================================================================= */}
            {/* WIDGET 1: WIDGET DE ALERTA LIVEPIX (OPCIONAL — LARGURA & POSIÇÃO) */}
            {/* ================================================================= */}
            <div
              data-testid="livepix-alert-config-card"
              onClick={() => {
                if (selectedElement !== 'livepix') setSelectedElement('livepix');
              }}
              className={`rounded-2xl border p-4 space-y-4 transition-colors ${
                selectedElement === 'livepix'
                  ? 'border-emerald-400/55 bg-[#070B14]/95 ring-1 ring-emerald-400/25'
                  : 'border-white/10 bg-[#070B14]/75'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-300">
                    1. Widget de Alerta LivePix (Opcional)
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                      effectiveLivePix.enabled
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-slate-800/80 border-white/10 text-slate-400'
                    }`}
                  >
                    {effectiveLivePix.enabled ? 'Ativado' : 'Desativado'}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Modo de dimensão do Widget de Alerta"
                  className="inline-flex items-center rounded-lg bg-[#050811] p-0.5 border border-white/15"
                >
                  <button
                    type="button"
                    data-testid="livepix-size-mode-custom"
                    aria-pressed={effectiveLivePix.sizeMode === 'custom'}
                    onClick={() => onLivePixSettingsChange({ sizeMode: 'custom' })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      effectiveLivePix.sizeMode === 'custom'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Personalizado (Livre)
                  </button>
                  <button
                    type="button"
                    data-testid="livepix-size-mode-auto"
                    aria-pressed={effectiveLivePix.sizeMode !== 'custom'}
                    onClick={() => onLivePixSettingsChange({ sizeMode: 'auto' })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      effectiveLivePix.sizeMode !== 'custom'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Automático
                  </button>
                </div>
              </div>

              {/* Alert Widget embed link */}
              <div className="space-y-1.5">
                <label
                  htmlFor="livepix-widget-url-input"
                  className="block text-xs font-bold text-slate-300"
                >
                  Link do widget de alertas (incorporar no jogo — opcional)
                </label>
                <div className="relative flex items-center rounded-xl border border-white/15 bg-[#050811]/90 focus-within:border-emerald-400/70 focus-within:ring-2 focus-within:ring-emerald-500/30 transition-colors">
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
                      aria-label="Copiar link do widget de alerta"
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
                      aria-label={
                        showWidgetUrl ? 'Ocultar link do widget' : 'Mostrar link do widget'
                      }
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
                    <AlertCircle
                      className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{widgetUrlError}</span>
                  </div>
                )}
              </div>

              {/* Free Width & Height Controls for Alert Widget */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#0B1120]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="livepix-width-number"
                      className="text-xs font-bold text-slate-200"
                    >
                      Largura do Alerta (Width em px)
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="livepix-width-number"
                        data-testid="livepix-width-input"
                        type="number"
                        min={LIVEPIX_MIN_WIDGET_WIDTH}
                        max={LIVEPIX_MAX_WIDGET_WIDTH}
                        value={widthInputDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setWidthInputDraft(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_WIDTH) {
                            onLivePixSettingsChange({
                              sizeMode: 'custom',
                              widgetWidthPx: clampLivePixWidth(parsed),
                            });
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number(widthInputDraft);
                          const clamped = clampLivePixWidth(
                            Number.isFinite(parsed) ? parsed : effectiveLivePix.widgetWidthPx,
                            effectiveLivePix.widgetWidthPx,
                          );
                          setWidthInputDraft(String(clamped));
                          if (effectiveLivePix.sizeMode === 'custom') {
                            onLivePixSettingsChange({ widgetWidthPx: clamped });
                          }
                        }}
                        className="w-20 rounded-lg border border-white/15 bg-[#070B14] px-2 py-1 text-right font-mono text-xs font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                      />
                      <span className="text-[11px] font-mono text-slate-400">px</span>
                    </div>
                  </div>
                  <input
                    aria-label="Controle deslizante de largura do LivePix Alerta"
                    data-testid="livepix-width-slider"
                    type="range"
                    min={LIVEPIX_MIN_WIDGET_WIDTH}
                    max={1200}
                    step={2}
                    value={Math.min(1200, effectiveLivePix.widgetWidthPx)}
                    onChange={(e) => {
                      const nextW = clampLivePixWidth(Number(e.target.value));
                      setWidthInputDraft(String(nextW));
                      onLivePixSettingsChange({
                        sizeMode: 'custom',
                        widgetWidthPx: nextW,
                      });
                    }}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LIVEPIX_ALERT_WIDTH_PRESETS.map((presetW) => (
                      <button
                        key={presetW}
                        type="button"
                        data-testid={`livepix-width-preset-${presetW}`}
                        onClick={() => {
                          setWidthInputDraft(String(presetW));
                          onLivePixSettingsChange({
                            sizeMode: 'custom',
                            widgetWidthPx: presetW,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                          effectiveLivePix.sizeMode === 'custom' &&
                          effectiveLivePix.widgetWidthPx === presetW
                            ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                            : 'bg-[#070B14] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {presetW}px
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0B1120]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="livepix-height-number"
                      className="text-xs font-bold text-slate-200"
                    >
                      Altura do Alerta (Height em px)
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="livepix-height-number"
                        data-testid="livepix-height-input"
                        type="number"
                        min={LIVEPIX_MIN_WIDGET_HEIGHT}
                        max={LIVEPIX_MAX_WIDGET_HEIGHT}
                        value={heightInputDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setHeightInputDraft(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_HEIGHT) {
                            onLivePixSettingsChange({
                              sizeMode: 'custom',
                              widgetHeightPx: clampLivePixHeight(parsed),
                            });
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number(heightInputDraft);
                          const clamped = clampLivePixHeight(
                            Number.isFinite(parsed) ? parsed : effectiveLivePix.widgetHeightPx,
                            effectiveLivePix.widgetHeightPx,
                          );
                          setHeightInputDraft(String(clamped));
                          if (effectiveLivePix.sizeMode === 'custom') {
                            onLivePixSettingsChange({ widgetHeightPx: clamped });
                          }
                        }}
                        className="w-20 rounded-lg border border-white/15 bg-[#070B14] px-2 py-1 text-right font-mono text-xs font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                      />
                      <span className="text-[11px] font-mono text-slate-400">px</span>
                    </div>
                  </div>
                  <input
                    aria-label="Controle deslizante de altura do LivePix Alerta"
                    data-testid="livepix-height-slider"
                    type="range"
                    min={LIVEPIX_MIN_WIDGET_HEIGHT}
                    max={600}
                    step={2}
                    value={Math.min(600, effectiveLivePix.widgetHeightPx)}
                    onChange={(e) => {
                      const nextH = clampLivePixHeight(Number(e.target.value));
                      setHeightInputDraft(String(nextH));
                      onLivePixSettingsChange({
                        sizeMode: 'custom',
                        widgetHeightPx: nextH,
                      });
                    }}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[90, 120, 160, 240, 360].map((presetH) => (
                      <button
                        key={presetH}
                        type="button"
                        data-testid={`livepix-height-preset-${presetH}`}
                        onClick={() => {
                          setHeightInputDraft(String(presetH));
                          onLivePixSettingsChange({
                            sizeMode: 'custom',
                            widgetHeightPx: presetH,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                          effectiveLivePix.sizeMode === 'custom' &&
                          effectiveLivePix.widgetHeightPx === presetH
                            ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                            : 'bg-[#070B14] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {presetH}px
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Position Presets + Free X/Y Fine Controls for Alert Widget */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="livepix-position"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Alinhamento Rápido (Alerta)
                  </label>
                  <Select
                    id="livepix-position"
                    data-testid="livepix-position-select"
                    value={effectiveLivePix.alertPosition}
                    onChange={(e) =>
                      onLivePixSettingsChange({
                        alertPosition: e.target.value as LivePixAlertPosition,
                        posYPct: null,
                      })
                    }
                  >
                    <option value="top">Topo do jogo</option>
                    <option value="center">Centro do jogo</option>
                    <option value="bottom">Rodapé do jogo</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <label htmlFor="livepix-pos-x-slider">Posição Horizontal (X)</label>
                    <span className="font-mono text-emerald-300">
                      {effectiveLivePix.posXPct ?? 50}%
                    </span>
                  </div>
                  <input
                    id="livepix-pos-x-slider"
                    data-testid="livepix-pos-x-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={effectiveLivePix.posXPct ?? 50}
                    onChange={(e) =>
                      onLivePixSettingsChange({ posXPct: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <label htmlFor="livepix-pos-y-slider">Posição Vertical (Y)</label>
                    <span className="font-mono text-emerald-300">
                      {effectiveLivePix.posYPct === null || effectiveLivePix.posYPct === undefined
                        ? `Auto (${effectiveLivePix.alertPosition})`
                        : `${effectiveLivePix.posYPct}%`}
                    </span>
                  </div>
                  <input
                    id="livepix-pos-y-slider"
                    data-testid="livepix-pos-y-slider"
                    type="range"
                    min={4}
                    max={94}
                    step={1}
                    value={
                      effectiveLivePix.posYPct ??
                      (effectiveLivePix.alertPosition === 'top'
                        ? 10
                        : effectiveLivePix.alertPosition === 'center'
                          ? 50
                          : 86)
                    }
                    onChange={(e) =>
                      onLivePixSettingsChange({ posYPct: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* ================================================================= */}
            {/* WIDGET 2: WIDGET DE META LIVEPIX (OPCIONAL — LARGURA & POSIÇÃO)   */}
            {/* ================================================================= */}
            <div
              data-testid="livepix-goal-config-card"
              onClick={() => {
                if (selectedElement !== 'livepix-goal') setSelectedElement('livepix-goal');
              }}
              className={`rounded-2xl border p-4 space-y-4 transition-colors ${
                selectedElement === 'livepix-goal'
                  ? 'border-violet-400/55 bg-[#070B14]/95 ring-1 ring-violet-400/25'
                  : 'border-white/10 bg-[#070B14]/75'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-violet-300">
                    2. Widget de Meta LivePix (Opcional)
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                      effectiveLivePix.goalEnabled
                        ? 'bg-violet-500/15 border-violet-400/40 text-violet-200'
                        : 'bg-slate-800/80 border-white/10 text-slate-400'
                    }`}
                  >
                    {effectiveLivePix.goalEnabled ? 'Ativado' : 'Desativado'}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Modo de dimensão do Widget de Meta"
                  className="inline-flex items-center rounded-lg bg-[#050811] p-0.5 border border-white/15"
                >
                  <button
                    type="button"
                    data-testid="livepix-goal-size-mode-custom"
                    aria-pressed={effectiveLivePix.goalSizeMode === 'custom'}
                    onClick={() => onLivePixSettingsChange({ goalSizeMode: 'custom' })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      effectiveLivePix.goalSizeMode === 'custom'
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Personalizado (Livre)
                  </button>
                  <button
                    type="button"
                    data-testid="livepix-goal-size-mode-auto"
                    aria-pressed={effectiveLivePix.goalSizeMode !== 'custom'}
                    onClick={() => onLivePixSettingsChange({ goalSizeMode: 'auto' })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      effectiveLivePix.goalSizeMode !== 'custom'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Automático
                  </button>
                </div>
              </div>

              {/* Goal Widget embed link */}
              <div className="space-y-1.5">
                <label
                  htmlFor="livepix-goal-widget-url-input"
                  className="block text-xs font-bold text-slate-300"
                >
                  Link do widget de meta (incorporar no jogo — opcional)
                </label>
                <div className="relative flex items-center rounded-xl border border-white/15 bg-[#050811]/90 focus-within:border-violet-400/70 focus-within:ring-2 focus-within:ring-violet-500/30 transition-colors">
                  <input
                    id="livepix-goal-widget-url-input"
                    data-testid="livepix-goal-widget-url-input"
                    type={showGoalWidgetUrl || !goalWidgetUrlDraft ? 'text' : 'password'}
                    value={goalWidgetUrlDraft}
                    onChange={(e) => {
                      setGoalWidgetUrlDraft(e.target.value);
                      if (goalWidgetUrlError) setGoalWidgetUrlError(null);
                    }}
                    placeholder={LIVEPIX_GOAL_WIDGET_PLACEHOLDER}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[46px] bg-transparent pl-3.5 pr-24 py-2.5 font-mono text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                  <div className="absolute right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyGoalWidgetUrl()}
                      aria-label="Copiar link do widget de meta"
                      data-testid="livepix-goal-copy-link-btn"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {copiedGoalWidgetUrl ? (
                        <Check className="w-4 h-4 text-violet-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGoalWidgetUrl((prev) => !prev)}
                      aria-label={
                        showGoalWidgetUrl
                          ? 'Ocultar link do widget de meta'
                          : 'Mostrar link do widget de meta'
                      }
                      data-testid="livepix-goal-toggle-visibility-btn"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {showGoalWidgetUrl ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {goalWidgetUrlError && (
                  <div
                    role="alert"
                    data-testid="livepix-goal-url-error"
                    className="mt-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle
                      className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{goalWidgetUrlError}</span>
                  </div>
                )}
              </div>

              {/* Free Width & Height Controls for Goal Widget */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#0B1120]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="livepix-goal-width-number"
                      className="text-xs font-bold text-slate-200"
                    >
                      Largura da Meta (Width em px)
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="livepix-goal-width-number"
                        data-testid="livepix-goal-width-input"
                        type="number"
                        min={LIVEPIX_MIN_WIDGET_WIDTH}
                        max={LIVEPIX_MAX_WIDGET_WIDTH}
                        value={goalWidthInputDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setGoalWidthInputDraft(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_WIDTH) {
                            onLivePixSettingsChange({
                              goalSizeMode: 'custom',
                              goalWidthPx: clampLivePixWidth(parsed, LIVEPIX_DEFAULT_GOAL_WIDTH),
                            });
                          }
                        }}
                        onBlur={() => {
                          const fallbackW =
                            effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH;
                          const parsed = Number(goalWidthInputDraft);
                          const clamped = clampLivePixWidth(
                            Number.isFinite(parsed) ? parsed : fallbackW,
                            fallbackW,
                          );
                          setGoalWidthInputDraft(String(clamped));
                          if (effectiveLivePix.goalSizeMode === 'custom') {
                            onLivePixSettingsChange({ goalWidthPx: clamped });
                          }
                        }}
                        className="w-20 rounded-lg border border-white/15 bg-[#070B14] px-2 py-1 text-right font-mono text-xs font-bold text-violet-300 focus:border-violet-400 focus:outline-none"
                      />
                      <span className="text-[11px] font-mono text-slate-400">px</span>
                    </div>
                  </div>
                  <input
                    aria-label="Controle deslizante de largura do LivePix Meta"
                    data-testid="livepix-goal-width-slider"
                    type="range"
                    min={LIVEPIX_MIN_WIDGET_WIDTH}
                    max={1200}
                    step={2}
                    value={Math.min(
                      1200,
                      effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH,
                    )}
                    onChange={(e) => {
                      const nextW = clampLivePixWidth(
                        Number(e.target.value),
                        LIVEPIX_DEFAULT_GOAL_WIDTH,
                      );
                      setGoalWidthInputDraft(String(nextW));
                      onLivePixSettingsChange({
                        goalSizeMode: 'custom',
                        goalWidthPx: nextW,
                      });
                    }}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LIVEPIX_GOAL_WIDTH_PRESETS.map((presetW) => (
                      <button
                        key={presetW}
                        type="button"
                        data-testid={`livepix-goal-width-preset-${presetW}`}
                        onClick={() => {
                          setGoalWidthInputDraft(String(presetW));
                          onLivePixSettingsChange({
                            goalSizeMode: 'custom',
                            goalWidthPx: presetW,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                          effectiveLivePix.goalSizeMode === 'custom' &&
                          (effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH) === presetW
                            ? 'bg-violet-600/25 border-violet-400 text-violet-200'
                            : 'bg-[#070B14] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {presetW}px
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0B1120]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="livepix-goal-height-number"
                      className="text-xs font-bold text-slate-200"
                    >
                      Altura da Meta (Height em px)
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="livepix-goal-height-number"
                        data-testid="livepix-goal-height-input"
                        type="number"
                        min={LIVEPIX_MIN_WIDGET_HEIGHT}
                        max={LIVEPIX_MAX_WIDGET_HEIGHT}
                        value={goalHeightInputDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setGoalHeightInputDraft(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_HEIGHT) {
                            onLivePixSettingsChange({
                              goalSizeMode: 'custom',
                              goalHeightPx: clampLivePixHeight(parsed, LIVEPIX_DEFAULT_GOAL_HEIGHT),
                            });
                          }
                        }}
                        onBlur={() => {
                          const fallbackH =
                            effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT;
                          const parsed = Number(goalHeightInputDraft);
                          const clamped = clampLivePixHeight(
                            Number.isFinite(parsed) ? parsed : fallbackH,
                            fallbackH,
                          );
                          setGoalHeightInputDraft(String(clamped));
                          if (effectiveLivePix.goalSizeMode === 'custom') {
                            onLivePixSettingsChange({ goalHeightPx: clamped });
                          }
                        }}
                        className="w-20 rounded-lg border border-white/15 bg-[#070B14] px-2 py-1 text-right font-mono text-xs font-bold text-violet-300 focus:border-violet-400 focus:outline-none"
                      />
                      <span className="text-[11px] font-mono text-slate-400">px</span>
                    </div>
                  </div>
                  <input
                    aria-label="Controle deslizante de altura do LivePix Meta"
                    data-testid="livepix-goal-height-slider"
                    type="range"
                    min={LIVEPIX_MIN_WIDGET_HEIGHT}
                    max={600}
                    step={2}
                    value={Math.min(
                      600,
                      effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT,
                    )}
                    onChange={(e) => {
                      const nextH = clampLivePixHeight(
                        Number(e.target.value),
                        LIVEPIX_DEFAULT_GOAL_HEIGHT,
                      );
                      setGoalHeightInputDraft(String(nextH));
                      onLivePixSettingsChange({
                        goalSizeMode: 'custom',
                        goalHeightPx: nextH,
                      });
                    }}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[64, 90, 110, 140, 180].map((presetH) => (
                      <button
                        key={presetH}
                        type="button"
                        data-testid={`livepix-goal-height-preset-${presetH}`}
                        onClick={() => {
                          setGoalHeightInputDraft(String(presetH));
                          onLivePixSettingsChange({
                            goalSizeMode: 'custom',
                            goalHeightPx: presetH,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                          effectiveLivePix.goalSizeMode === 'custom' &&
                          (effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT) === presetH
                            ? 'bg-violet-600/25 border-violet-400 text-violet-200'
                            : 'bg-[#070B14] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {presetH}px
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Position Presets + Free X/Y Fine Controls for Goal Widget */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="livepix-goal-position"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Alinhamento Rápido (Meta)
                  </label>
                  <Select
                    id="livepix-goal-position"
                    data-testid="livepix-goal-position-select"
                    value={effectiveLivePix.goalPosition ?? 'bottom'}
                    onChange={(e) =>
                      onLivePixSettingsChange({
                        goalPosition: e.target.value as LivePixAlertPosition,
                        goalPosYPct: null,
                      })
                    }
                  >
                    <option value="top">Topo do jogo</option>
                    <option value="center">Centro do jogo</option>
                    <option value="bottom">Rodapé do jogo</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <label htmlFor="livepix-goal-pos-x-slider">Posição Horizontal (X)</label>
                    <span className="font-mono text-violet-300">
                      {effectiveLivePix.goalPosXPct ?? 50}%
                    </span>
                  </div>
                  <input
                    id="livepix-goal-pos-x-slider"
                    data-testid="livepix-goal-pos-x-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={effectiveLivePix.goalPosXPct ?? 50}
                    onChange={(e) =>
                      onLivePixSettingsChange({ goalPosXPct: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <label htmlFor="livepix-goal-pos-y-slider">Posição Vertical (Y)</label>
                    <span className="font-mono text-violet-300">
                      {effectiveLivePix.goalPosYPct === null ||
                      effectiveLivePix.goalPosYPct === undefined
                        ? `Auto (${effectiveLivePix.goalPosition ?? 'bottom'})`
                        : `${effectiveLivePix.goalPosYPct}%`}
                    </span>
                  </div>
                  <input
                    id="livepix-goal-pos-y-slider"
                    data-testid="livepix-goal-pos-y-slider"
                    type="range"
                    min={4}
                    max={94}
                    step={1}
                    value={
                      effectiveLivePix.goalPosYPct ??
                      ((effectiveLivePix.goalPosition ?? 'bottom') === 'top'
                        ? 10
                        : (effectiveLivePix.goalPosition ?? 'bottom') === 'center'
                          ? 50
                          : 86)
                    }
                    onChange={(e) =>
                      onLivePixSettingsChange({ goalPosYPct: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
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
                <span>Recarregar Widgets</span>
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

      {/* CONTEXTUAL PANEL FOR PUBLIC ADDRESS IN FOOTER */}
      {showPublicAddressPanel && (
        <SpotlightCard
          as="section"
          aria-label="Endereço LivePix no rodapé da tela"
          data-testid="live-config-public-address-section"
          className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
                <span>Endereço Público no Rodapé</span>
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Escolha se deseja exibir seu texto ou link público ao lado de{' '}
                <strong className="text-slate-200">leveluplive.com.br</strong> na barra inferior do jogo.
              </p>
            </div>
          </div>

          <ToggleRow
            id="live-config-public-address-toggle"
            label="Exibir endereço no rodapé da transmissão"
            description="Ao desativar, somente leveluplive.com.br permanece na barra inferior."
            checked={effectiveLivePix.showPublicAddress !== false}
            onChange={(checked) => onLivePixSettingsChange({ showPublicAddress: checked })}
            testId="live-config-public-address-toggle"
          />

          <div className="space-y-1.5">
            <label
              htmlFor="public-panel-address-input"
              className="block text-xs font-bold text-slate-200"
            >
              Texto ou endereço exibido na tela
            </label>
            <Input
              id="public-panel-address-input"
              data-testid="public-panel-address-input"
              type="text"
              value={publicUrlDraft}
              onChange={(e) => {
                const nextVal = e.target.value;
                setPublicUrlDraft(nextVal);
                if (publicUrlError) setPublicUrlError(null);
                const validated = validateLivePixPublicUrl(nextVal);
                if (validated.ok) {
                  onLivePixSettingsChange({ publicUrl: validated.url });
                }
              }}
              placeholder={LIVEPIX_PUBLIC_URL_PLACEHOLDER}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="emerald"
              size="sm"
              disabled={savingWidget}
              onClick={() => void handleSaveLivePixConfig()}
              data-testid="public-address-save-btn"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingWidget ? 'Salvando...' : 'Salvar Endereço'}</span>
            </Button>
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

          {/* Password Security & Rotation Form */}
          {!account.email.endsWith('@oauth.tiktok.local') && (
            <div
              data-testid="live-config-password-section"
              className="mt-4 pt-4 border-t border-white/10 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Segurança e Alteração de Senha</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Altere sua senha de acesso. Ao confirmar, sessões antigas em outros dispositivos
                    são revogadas automaticamente por segurança.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowChangePasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  {showChangePasswords ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{showChangePasswords ? 'Ocultar senhas' : 'Mostrar senhas'}</span>
                </button>
              </div>

              <form onSubmit={(e) => void handlePasswordChangeSubmit(e)} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="profile-current-password"
                      className="block text-xs font-semibold text-slate-300 mb-1"
                    >
                      Senha atual
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <Input
                        id="profile-current-password"
                        data-testid="profile-current-password-input"
                        type={showChangePasswords ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={currentPasswordDraft}
                        onChange={(e) => setCurrentPasswordDraft(e.target.value)}
                        placeholder="Sua senha atual"
                        className="h-10 pl-9 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-new-password"
                      className="block text-xs font-semibold text-slate-300 mb-1"
                    >
                      Nova senha (mín. 8 caracteres)
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <Input
                        id="profile-new-password"
                        data-testid="profile-new-password-input"
                        type={showChangePasswords ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPasswordDraft}
                        onChange={(e) => setNewPasswordDraft(e.target.value)}
                        placeholder="Letras e números"
                        className="h-10 pl-9 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-confirm-new-password"
                      className="block text-xs font-semibold text-slate-300 mb-1"
                    >
                      Confirmar nova senha
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <Input
                        id="profile-confirm-new-password"
                        data-testid="profile-confirm-new-password-input"
                        type={showChangePasswords ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmNewPasswordDraft}
                        onChange={(e) => setConfirmNewPasswordDraft(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="h-10 pl-9 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {newPasswordDraft.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#070B14]/80 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300">
                      Força da nova senha:{' '}
                      <strong
                        className={
                          newPasswordStrength.score >= 4
                            ? 'text-emerald-400'
                            : newPasswordStrength.score === 3
                              ? 'text-sky-400'
                              : newPasswordStrength.score === 2
                                ? 'text-amber-400'
                                : 'text-rose-400'
                        }
                      >
                        {newPasswordStrength.label}
                      </strong>
                    </span>
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      <span
                        className={
                          newPasswordStrength.hasMinLength ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {newPasswordStrength.hasMinLength ? '✓' : '•'} 8+ caracteres
                      </span>
                      <span
                        className={
                          newPasswordStrength.hasLetter ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {newPasswordStrength.hasLetter ? '✓' : '•'} Letras
                      </span>
                      <span
                        className={
                          newPasswordStrength.hasDigit ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {newPasswordStrength.hasDigit ? '✓' : '•'} Números
                      </span>
                    </div>
                  </div>
                )}

                {passwordChangeError && (
                  <div
                    role="alert"
                    data-testid="profile-password-error"
                    className="rounded-xl border border-rose-500/35 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200"
                  >
                    {passwordChangeError}
                  </div>
                )}

                {passwordChangeSuccess && (
                  <div
                    role="status"
                    data-testid="profile-password-success"
                    className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2 text-xs font-semibold text-emerald-200"
                  >
                    {passwordChangeSuccess}
                  </div>
                )}

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="emerald"
                    size="sm"
                    disabled={changingPassword}
                    data-testid="profile-change-password-submit-btn"
                  >
                    {changingPassword ? 'Atualizando senha...' : 'Atualizar Senha'}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </SpotlightCard>
      )}
    </div>
  );
}
