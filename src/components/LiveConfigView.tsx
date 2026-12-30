import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellOff,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  Globe,
  Headphones,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Pause,
  Pencil,
  QrCode,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  User,
  UserX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { WHATSAPP_SUPPORT_URL } from './GlobalChrome';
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
  LivePixWidgetKind,
} from '../types/livepix';
import type { LiveConnectionStatus } from '../types/tiktok';
import type { BroadcastFormatAspect } from '../utils/cameraHelpers';
import type { BroadcastPreviewFormatMode } from '../utils/deviceDisplayHelpers';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import {
  LIVEPIX_ALERT_WIDTH_PRESETS,
  LIVEPIX_BUTTON_URL_PLACEHOLDER,
  LIVEPIX_DEFAULT_GOAL_HEIGHT,
  LIVEPIX_DEFAULT_GOAL_WIDTH,
  LIVEPIX_DEFAULT_QR_HEIGHT,
  LIVEPIX_DEFAULT_QR_WIDTH,
  LIVEPIX_GOAL_WIDGET_PLACEHOLDER,
  LIVEPIX_GOAL_WIDTH_PRESETS,
  LIVEPIX_MAX_WIDGET_HEIGHT,
  LIVEPIX_MAX_WIDGET_WIDTH,
  LIVEPIX_MIN_WIDGET_HEIGHT,
  LIVEPIX_MIN_WIDGET_WIDTH,
  LIVEPIX_PUBLIC_URL_PLACEHOLDER,
  LIVEPIX_QR_WIDGET_PLACEHOLDER,
  LIVEPIX_QR_WIDTH_PRESETS,
  LIVEPIX_WIDGET_PLACEHOLDER,
  clampLivePixHeight,
  clampLivePixWidth,
  createDefaultLivePixSettings,
  formatLivePixDisplayAddress,
  resolveLivePixHref,
  sanitizeLivePixButtonUrl,
  sanitizeLivePixWidgetUrl,
  validateLivePixButtonUrl,
  validateLivePixPublicUrl,
  validateLivePixWidgetUrl,
} from '../utils/livepixHelpers';
import type { GlobalGiftConfigItem } from '../utils/globalGiftConfig';
import {
  createDefaultStudioGameLayout,
  type StudioGameLayoutSettings,
} from '../utils/gameLayoutHelpers';
import type { StudioElementId } from '../utils/studioEditorHelpers';
import { GlobalGiftConfigPanel } from './GlobalGiftConfigPanel';
import { GameLayoutStageEditor } from './studio/GameLayoutStageEditor';
import { StudioCameraConfigPanel } from './studio/StudioCameraConfigPanel';
import { SpotlightCard } from './ui/effects';
import { StatusPill, StudioPageHeader } from './ui/PageShell';
import { Button, Input } from './ui/primitives';

type ConfigSectionFilter = 'layout' | 'camera' | 'livepix' | 'gifts' | 'controls' | 'profile';

interface LiveConfigViewProps {
  authToken?: string | null;
  account: UserAccountPublic;
  status: LiveConnectionStatus;
  activeUsername: string;
  onOpenGamesHub: () => void;
  onOpenTutorial?: () => void;
  camera?: LiveCameraController;
  broadcastFormat: BroadcastFormatAspect;
  onBroadcastFormatChange: (format: BroadcastFormatAspect) => void;
  previewFormatMode: BroadcastPreviewFormatMode;
  onPreviewFormatModeChange: (mode: BroadcastPreviewFormatMode) => void;
  studioSceneGame?: AccountStudioSceneGame;
  onStudioSceneGameChange?: (scene: AccountStudioSceneGame) => void;
  studioShowGuides?: boolean;
  onStudioShowGuidesChange?: (show: boolean) => void;
  studioGameLayout?: StudioGameLayoutSettings;
  onStudioGameLayoutChange?: (next: StudioGameLayoutSettings) => void;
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
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090C15]/80 px-3.5 py-2.5 min-h-[56px]">
      <label htmlFor={id} className="min-w-0 flex-1 py-0.5 cursor-pointer select-none">
        <span className="block text-sm font-semibold text-white">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-slate-400 leading-snug">{description}</span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={() => onChange(!checked)}
        className="relative inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-center rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]"
      >
        <span
          className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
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
        </span>
      </button>
    </div>
  );
}

const POSITION_OPTIONS: Array<{ value: LivePixAlertPosition; label: string }> = [
  { value: 'top', label: 'Topo' },
  { value: 'center', label: 'Centro' },
  { value: 'bottom', label: 'Base' },
];

export function LiveConfigView({
  authToken,
  account,
  status,
  activeUsername,
  onOpenGamesHub,
  onOpenTutorial,
  camera,
  broadcastFormat,
  onBroadcastFormatChange,
  previewFormatMode,
  onPreviewFormatModeChange,
  studioSceneGame,
  onStudioSceneGameChange,
  studioShowGuides,
  onStudioShowGuidesChange,
  studioGameLayout,
  onStudioGameLayoutChange,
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
  const effectiveLivePix = livepixSettings ?? createDefaultLivePixSettings();
  const effectiveGameLayout = studioGameLayout ?? createDefaultStudioGameLayout();

  const [sectionFilter, setSectionFilter] = useState<ConfigSectionFilter>('layout');
  const [activeWidgetTab, setActiveWidgetTab] = useState<LivePixWidgetKind>(() => {
    if (effectiveLivePix.enabled) return 'alert';
    if (effectiveLivePix.goalEnabled) return 'goal';
    if (effectiveLivePix.qrEnabled) return 'qr';
    return 'alert';
  });
  const [selectedElement, setSelectedElement] = useState<StudioElementId | null>('livepix');
  const [showAdvancedSize, setShowAdvancedSize] = useState(false);
  const [showExtraOptions, setShowExtraOptions] = useState(false);

  const [savingAll, setSavingAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Account / Profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState(account.displayName);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // LivePix 3 widgets (Alerta, Meta, QR Code) + optional footer/link drafts
  const [widgetUrlDraft, setWidgetUrlDraft] = useState(() => effectiveLivePix.widgetUrl || '');
  const [goalWidgetUrlDraft, setGoalWidgetUrlDraft] = useState(
    () => effectiveLivePix.goalWidgetUrl || '',
  );
  const [qrWidgetUrlDraft, setQrWidgetUrlDraft] = useState(
    () => effectiveLivePix.qrWidgetUrl || '',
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
  const [qrWidthInputDraft, setQrWidthInputDraft] = useState(() =>
    String(effectiveLivePix.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH),
  );
  const [qrHeightInputDraft, setQrHeightInputDraft] = useState(() =>
    String(effectiveLivePix.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT),
  );

  const [showUrlMap, setShowUrlMap] = useState<Record<LivePixWidgetKind, boolean>>({
    alert: true,
    goal: true,
    qr: true,
  });
  const [copiedMap, setCopiedMap] = useState<Record<LivePixWidgetKind, boolean>>({
    alert: false,
    goal: false,
    qr: false,
  });

  const [widgetUrlError, setWidgetUrlError] = useState<string | null>(null);
  const [goalWidgetUrlError, setGoalWidgetUrlError] = useState<string | null>(null);
  const [qrWidgetUrlError, setQrWidgetUrlError] = useState<string | null>(null);
  const [publicUrlError, setPublicUrlError] = useState<string | null>(null);
  const [buttonUrlError, setButtonUrlError] = useState<string | null>(null);
  const [savingWidget, setSavingWidget] = useState(false);
  const [livePixSavedConfirmation, setLivePixSavedConfirmation] = useState<string | null>(null);

  useEffect(() => {
    setWidgetUrlDraft(effectiveLivePix.widgetUrl || '');
  }, [effectiveLivePix.widgetUrl]);

  useEffect(() => {
    setGoalWidgetUrlDraft(effectiveLivePix.goalWidgetUrl || '');
  }, [effectiveLivePix.goalWidgetUrl]);

  useEffect(() => {
    setQrWidgetUrlDraft(effectiveLivePix.qrWidgetUrl || '');
  }, [effectiveLivePix.qrWidgetUrl]);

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

  useEffect(() => {
    setQrWidthInputDraft(String(effectiveLivePix.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH));
  }, [effectiveLivePix.qrWidthPx]);

  useEffect(() => {
    setQrHeightInputDraft(String(effectiveLivePix.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT));
  }, [effectiveLivePix.qrHeightPx]);

  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);
  const availableSeconds = Math.max(0, account.timeWallet?.availableSeconds ?? 0);

  const enabledButtonsCount = [
    liveControlButtons.pauseResume.enabled,
    liveControlButtons.skipAlert.enabled,
  ].filter(Boolean).length;

  const activeWidgetsCount = [
    effectiveLivePix.enabled,
    effectiveLivePix.goalEnabled,
    effectiveLivePix.qrEnabled,
  ].filter(Boolean).length;

  const configuredButtonValue = sanitizeLivePixButtonUrl(effectiveLivePix.buttonUrl);
  const draftButtonValue = sanitizeLivePixButtonUrl(buttonUrlDraft);
  const effectiveButtonHref = resolveLivePixHref(draftButtonValue || configuredButtonValue);
  const formattedPublicAddress = formatLivePixDisplayAddress(effectiveLivePix.publicUrl, {
    hideCurrencySymbol: Boolean(effectiveLivePix.hideCurrencySymbol),
  });

  const handleSelectWidgetTab = (kind: LivePixWidgetKind) => {
    setActiveWidgetTab(kind);
    setSelectedElement(
      kind === 'qr' ? 'livepix-qr' : kind === 'goal' ? 'livepix-goal' : 'livepix',
    );
  };

  const handlePreviewSelectElement = (element: StudioElementId | null) => {
    setSelectedElement(element);
    if (element === 'livepix') {
      setActiveWidgetTab('alert');
    } else if (element === 'livepix-goal') {
      setActiveWidgetTab('goal');
    } else if (element === 'livepix-qr') {
      setActiveWidgetTab('qr');
    } else if (element === 'public-address') {
      setShowExtraOptions(true);
    } else if (element === 'controls') {
      setSectionFilter('controls');
    }
  };

  const handleCopyUrl = async (kind: LivePixWidgetKind) => {
    const candidate = (
      kind === 'qr'
        ? qrWidgetUrlDraft || effectiveLivePix.qrWidgetUrl || ''
        : kind === 'goal'
          ? goalWidgetUrlDraft || effectiveLivePix.goalWidgetUrl || ''
          : widgetUrlDraft || effectiveLivePix.widgetUrl || ''
    ).trim();
    const label = kind === 'qr' ? 'QR Code' : kind === 'goal' ? 'Meta' : 'Alerta';
    if (!candidate) {
      toast.info(`Cole o link do widget de ${label} antes de copiar.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(candidate);
      setCopiedMap((prev) => ({ ...prev, [kind]: true }));
      toast.success(`Link de ${label} copiado!`);
      window.setTimeout(() => {
        setCopiedMap((prev) => ({ ...prev, [kind]: false }));
      }, 2200);
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  const validateLivePixDrafts = ():
    | {
        ok: true;
        widgetUrl: string;
        goalWidgetUrl: string;
        qrWidgetUrl: string;
        publicUrl: string;
        buttonUrl: string;
      }
    | { ok: false } => {
    const checkedButton = validateLivePixButtonUrl(buttonUrlDraft);
    if (!checkedButton.ok) {
      setButtonUrlError(checkedButton.error);
      setShowExtraOptions(true);
      toast.error(checkedButton.error);
      return { ok: false };
    }
    const checkedWidget = validateLivePixWidgetUrl(widgetUrlDraft);
    if (!checkedWidget.ok) {
      setWidgetUrlError(checkedWidget.error);
      handleSelectWidgetTab('alert');
      toast.error(checkedWidget.error);
      return { ok: false };
    }
    const checkedGoalWidget = validateLivePixWidgetUrl(goalWidgetUrlDraft);
    if (!checkedGoalWidget.ok) {
      setGoalWidgetUrlError(checkedGoalWidget.error);
      handleSelectWidgetTab('goal');
      toast.error(checkedGoalWidget.error);
      return { ok: false };
    }
    const checkedQrWidget = validateLivePixWidgetUrl(qrWidgetUrlDraft);
    if (!checkedQrWidget.ok) {
      setQrWidgetUrlError(checkedQrWidget.error);
      handleSelectWidgetTab('qr');
      toast.error(checkedQrWidget.error);
      return { ok: false };
    }
    const checkedPublic = validateLivePixPublicUrl(publicUrlDraft);
    if (!checkedPublic.ok) {
      setPublicUrlError(checkedPublic.error);
      setShowExtraOptions(true);
      toast.error(checkedPublic.error);
      return { ok: false };
    }

    setButtonUrlError(null);
    setWidgetUrlError(null);
    setGoalWidgetUrlError(null);
    setQrWidgetUrlError(null);
    setPublicUrlError(null);

    return {
      ok: true,
      widgetUrl: checkedWidget.url,
      goalWidgetUrl: checkedGoalWidget.url,
      qrWidgetUrl: checkedQrWidget.url,
      publicUrl: checkedPublic.url,
      buttonUrl: checkedButton.url,
    };
  };

  const resolveCurrentDraftDimensions = () => {
    const parsedW = Number(widthInputDraft);
    const parsedH = Number(heightInputDraft);
    const parsedGoalW = Number(goalWidthInputDraft);
    const parsedGoalH = Number(goalHeightInputDraft);
    const parsedQrW = Number(qrWidthInputDraft);
    const parsedQrH = Number(qrHeightInputDraft);
    return {
      widgetWidthPx: Number.isFinite(parsedW)
        ? clampLivePixWidth(parsedW)
        : effectiveLivePix.widgetWidthPx,
      widgetHeightPx: Number.isFinite(parsedH)
        ? clampLivePixHeight(parsedH)
        : effectiveLivePix.widgetHeightPx,
      goalWidthPx: Number.isFinite(parsedGoalW)
        ? clampLivePixWidth(parsedGoalW)
        : (effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH),
      goalHeightPx: Number.isFinite(parsedGoalH)
        ? clampLivePixHeight(parsedGoalH)
        : (effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT),
      qrWidthPx: Number.isFinite(parsedQrW)
        ? clampLivePixWidth(parsedQrW)
        : (effectiveLivePix.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH),
      qrHeightPx: Number.isFinite(parsedQrH)
        ? clampLivePixHeight(parsedQrH)
        : (effectiveLivePix.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT),
    };
  };

  const buildNextLivePixPayload = (autoEnableNewlyAdded: boolean): LivePixUserSettings | null => {
    const validated = validateLivePixDrafts();
    if (!validated.ok) return null;

    setWidgetUrlDraft(validated.widgetUrl);
    setGoalWidgetUrlDraft(validated.goalWidgetUrl);
    setQrWidgetUrlDraft(validated.qrWidgetUrl);
    setPublicUrlDraft(validated.publicUrl);
    setButtonUrlDraft(validated.buttonUrl);

    const dims = resolveCurrentDraftDimensions();
    setWidthInputDraft(String(dims.widgetWidthPx));
    setHeightInputDraft(String(dims.widgetHeightPx));
    setGoalWidthInputDraft(String(dims.goalWidthPx));
    setGoalHeightInputDraft(String(dims.goalHeightPx));
    setQrWidthInputDraft(String(dims.qrWidthPx));
    setQrHeightInputDraft(String(dims.qrHeightPx));

    const nextEnabled = autoEnableNewlyAdded
      ? Boolean(effectiveLivePix.enabled) ||
        (!effectiveLivePix.widgetUrl && Boolean(validated.widgetUrl))
      : effectiveLivePix.enabled;

    const nextGoalEnabled = autoEnableNewlyAdded
      ? Boolean(effectiveLivePix.goalEnabled) ||
        (!effectiveLivePix.goalWidgetUrl && Boolean(validated.goalWidgetUrl))
      : Boolean(effectiveLivePix.goalEnabled);

    const nextQrEnabled = autoEnableNewlyAdded
      ? Boolean(effectiveLivePix.qrEnabled) ||
        (!effectiveLivePix.qrWidgetUrl && Boolean(validated.qrWidgetUrl))
      : Boolean(effectiveLivePix.qrEnabled);

    return {
      ...effectiveLivePix,
      enabled: nextEnabled,
      widgetUrl: validated.widgetUrl,
      widgetWidthPx: dims.widgetWidthPx,
      widgetHeightPx: dims.widgetHeightPx,
      goalEnabled: nextGoalEnabled,
      goalWidgetUrl: validated.goalWidgetUrl,
      goalWidthPx: dims.goalWidthPx,
      goalHeightPx: dims.goalHeightPx,
      qrEnabled: nextQrEnabled,
      qrWidgetUrl: validated.qrWidgetUrl,
      qrWidthPx: dims.qrWidthPx,
      qrHeightPx: dims.qrHeightPx,
      publicUrl: validated.publicUrl,
      buttonUrl: validated.buttonUrl,
    };
  };

  const handleSaveLivePixConfig = async (): Promise<boolean> => {
    const nextLivePix = buildNextLivePixPayload(true);
    if (!nextLivePix) return false;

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
        cameraEnabledByDefault: false,
      });
      if (ok) {
        setLivePixSavedConfirmation('Links e layout do LivePix salvos no seu perfil!');
        toast.success('Configurações do LivePix salvas!');
        window.setTimeout(() => setLivePixSavedConfirmation(null), 4000);
      } else {
        toast.error('Não foi possível salvar agora. Tente novamente.');
      }
      return ok;
    } finally {
      setSavingWidget(false);
    }
  };

  const handleManualSaveAll = async (): Promise<boolean> => {
    const nextLivePix = buildNextLivePixPayload(true);
    if (!nextLivePix) return false;

    onLivePixSettingsChange(nextLivePix);
    setSavingAll(true);
    setSavedNotice(null);
    try {
      const ok = await onSaveAllSettings({
        livepix: nextLivePix,
        liveControlButtons,
        broadcastFormat,
        previewFormatMode,
        studioGameLayout: effectiveGameLayout,
        ...(studioSceneGame ? { studioSceneGame } : {}),
        ...(typeof studioShowGuides === 'boolean' ? { studioShowGuides } : {}),
        cameraEnabledByDefault: false,
      });
      if (ok) {
        setSavedNotice('Todas as configurações foram salvas no seu perfil.');
        toast.success('Configurações salvas no seu perfil!');
        window.setTimeout(() => setSavedNotice(null), 4000);
      } else {
        toast.error('Não foi possível salvar agora. Tente novamente.');
      }
      return ok;
    } finally {
      setSavingAll(false);
    }
  };

  const handleReloadWidget = () => {
    onReloadLivePixWidget();
    toast.info('Widgets LivePix recarregados.');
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

  void authToken;

  // Unified descriptor for the currently selected LivePix widget (Alerta | Meta | QR Code)
  const widgetConfigs: Record<
    LivePixWidgetKind,
    {
      label: string;
      shortLabel: string;
      description: string;
      stepHint: string;
      accentText: string;
      accentBorder: string;
      accentBg: string;
      dotColor: string;
      enabled: boolean;
      onToggleEnabled: (next: boolean) => void;
      toggleId: string;
      toggleTestId: string;
      urlInputId: string;
      urlInputTestId: string;
      copyTestId: string;
      visibilityTestId: string;
      urlDraft: string;
      onUrlChange: (val: string) => void;
      urlError: string | null;
      placeholder: string;
      hasSavedUrl: boolean;
      sizeMode: 'auto' | 'custom';
      onSizeModeChange: (mode: 'auto' | 'custom') => void;
      widthInputTestId: string;
      heightInputTestId: string;
      widthDraft: string;
      heightDraft: string;
      widthPx: number;
      heightPx: number;
      onWidthChange: (val: string) => void;
      onHeightChange: (val: string) => void;
      onWidthPreset: (px: number) => void;
      widthPresets: readonly number[];
      position: LivePixAlertPosition;
      onPositionChange: (pos: LivePixAlertPosition) => void;
      posXPct: number;
      posYPct: number | null;
      onPosXChange: (x: number) => void;
      onPosYChange: (y: number | null) => void;
      onResetPosition: () => void;
      resetLabel: string;
    }
  > = {
    alert: {
      label: 'Alerta LivePix',
      shortLabel: 'Alerta',
      description: 'Mostra o aviso na tela quando alguém envia um LivePix.',
      stepHint: 'LivePix → Widgets → Alertas → copie o link do widget.',
      accentText: 'text-emerald-300',
      accentBorder: 'border-emerald-400/45',
      accentBg: 'bg-emerald-500/12',
      dotColor: 'bg-emerald-400',
      enabled: effectiveLivePix.enabled,
      onToggleEnabled: (checked) => {
        onLivePixSettingsChange({ enabled: checked });
        if (checked) setSelectedElement('livepix');
      },
      toggleId: 'live-config-livepix-enabled',
      toggleTestId: 'live-config-livepix-toggle',
      urlInputId: 'livepix-widget-url-input',
      urlInputTestId: 'livepix-widget-url-input',
      copyTestId: 'livepix-copy-link-btn',
      visibilityTestId: 'livepix-toggle-visibility-btn',
      urlDraft: widgetUrlDraft,
      onUrlChange: (val) => {
        setWidgetUrlDraft(val);
        if (widgetUrlError) setWidgetUrlError(null);
        const checked = validateLivePixWidgetUrl(val);
        if (checked.ok) {
          onLivePixSettingsChange({ widgetUrl: checked.url });
        }
      },
      urlError: widgetUrlError,
      placeholder: LIVEPIX_WIDGET_PLACEHOLDER,
      hasSavedUrl: Boolean(sanitizeLivePixWidgetUrl(effectiveLivePix.widgetUrl)),
      sizeMode: effectiveLivePix.sizeMode === 'custom' ? 'custom' : 'auto',
      onSizeModeChange: (mode) => onLivePixSettingsChange({ sizeMode: mode }),
      widthInputTestId: 'livepix-width-input',
      heightInputTestId: 'livepix-height-input',
      widthDraft: widthInputDraft,
      heightDraft: heightInputDraft,
      widthPx: effectiveLivePix.widgetWidthPx,
      heightPx: effectiveLivePix.widgetHeightPx,
      onWidthChange: (val) => {
        setWidthInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_WIDTH) {
          onLivePixSettingsChange({
            sizeMode: 'custom',
            widgetWidthPx: clampLivePixWidth(parsed),
          });
        }
      },
      onHeightChange: (val) => {
        setHeightInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_HEIGHT) {
          onLivePixSettingsChange({
            sizeMode: 'custom',
            widgetHeightPx: clampLivePixHeight(parsed),
          });
        }
      },
      onWidthPreset: (px) => {
        setWidthInputDraft(String(px));
        onLivePixSettingsChange({ sizeMode: 'custom', widgetWidthPx: px });
      },
      widthPresets: LIVEPIX_ALERT_WIDTH_PRESETS,
      position: effectiveLivePix.alertPosition,
      onPositionChange: (pos) =>
        onLivePixSettingsChange({ alertPosition: pos, posYPct: null }),
      posXPct: effectiveLivePix.posXPct ?? 50,
      posYPct: effectiveLivePix.posYPct ?? null,
      onPosXChange: (x) => onLivePixSettingsChange({ posXPct: x }),
      onPosYChange: (y) => onLivePixSettingsChange({ posYPct: y }),
      onResetPosition: () =>
        onLivePixSettingsChange({ alertPosition: 'top', posXPct: 50, posYPct: null }),
      resetLabel: 'Centralizar no topo',
    },
    goal: {
      label: 'Meta LivePix',
      shortLabel: 'Meta',
      description: 'Exibe sua barra de meta de arrecadação em tempo real.',
      stepHint: 'LivePix → Widgets → Meta → copie o link do widget.',
      accentText: 'text-violet-300',
      accentBorder: 'border-violet-400/45',
      accentBg: 'bg-violet-500/12',
      dotColor: 'bg-violet-400',
      enabled: Boolean(effectiveLivePix.goalEnabled),
      onToggleEnabled: (checked) => {
        onLivePixSettingsChange({ goalEnabled: checked });
        if (checked) setSelectedElement('livepix-goal');
      },
      toggleId: 'live-config-livepix-goal-enabled',
      toggleTestId: 'live-config-livepix-goal-toggle',
      urlInputId: 'livepix-goal-widget-url-input',
      urlInputTestId: 'livepix-goal-widget-url-input',
      copyTestId: 'livepix-goal-copy-link-btn',
      visibilityTestId: 'livepix-goal-toggle-visibility-btn',
      urlDraft: goalWidgetUrlDraft,
      onUrlChange: (val) => {
        setGoalWidgetUrlDraft(val);
        if (goalWidgetUrlError) setGoalWidgetUrlError(null);
        const checked = validateLivePixWidgetUrl(val);
        if (checked.ok) {
          onLivePixSettingsChange({ goalWidgetUrl: checked.url });
        }
      },
      urlError: goalWidgetUrlError,
      placeholder: LIVEPIX_GOAL_WIDGET_PLACEHOLDER,
      hasSavedUrl: Boolean(sanitizeLivePixWidgetUrl(effectiveLivePix.goalWidgetUrl)),
      sizeMode: effectiveLivePix.goalSizeMode === 'custom' ? 'custom' : 'auto',
      onSizeModeChange: (mode) => onLivePixSettingsChange({ goalSizeMode: mode }),
      widthInputTestId: 'livepix-goal-width-input',
      heightInputTestId: 'livepix-goal-height-input',
      widthDraft: goalWidthInputDraft,
      heightDraft: goalHeightInputDraft,
      widthPx: effectiveLivePix.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH,
      heightPx: effectiveLivePix.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT,
      onWidthChange: (val) => {
        setGoalWidthInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_WIDTH) {
          onLivePixSettingsChange({
            goalSizeMode: 'custom',
            goalWidthPx: clampLivePixWidth(parsed),
          });
        }
      },
      onHeightChange: (val) => {
        setGoalHeightInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_HEIGHT) {
          onLivePixSettingsChange({
            goalSizeMode: 'custom',
            goalHeightPx: clampLivePixHeight(parsed),
          });
        }
      },
      onWidthPreset: (px) => {
        setGoalWidthInputDraft(String(px));
        onLivePixSettingsChange({ goalSizeMode: 'custom', goalWidthPx: px });
      },
      widthPresets: LIVEPIX_GOAL_WIDTH_PRESETS,
      position: effectiveLivePix.goalPosition ?? 'bottom',
      onPositionChange: (pos) =>
        onLivePixSettingsChange({ goalPosition: pos, goalPosYPct: null }),
      posXPct: effectiveLivePix.goalPosXPct ?? 50,
      posYPct: effectiveLivePix.goalPosYPct ?? null,
      onPosXChange: (x) => onLivePixSettingsChange({ goalPosXPct: x }),
      onPosYChange: (y) => onLivePixSettingsChange({ goalPosYPct: y }),
      onResetPosition: () =>
        onLivePixSettingsChange({ goalPosition: 'bottom', goalPosXPct: 50, goalPosYPct: null }),
      resetLabel: 'Centralizar na base',
    },
    qr: {
      label: 'QR Code LivePix',
      shortLabel: 'QR Code',
      description: 'Mostra o QR Code na tela para o público escanear e enviar PIX.',
      stepHint: 'LivePix → Widgets → QR Code → copie o link do widget.',
      accentText: 'text-sky-300',
      accentBorder: 'border-sky-400/45',
      accentBg: 'bg-sky-500/12',
      dotColor: 'bg-sky-400',
      enabled: Boolean(effectiveLivePix.qrEnabled),
      onToggleEnabled: (checked) => {
        onLivePixSettingsChange({ qrEnabled: checked });
        if (checked) setSelectedElement('livepix-qr');
      },
      toggleId: 'live-config-livepix-qr-enabled',
      toggleTestId: 'live-config-livepix-qr-toggle',
      urlInputId: 'livepix-qr-widget-url-input',
      urlInputTestId: 'livepix-qr-widget-url-input',
      copyTestId: 'livepix-qr-copy-link-btn',
      visibilityTestId: 'livepix-qr-toggle-visibility-btn',
      urlDraft: qrWidgetUrlDraft,
      onUrlChange: (val) => {
        setQrWidgetUrlDraft(val);
        if (qrWidgetUrlError) setQrWidgetUrlError(null);
        const checked = validateLivePixWidgetUrl(val);
        if (checked.ok) {
          onLivePixSettingsChange({ qrWidgetUrl: checked.url });
        }
      },
      urlError: qrWidgetUrlError,
      placeholder: LIVEPIX_QR_WIDGET_PLACEHOLDER,
      hasSavedUrl: Boolean(sanitizeLivePixWidgetUrl(effectiveLivePix.qrWidgetUrl)),
      sizeMode: effectiveLivePix.qrSizeMode === 'custom' ? 'custom' : 'auto',
      onSizeModeChange: (mode) => onLivePixSettingsChange({ qrSizeMode: mode }),
      widthInputTestId: 'livepix-qr-width-input',
      heightInputTestId: 'livepix-qr-height-input',
      widthDraft: qrWidthInputDraft,
      heightDraft: qrHeightInputDraft,
      widthPx: effectiveLivePix.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH,
      heightPx: effectiveLivePix.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT,
      onWidthChange: (val) => {
        setQrWidthInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_WIDTH) {
          onLivePixSettingsChange({
            qrSizeMode: 'custom',
            qrWidthPx: clampLivePixWidth(parsed),
          });
        }
      },
      onHeightChange: (val) => {
        setQrHeightInputDraft(val);
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= LIVEPIX_MIN_WIDGET_HEIGHT) {
          onLivePixSettingsChange({
            qrSizeMode: 'custom',
            qrHeightPx: clampLivePixHeight(parsed),
          });
        }
      },
      onWidthPreset: (px) => {
        setQrWidthInputDraft(String(px));
        setQrHeightInputDraft(String(px));
        onLivePixSettingsChange({
          qrSizeMode: 'custom',
          qrWidthPx: px,
          qrHeightPx: px,
        });
      },
      widthPresets: LIVEPIX_QR_WIDTH_PRESETS,
      position: effectiveLivePix.qrPosition ?? 'bottom',
      onPositionChange: (pos) =>
        onLivePixSettingsChange({ qrPosition: pos, qrPosYPct: null }),
      posXPct: effectiveLivePix.qrPosXPct ?? 86,
      posYPct: effectiveLivePix.qrPosYPct ?? null,
      onPosXChange: (x) => onLivePixSettingsChange({ qrPosXPct: x }),
      onPosYChange: (y) => onLivePixSettingsChange({ qrPosYPct: y }),
      onResetPosition: () =>
        onLivePixSettingsChange({ qrPosition: 'bottom', qrPosXPct: 86, qrPosYPct: null }),
      resetLabel: 'Canto inferior direito',
    },
  };

  const activeWidget = widgetConfigs[activeWidgetTab];

  const navTabs: Array<{
    id: ConfigSectionFilter;
    label: string;
    subtitle: string;
    badge?: string;
    icon: typeof Zap;
  }> = [
    {
      id: 'layout',
      label: 'Layout da Tela',
      subtitle: 'Posicione livremente placares, rankings, câmera, presentes e LivePix na área de 90%.',
      badge: effectiveGameLayout.enabled ? 'Ativo' : undefined,
      icon: LayoutGrid,
    },
    {
      id: 'camera',
      label: 'Câmera',
      subtitle: 'Ative, teste o vídeo, escolha a lente e ajuste o espelhamento da sua câmera.',
      badge: camera?.enabled ? 'Ligada' : undefined,
      icon: Camera,
    },
    {
      id: 'livepix',
      label: 'LivePix',
      subtitle: 'Cole os links de Alerta, Meta e QR Code e configure a exibição do LivePix.',
      badge: `${activeWidgetsCount}/3`,
      icon: Zap,
    },
    {
      id: 'gifts',
      label: 'Presentes',
      subtitle: 'Defina os presentes padrão da plataforma (você também pode trocar direto no jogo).',
      icon: Gift,
    },
    {
      id: 'controls',
      label: 'Botões e Conexão',
      subtitle: 'Personalize os botões fixos no cabeçalho (5%) e a reconexão automática da live.',
      badge: enabledButtonsCount > 0 ? String(enabledButtonsCount) : undefined,
      icon: SlidersHorizontal,
    },
    {
      id: 'profile',
      label: 'Conta',
      subtitle: 'Gerencie seu nome, @ vinculado do TikTok e dados da conta.',
      icon: User,
    },
  ];

  const activeTabMeta = navTabs.find((t) => t.id === sectionFilter) ?? navTabs[0];

  return (
    <div
      data-testid="live-config-view"
      className="relative space-y-5 w-full min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"
    >
      <StudioPageHeader
        eyebrow="Personalização · Level Up Studio"
        title="Configurações do Studio"
        description={activeTabMeta.subtitle}
        statusBadge={
          <StatusPill tone={status === 'connected' ? 'live' : 'info'} showDot>
            <span className="font-mono tabular-nums">
              {status === 'connected' && activeUsername
                ? `Ao vivo · @${activeUsername}`
                : 'Live offline'}{' '}
              · {isAdmin ? '∞' : formatSecondsHMS(availableSeconds)}
            </span>
          </StatusPill>
        }
        onOpenTutorial={onOpenTutorial}
        tutorialLabel="Como configurar"
        actions={
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="live-config-open-game-btn"
              onClick={onOpenGamesHub}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
              <span>Ir para Jogos</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={savingAll}
              data-testid="live-config-save-btn"
              onClick={() => void handleManualSaveAll()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              {savingAll ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{savingAll ? 'Salvando...' : 'Salvar Tudo'}</span>
            </Button>
          </div>
        }
      />

      {savedNotice && (
        <div
          role="status"
          data-testid="live-config-saved-notice"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs font-semibold text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Standardized 6-Section Studio Navigation with Mobile Scroll Fade Cue */}
      <section
        aria-label="Seções do Level Up Studio"
        className="relative rounded-2xl border border-white/10 bg-[#121726] p-2.5 sm:p-3 overflow-hidden"
      >
        <div
          role="tablist"
          aria-label="Seções do Level Up Studio"
          data-testid="live-config-tabs-nav"
          className="flex overflow-x-auto no-scrollbar snap-x sm:flex-wrap items-center gap-1.5 pr-8 sm:pr-0"
        >
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = sectionFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`live-config-filter-${tab.id}`}
                onClick={() => setSectionFilter(tab.id)}
                className={`inline-flex items-center gap-2 min-h-[44px] shrink-0 snap-start px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all active:scale-[0.98] touch-manipulation cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#00D8FF]/15 border-[#00D8FF]/55 text-white'
                    : 'bg-[#090C15]/75 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#00D8FF]' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      active ? 'text-[#7CEBFF]' : 'text-slate-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none sm:hidden absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[#121726] to-transparent"
        />
      </section>

      {/* TAB 1: LAYOUT DA TELA (Posicionamento Livre 90% + Cabeçalho 5% + Logo Rodapé 5%) */}
      {sectionFilter === 'layout' && (
        <GameLayoutStageEditor
          layout={effectiveGameLayout}
          onChangeLayout={(next) => onStudioGameLayoutChange?.(next)}
          onSaveLayout={async (next) => {
            onStudioGameLayoutChange?.(next);
            const ok = await onSaveAllSettings({ studioGameLayout: next });
            if (ok) {
              toast.success('Layout da tela salvo e aplicado aos jogos!');
            } else {
              toast.error('Não foi possível salvar o layout agora.');
            }
          }}
          saving={savingAll}
          broadcastFormat={broadcastFormat}
          onBroadcastFormatChange={onBroadcastFormatChange}
          showGuides={studioShowGuides ?? true}
          onShowGuidesChange={(next) => onStudioShowGuidesChange?.(next)}
          liveControlButtons={liveControlButtons}
          livepixSettings={effectiveLivePix}
          camera={camera}
        />
      )}

      {/* TAB 2: CÂMERA */}
      {sectionFilter === 'camera' && (
        <StudioCameraConfigPanel
          camera={camera}
          studioGameLayout={effectiveGameLayout}
          onOpenLayoutEditor={() => setSectionFilter('layout')}
        />
      )}

      {/* TAB 3: LIVEPIX (LINKS & WIDGETS) */}
      {sectionFilter === 'livepix' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: Clean 3-Widget LivePix Manager */}
          <div className="xl:col-span-5 space-y-4 min-w-0">
            <SpotlightCard
              as="section"
              aria-label="Configurações dos widgets LivePix"
              data-testid="live-config-livepix-section"
              className="p-4 sm:p-5 border-white/10 bg-[#121726]/95 space-y-4"
            >
              {/* Card Header */}
              <div className="flex items-start sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-black text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Widgets do LivePix</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Escolha o widget abaixo, cole o link e posicione na prévia.
                  </p>
                </div>
                <a
                  href="https://livepix.gg"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="livepix-open-dashboard-btn"
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg border border-white/15 bg-[#090C15] text-xs sm:text-[11px] font-bold text-slate-300 hover:text-white hover:border-white/30 transition-colors shrink-0"
                >
                  <span>LivePix</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>

              {/* 3-Widget Selector Pills: Alerta | Meta | QR Code */}
              <div
                role="tablist"
                aria-label="Escolher widget LivePix"
                data-testid="studio-elements-list"
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    { kind: 'alert', label: 'Alerta', icon: Zap, rowId: 'livepix' },
                    { kind: 'goal', label: 'Meta', icon: Target, rowId: 'livepix-goal' },
                    { kind: 'qr', label: 'QR Code', icon: QrCode, rowId: 'livepix-qr' },
                  ] as const
                ).map((item) => {
                  const cfg = widgetConfigs[item.kind];
                  const Icon = item.icon;
                  const isActiveTab = activeWidgetTab === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      role="tab"
                      aria-selected={isActiveTab}
                      data-testid={`studio-element-row-${item.rowId}`}
                      onClick={() => handleSelectWidgetTab(item.kind)}
                      className={`flex flex-col items-start gap-1.5 min-h-[44px] rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                        isActiveTab
                          ? `${cfg.accentBorder} ${cfg.accentBg} shadow-sm`
                          : 'border-white/10 bg-[#090C15]/80 hover:border-white/25'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between gap-1">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${isActiveTab ? cfg.accentText : 'text-slate-400'}`}
                          aria-hidden="true"
                        />
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            cfg.enabled
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/5 text-slate-500'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              cfg.enabled ? cfg.dotColor : 'bg-slate-600'
                            }`}
                          />
                          {cfg.enabled ? 'Ativo' : 'Off'}
                        </span>
                      </div>
                      <div className="min-w-0 w-full">
                        <div className="text-xs font-extrabold text-white truncate">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {cfg.hasSavedUrl ? 'Link salvo' : 'Sem link'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Widget Focused Editor (ONLY 1 widget displayed at a time) */}
              <div
                role="tabpanel"
                aria-label={activeWidget.label}
                className="rounded-2xl border border-white/10 bg-[#0D1322] p-3.5 sm:p-4 space-y-3.5"
              >
                {/* 1. Enable Toggle */}
                <ToggleRow
                  id={activeWidget.toggleId}
                  testId={activeWidget.toggleTestId}
                  label={`Exibir ${activeWidget.label} na live`}
                  description={activeWidget.description}
                  checked={activeWidget.enabled}
                  onChange={activeWidget.onToggleEnabled}
                />

                {/* 2. Widget Embed URL Input */}
                <div className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label
                      htmlFor={activeWidget.urlInputId}
                      className="text-xs font-bold text-slate-200"
                    >
                      Link do Widget ({activeWidget.shortLabel})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={activeWidget.copyTestId}
                        onClick={() => void handleCopyUrl(activeWidgetTab)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] flex-1 sm:flex-initial px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg sm:rounded-md border border-white/10 bg-[#090C15] text-xs sm:text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                        title="Copiar link"
                      >
                        {copiedMap[activeWidgetTab] ? (
                          <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
                        )}
                        <span>{copiedMap[activeWidgetTab] ? 'Copiado' : 'Copiar'}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={activeWidget.visibilityTestId}
                        onClick={() =>
                          setShowUrlMap((prev) => ({
                            ...prev,
                            [activeWidgetTab]: !prev[activeWidgetTab],
                          }))
                        }
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] p-2 sm:p-1.5 rounded-lg sm:rounded-md border border-white/10 bg-[#090C15] text-slate-300 hover:text-white cursor-pointer"
                        aria-label={
                          showUrlMap[activeWidgetTab] ? 'Ocultar link' : 'Mostrar link'
                        }
                        title={showUrlMap[activeWidgetTab] ? 'Ocultar link' : 'Mostrar link'}
                      >
                        {showUrlMap[activeWidgetTab] ? (
                          <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Input
                    id={activeWidget.urlInputId}
                    data-testid={activeWidget.urlInputTestId}
                    type={showUrlMap[activeWidgetTab] ? 'url' : 'password'}
                    value={activeWidget.urlDraft}
                    onChange={(e) => activeWidget.onUrlChange(e.target.value)}
                    placeholder={activeWidget.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-[44px] sm:h-9 font-mono text-base sm:text-sm"
                  />

                  {activeWidget.urlError ? (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 text-xs font-semibold text-rose-300"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{activeWidget.urlError}</span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400">{activeWidget.stepHint}</p>
                  )}
                </div>

                {/* 3. Quick Size Mode + Quick Vertical Position */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold text-slate-300">Tamanho</span>
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#090C15] p-1 border border-white/10">
                      <button
                        type="button"
                        onClick={() => activeWidget.onSizeModeChange('auto')}
                        className={`min-h-[44px] sm:min-h-[34px] py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          activeWidget.sizeMode === 'auto'
                            ? 'bg-white/15 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Automático
                      </button>
                      <button
                        type="button"
                        onClick={() => activeWidget.onSizeModeChange('custom')}
                        className={`min-h-[44px] sm:min-h-[34px] py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          activeWidget.sizeMode === 'custom'
                            ? 'bg-white/15 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Personalizado
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold text-slate-300">
                      Posição rápida
                    </span>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#090C15] p-1 border border-white/10">
                      {POSITION_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => activeWidget.onPositionChange(opt.value)}
                          className={`min-h-[44px] sm:min-h-[34px] py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            activeWidget.posYPct === null && activeWidget.position === opt.value
                              ? 'bg-white/15 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 4. Collapsible Fine-Tuning (Width/Height px + X/Y sliders) */}
                <div className="border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    aria-expanded={showAdvancedSize}
                    onClick={() => setShowAdvancedSize((prev) => !prev)}
                    className="w-full min-h-[44px] sm:min-h-[34px] flex items-center justify-between gap-2 text-xs font-bold text-slate-300 hover:text-white py-2 sm:py-1 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      <span>Ajuste fino (px e posição X/Y)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                      <span>
                        {activeWidget.widthPx}×{activeWidget.heightPx}px
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          showAdvancedSize ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {showAdvancedSize && (
                    <div className="mt-3 space-y-3 rounded-xl border border-white/10 bg-[#090C15]/80 p-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label
                            htmlFor={activeWidget.widthInputTestId}
                            className="block text-[11px] font-semibold text-slate-300"
                          >
                            Largura (px)
                          </label>
                          <Input
                            id={activeWidget.widthInputTestId}
                            data-testid={activeWidget.widthInputTestId}
                            type="number"
                            inputMode="numeric"
                            min={LIVEPIX_MIN_WIDGET_WIDTH}
                            max={LIVEPIX_MAX_WIDGET_WIDTH}
                            value={activeWidget.widthDraft}
                            onChange={(e) => activeWidget.onWidthChange(e.target.value)}
                            className="min-h-[44px] sm:h-9 font-mono text-base sm:text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor={activeWidget.heightInputTestId}
                            className="block text-[11px] font-semibold text-slate-300"
                          >
                            Altura (px)
                          </label>
                          <Input
                            id={activeWidget.heightInputTestId}
                            data-testid={activeWidget.heightInputTestId}
                            type="number"
                            inputMode="numeric"
                            min={LIVEPIX_MIN_WIDGET_HEIGHT}
                            max={LIVEPIX_MAX_WIDGET_HEIGHT}
                            value={activeWidget.heightDraft}
                            onChange={(e) => activeWidget.onHeightChange(e.target.value)}
                            className="min-h-[44px] sm:h-9 font-mono text-base sm:text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Tamanhos rápidos
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeWidget.widthPresets.map((px) => (
                            <button
                              key={px}
                              type="button"
                              onClick={() => activeWidget.onWidthPreset(px)}
                              className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg sm:rounded-md border text-xs sm:text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                                activeWidget.sizeMode === 'custom' && activeWidget.widthPx === px
                                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                                  : 'border-white/10 bg-[#121726] text-slate-300 hover:text-white'
                              }`}
                            >
                              {px}px
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-300">
                            <span>Horizontal (X)</span>
                            <span className="font-mono font-bold tabular-nums">
                              {Math.round(activeWidget.posXPct)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(activeWidget.posXPct)}
                            onChange={(e) => activeWidget.onPosXChange(Number(e.target.value))}
                            className="w-full accent-cyan-400 cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-300">
                            <span>Vertical (Y)</span>
                            <span className="font-mono font-bold tabular-nums">
                              {activeWidget.posYPct === null
                                ? 'Auto'
                                : `${Math.round(activeWidget.posYPct)}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={
                              activeWidget.posYPct === null
                                ? activeWidget.position === 'top'
                                  ? 8
                                  : activeWidget.position === 'bottom'
                                    ? 92
                                    : 50
                                : Math.round(activeWidget.posYPct)
                            }
                            onChange={(e) => activeWidget.onPosYChange(Number(e.target.value))}
                            className="w-full accent-cyan-400 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={activeWidget.onResetPosition}
                          className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs sm:text-[11px] font-bold text-cyan-300 hover:text-cyan-200 hover:bg-cyan-500/10 cursor-pointer"
                        >
                          Restaurar posição ({activeWidget.resetLabel})
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {livePixSavedConfirmation && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3 py-2 text-xs font-semibold text-emerald-200"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>{livePixSavedConfirmation}</span>
                </div>
              )}

              {/* Save / Reload Footer */}
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="livepix-reload-widget-btn"
                  onClick={handleReloadWidget}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Recarregar</span>
                </Button>
                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  disabled={savingWidget}
                  data-testid="livepix-save-link-btn"
                  onClick={() => void handleSaveLivePixConfig()}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  {savingWidget ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{savingWidget ? 'Salvando...' : 'Salvar LivePix'}</span>
                </Button>
              </div>
            </SpotlightCard>

            {/* Collapsible Optional Extras: Hide R$, Footer Address, Optional Quick Link */}
            <SpotlightCard
              as="section"
              aria-label="Opções extras do LivePix"
              className="p-4 border-white/10 bg-[#121726]/95 space-y-3"
            >
              <button
                type="button"
                aria-expanded={showExtraOptions}
                data-testid="livepix-extra-options-toggle"
                onClick={() => setShowExtraOptions((prev) => !prev)}
                className="w-full min-h-[44px] sm:min-h-[34px] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Globe className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                    <span>Opções extras</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                    Ocultar símbolo R$, rodapé da tela e link rápido opcional
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {effectiveLivePix.hideCurrencySymbol && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                      R$ oculto
                    </span>
                  )}
                  {effectiveLivePix.showPublicAddress !== false && formattedPublicAddress && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-200">
                      Rodapé
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${
                      showExtraOptions ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </button>

              {showExtraOptions && (
                <div className="space-y-3.5 pt-2 border-t border-white/10">
                  {/* Ocultar R$ */}
                  <ToggleRow
                    id="live-config-livepix-hide-currency"
                    testId="live-config-livepix-hide-currency-toggle"
                    label="Ocultar símbolo R$ na live"
                    description="Remove R$, $ e € dos alertas, metas e rodapé (ex.: R$ 25,00 vira 25,00)."
                    checked={Boolean(effectiveLivePix.hideCurrencySymbol)}
                    onChange={(checked) =>
                      onLivePixSettingsChange({ hideCurrencySymbol: checked })
                    }
                  />

                  {/* Rodapé da tela */}
                  <div className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3 space-y-2.5">
                    <ToggleRow
                      id="live-config-public-address-toggle"
                      testId="live-config-public-address-toggle"
                      label="Mostrar endereço no rodapé"
                      description="Exibe seu link ou chave PIX ao lado de leveluplive.com.br."
                      checked={effectiveLivePix.showPublicAddress !== false}
                      onChange={(checked) =>
                        onLivePixSettingsChange({ showPublicAddress: checked })
                      }
                    />
                    {effectiveLivePix.showPublicAddress !== false && (
                      <div className="space-y-1">
                        <label
                          htmlFor="livepix-public-url-input"
                          className="block text-xs font-semibold text-slate-300"
                        >
                          Texto ou endereço no rodapé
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
                            const checked = validateLivePixPublicUrl(nextVal);
                            if (checked.ok) {
                              onLivePixSettingsChange({ publicUrl: checked.url });
                            }
                          }}
                          placeholder={LIVEPIX_PUBLIC_URL_PLACEHOLDER}
                          autoComplete="off"
                          spellCheck={false}
                          className="min-h-[44px] sm:h-9 font-mono text-base sm:text-xs"
                        />
                        {publicUrlError && (
                          <p role="alert" className="text-xs font-semibold text-rose-300">
                            {publicUrlError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Link rápido opcional */}
                  <div className="space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label
                        htmlFor="livepix-button-url-input"
                        className="text-xs font-semibold text-slate-300"
                      >
                        Link rápido da sua página LivePix (opcional)
                      </label>
                      {effectiveButtonHref && (
                        <a
                          href={effectiveButtonHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="livepix-open-configured-btn"
                          className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-xs sm:text-[11px] font-bold text-emerald-300 hover:text-emerald-200 shrink-0"
                        >
                          <span>Abrir</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <Input
                      id="livepix-button-url-input"
                      data-testid="livepix-button-url-input"
                      type="text"
                      value={buttonUrlDraft}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setButtonUrlDraft(nextVal);
                        if (buttonUrlError) setButtonUrlError(null);
                        const checked = validateLivePixButtonUrl(nextVal);
                        if (checked.ok) {
                          onLivePixSettingsChange({ buttonUrl: checked.url });
                        }
                      }}
                      placeholder={LIVEPIX_BUTTON_URL_PLACEHOLDER}
                      autoComplete="off"
                      spellCheck={false}
                      className="min-h-[44px] sm:h-9 font-mono text-base sm:text-xs"
                    />
                    {buttonUrlError && (
                      <p role="alert" className="text-xs font-semibold text-rose-300">
                        {buttonUrlError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </SpotlightCard>
          </div>

          {/* RIGHT COLUMN: Clean LivePix Status & Positioning Link (No duplicate stage editor) */}
          <div className="xl:col-span-7 min-w-0 space-y-4">
            <SpotlightCard
              as="section"
              aria-label="Resumo dos Widgets LivePix"
              className="p-4 sm:p-6 border-white/10 bg-[#121726]/95 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-white">
                    Resumo e Posição na Tela
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Configure os links do LivePix à esquerda e arraste Alerta, Meta e QR Code para
                    qualquer ponto da área de 90% na aba Layout da Tela.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  data-testid="livepix-go-to-layout-btn"
                  onClick={() => setSectionFilter('layout')}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Abrir Layout da Tela</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    { kind: 'alert', label: 'Alerta LivePix', icon: Zap },
                    { kind: 'goal', label: 'Meta LivePix', icon: Target },
                    { kind: 'qr', label: 'QR Code LivePix', icon: QrCode },
                  ] as const
                ).map((item) => {
                  const cfg = widgetConfigs[item.kind];
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.kind}
                      className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Icon className={`w-4 h-4 ${cfg.accentText}`} aria-hidden="true" />
                        <span
                          className={`text-[11px] font-semibold ${
                            cfg.enabled ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        >
                          {cfg.enabled ? 'Ativo' : 'Desativado'}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-white">{item.label}</p>
                      <p className="text-[11px] text-slate-400">
                        {cfg.hasSavedUrl
                          ? 'Link configurado e pronto para aparecer no jogo.'
                          : 'Cole a URL do widget à esquerda para ativar.'}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#090C15]/70 px-3.5 py-3 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  Todos os widgets respeitam automaticamente o cabeçalho fixo (5%) e o logo fixo no
                  rodapé (5%).
                </span>
                <button
                  type="button"
                  onClick={() => void handleManualSaveAll()}
                  disabled={savingAll}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:text-emerald-200 font-semibold cursor-pointer shrink-0 w-full sm:w-auto"
                >
                  {savingAll ? 'Salvando...' : 'Salvar configurações LivePix'}
                </button>
              </div>
            </SpotlightCard>
          </div>
        </div>
      )}

      {/* TAB 4: PRESENTES GLOBAIS */}
      {sectionFilter === 'gifts' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121726] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
            <span>
              Aqui você define os presentes padrão para todos os jogos. Se preferir trocar um
              presente durante uma partida, basta clicar diretamente no ícone do presente dentro da
              área do jogo.
            </span>
            <button
              type="button"
              onClick={() => setSectionFilter('layout')}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-lg border border-sky-400/25 bg-sky-500/10 shrink-0 text-sky-300 hover:text-sky-200 font-semibold cursor-pointer whitespace-nowrap w-full sm:w-auto"
            >
              Posicionar painel de presentes →
            </button>
          </div>
          <GlobalGiftConfigPanel
            authToken={authToken}
            configs={globalGiftConfigs ?? []}
            onChange={(next) => onGlobalGiftConfigsChange?.(next)}
            onSaveGlobal={async (next) => {
              onGlobalGiftConfigsChange?.(next);
              return onSaveAllSettings({ globalGiftConfigs: next });
            }}
          />
        </div>
      )}

      {/* TAB 3: BOTÕES DA LIVE & CONEXÃO */}
      {sectionFilter === 'controls' && (
        <SpotlightCard
          as="section"
          aria-label="Botões de controle durante a live"
          data-testid="live-config-controls-section"
          className="p-4 sm:p-6 border-white/10 bg-[#121726]/95 space-y-5"
        >
          <div>
            <h2 className="font-display text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
              <span>Botões de Controle durante a Live</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              Escolha quais botões aparecem no topo da tela do jogo ao lado de{' '}
              <strong className="text-slate-200">Voltar</strong>.
            </p>
          </div>

          <div className="space-y-3.5">
            {/* Pausar / Retomar */}
            <div className="rounded-2xl border border-white/10 bg-[#161D31] p-4 space-y-3">
              <ToggleRow
                id="live-control-pause-resume-toggle"
                label="Botão de pausar ou retomar"
                description="Pausa e retoma a partida sem perder o progresso."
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
                      <span>Texto ao pausar</span>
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
                      className="min-h-[44px] sm:h-9 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="live-control-resume-label"
                      className="block text-xs font-bold text-slate-300"
                    >
                      Texto ao retomar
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
                      className="min-h-[44px] sm:h-9 text-base sm:text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Pular Alerta */}
            <div className="rounded-2xl border border-white/10 bg-[#161D31] p-4 space-y-3">
              <ToggleRow
                id="live-control-skip-alert-toggle"
                label="Botão de pular alerta"
                description="Encerra o alerta atual mantendo os próximos na fila."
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
                      className="min-h-[44px] sm:h-9 text-base sm:text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Conexão */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <ToggleRow
                id="live-config-auto-reconnect"
                label="Reconexão automática"
                description="Reconecta automaticamente se a internet oscilar."
                checked={autoReconnect}
                onChange={onAutoReconnectChange}
                testId="live-config-auto-reconnect-toggle"
              />
              <ToggleRow
                id="live-config-process-initial"
                label="Sincronizar dados iniciais"
                description="Carrega os dados recentes da sala ao conectar."
                checked={processInitialData}
                onChange={onProcessInitialDataChange}
                testId="live-config-initial-data-toggle"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-white/10">
            <Button
              type="button"
              variant="emerald"
              size="sm"
              disabled={savingAll}
              data-testid="live-controls-save-btn"
              onClick={() => void handleManualSaveAll()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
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

      {/* TAB 4: CONTA E PERFIL */}
      {sectionFilter === 'profile' && (
        <SpotlightCard
          as="section"
          aria-label="Conta e Perfil do Usuário"
          data-testid="live-config-profile-section"
          className="p-4 sm:p-6 border-white/10 bg-[#121726]/95 space-y-5"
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
                · <strong className="text-white">{account.displayName}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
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
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Editar nome</span>
                </Button>
              )}

              {onDeleteAccount && !confirmDeleteAccount && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="live-config-delete-account-btn"
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] text-rose-300 border-rose-500/35 hover:bg-rose-500/15"
                >
                  <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Excluir conta</span>
                </Button>
              )}
            </div>
          </div>

          {onDeleteAccount && confirmDeleteAccount && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-3.5 sm:p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs sm:text-sm font-bold text-rose-200">
                    Tem certeza que deseja excluir sua conta?
                  </p>
                  <p className="text-xs text-rose-200/80 leading-relaxed">
                    Esta ação é permanente e removerá seus dados e configurações salvos.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deletingAccount}
                  data-testid="live-config-confirm-delete-account-btn"
                  onClick={() => void handleDeleteAccountConfirm()}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  {deletingAccount ? 'Excluindo...' : 'Confirmar exclusão'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDeleteAccount(false)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}

          {editingProfile && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-3 border-t border-white/10">
              <Input
                type="text"
                aria-label="Novo nome do perfil"
                data-testid="live-config-profile-name-input"
                maxLength={60}
                value={profileNameDraft}
                onChange={(e) => setProfileNameDraft(e.target.value)}
                className="min-h-[44px] sm:h-9 w-full sm:w-64 text-base sm:text-sm"
              />
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={savingProfile}
                  data-testid="live-config-save-profile-btn"
                  onClick={() => void handleSaveProfileName()}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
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
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
                >
                  Cancelar
                </Button>
              </div>
              {profileError && (
                <span className="text-xs font-medium text-rose-400">{profileError}</span>
              )}
            </div>
          )}

          <div
            data-testid="live-config-tiktok-identity"
            className="pt-4 border-t border-white/10 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                  <span>@ do TikTok Vinculado</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Após vincular o seu @ na barra da live, ele fica bloqueado para evitar erros e proteger sua conta.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{account.isAdmin ? 'Troca livre (ADM)' : 'Alteração via suporte'}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  @ Vinculado do TikTok
                </p>
                <p className="font-mono text-sm font-bold text-white truncate">
                  {account.tiktokUsername || account.tiktokBinding?.username
                    ? `@${account.tiktokUsername || account.tiktokBinding?.username}`
                    : 'Nenhum @ vinculado ainda'}
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {account.isAdmin ? (
                    'Conta ADM: você pode alterar o @ livremente na barra de conexão ou pela Auditoria ADM.'
                  ) : account.tiktokUsername || account.tiktokBinding?.username ? (
                    <>
                      Vinculação permanente. Para trocar o @,{' '}
                      <a
                        href={WHATSAPP_SUPPORT_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-amber-300 font-semibold underline hover:text-amber-200"
                      >
                        <Headphones className="w-3 h-3 inline shrink-0" aria-hidden="true" />
                        <span>entre em contato com o suporte</span>
                      </a>
                      .
                    </>
                  ) : (
                    'Abra qualquer jogo para informar e confirmar o seu @ pela primeira vez.'
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <KeyRound className="w-3 h-3 text-[#00D8FF]" aria-hidden="true" />
                  <span>TikTok open_id (Imutável)</span>
                </p>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-slate-200 truncate">
                    {account.tiktokOpenId || 'Conta legada (sem vínculo TikTok)'}
                  </p>
                  {account.tiktokOpenId && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(account.tiktokOpenId || '')
                          .then(() => toast.success('tiktok_open_id copiado!'))
                          .catch(() => toast.error('Não foi possível copiar.'));
                      }}
                      aria-label="Copiar tiktok_open_id"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg border border-white/15 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs sm:text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
                      <span>Copiar</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Identificador único usado para preservar suas horas mesmo se você trocar de @.
                </p>
              </div>
            </div>
          </div>
        </SpotlightCard>
      )}
    </div>
  );
}
