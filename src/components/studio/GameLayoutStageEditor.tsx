import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Eye,
  EyeOff,
  Gift,
  Grid2x2,
  Lock,
  Monitor,
  Move,
  QrCode,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { LiveCameraController } from '../../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../../types/account';
import type { LivePixUserSettings } from '../../types/livepix';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  FIXED_HEADER_HEIGHT_PCT,
  GAME_LAYOUT_ELEMENT_META,
  GAME_LAYOUT_ELEMENT_ORDER,
  GAME_LAYOUT_GAME_IDS,
  GAME_LAYOUT_GAME_LABELS,
  PLAYABLE_SAFE_BOTTOM_PCT,
  PLAYABLE_SAFE_TOP_PCT,
  applyQuickPresetToElement,
  computeDraggedGameElementRect,
  computeResizedGameElementRect,
  resetGameLayoutScope,
  resetSingleGameElement,
  resolveAllGameElementRects,
  updateGameElementRect,
  type GameLayoutAlignmentGuide,
  type GameLayoutElementId,
  type GameLayoutElementRect,
  type GameLayoutResizeHandle,
  type GameLayoutScope,
  type StudioGameLayoutSettings,
} from '../../utils/gameLayoutHelpers';
import { BRAND_LOGO_SRC, SITE_DOMAIN } from '../BrandMark';

interface GameLayoutStageEditorProps {
  layout: StudioGameLayoutSettings;
  onChangeLayout: (next: StudioGameLayoutSettings) => void;
  onSaveLayout: (next: StudioGameLayoutSettings) => Promise<void>;
  saving?: boolean;
  broadcastFormat: '9:16' | '16:9';
  onBroadcastFormatChange: (format: '9:16' | '16:9') => void;
  showGuides: boolean;
  onShowGuidesChange: (next: boolean) => void;
  liveControlButtons?: LiveControlButtonsSettings;
  livepixSettings?: LivePixUserSettings;
  camera?: LiveCameraController;
}

type DragSession =
  | {
      mode: 'move';
      elementId: GameLayoutElementId;
      startClientX: number;
      startClientY: number;
      stageWidth: number;
      stageHeight: number;
      startRect: GameLayoutElementRect;
    }
  | {
      mode: 'resize';
      elementId: GameLayoutElementId;
      handle: GameLayoutResizeHandle;
      startClientX: number;
      startClientY: number;
      stageWidth: number;
      stageHeight: number;
      startRect: GameLayoutElementRect;
    };

const RESIZE_HANDLES: Array<{
  id: GameLayoutResizeHandle;
  className: string;
  cursor: string;
}> = [
  { id: 'nw', className: '-top-1.5 -left-1.5 w-3 h-3', cursor: 'nwse-resize' },
  { id: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2 w-5 h-2.5', cursor: 'ns-resize' },
  { id: 'ne', className: '-top-1.5 -right-1.5 w-3 h-3', cursor: 'nesw-resize' },
  { id: 'e', className: 'top-1/2 -right-1.5 -translate-y-1/2 w-2.5 h-5', cursor: 'ew-resize' },
  { id: 'se', className: '-bottom-1.5 -right-1.5 w-3 h-3', cursor: 'nwse-resize' },
  { id: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2.5', cursor: 'ns-resize' },
  { id: 'sw', className: '-bottom-1.5 -left-1.5 w-3 h-3', cursor: 'nesw-resize' },
  { id: 'w', className: 'top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-5', cursor: 'ew-resize' },
];

function ElementIcon({ id, className }: { id: GameLayoutElementId; className?: string }) {
  switch (id) {
    case 'scoreboard':
      return <Zap className={className} aria-hidden="true" />;
    case 'ranking':
      return <Trophy className={className} aria-hidden="true" />;
    case 'camera':
      return <Camera className={className} aria-hidden="true" />;
    case 'gifts':
      return <Gift className={className} aria-hidden="true" />;
    case 'timer':
      return <Clock className={className} aria-hidden="true" />;
    case 'livepix-alert':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'livepix-goal':
      return <Grid2x2 className={className} aria-hidden="true" />;
    case 'livepix-qr':
      return <QrCode className={className} aria-hidden="true" />;
  }
}

export function GameLayoutStageEditor({
  layout,
  onChangeLayout,
  onSaveLayout,
  saving = false,
  broadcastFormat,
  onBroadcastFormatChange,
  showGuides,
  onShowGuidesChange,
  liveControlButtons,
  livepixSettings,
  camera,
}: GameLayoutStageEditorProps) {
  const [scope, setScope] = useState<GameLayoutScope>('global');
  const [selectedId, setSelectedId] = useState<GameLayoutElementId>('scoreboard');
  const [activeGuides, setActiveGuides] = useState<GameLayoutAlignmentGuide[]>([]);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoPreviewRef.current;
    if (!el) return;
    if (camera?.stream) {
      if (el.srcObject !== camera.stream) {
        el.srcObject = camera.stream;
      }
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [camera?.stream, selectedId]);

  const resolvedRects = useMemo(
    () => resolveAllGameElementRects(layout, scope),
    [layout, scope],
  );

  const selectedRect = resolvedRects[selectedId];
  const selectedMeta = GAME_LAYOUT_ELEMENT_META[selectedId];

  const commitPatch = useCallback(
    (
      elementId: GameLayoutElementId,
      patch: Partial<Omit<GameLayoutElementRect, 'id'>>,
      autoEnable = true,
    ) => {
      const next = updateGameElementRect(
        autoEnable ? { ...layoutRef.current, enabled: true } : layoutRef.current,
        scopeRef.current,
        elementId,
        patch,
      );
      onChangeLayout(next);
    },
    [onChangeLayout],
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      e.preventDefault();
      const deltaXPct = ((e.clientX - drag.startClientX) / Math.max(1, drag.stageWidth)) * 100;
      const deltaYPct = ((e.clientY - drag.startClientY) / Math.max(1, drag.stageHeight)) * 100;

      if (drag.mode === 'move') {
        const peers = Object.values(
          resolveAllGameElementRects(layoutRef.current, scopeRef.current),
        );
        const { rect, guides } = computeDraggedGameElementRect({
          startRect: drag.startRect,
          deltaXPct,
          deltaYPct,
          peerRects: peers,
        });
        setActiveGuides(guides);
        commitPatch(
          drag.elementId,
          { xPct: rect.xPct, yPct: rect.yPct },
          true,
        );
      } else {
        const rect = computeResizedGameElementRect({
          startRect: drag.startRect,
          handle: drag.handle,
          deltaXPct,
          deltaYPct,
        });
        setActiveGuides([]);
        commitPatch(
          drag.elementId,
          {
            xPct: rect.xPct,
            yPct: rect.yPct,
            widthPct: rect.widthPct,
            heightPct: rect.heightPct,
          },
          true,
        );
      }
    };

    const onPointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setActiveGuides([]);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [commitPatch]);

  const startMoveElement = (e: React.PointerEvent, elementId: GameLayoutElementId) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic events
    }
    const box = stageEl.getBoundingClientRect();
    setSelectedId(elementId);
    dragRef.current = {
      mode: 'move',
      elementId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      stageWidth: box.width,
      stageHeight: box.height,
      startRect: resolvedRects[elementId],
    };
  };

  const startResizeElement = (
    e: React.PointerEvent,
    elementId: GameLayoutElementId,
    handle: GameLayoutResizeHandle,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic events
    }
    const box = stageEl.getBoundingClientRect();
    setSelectedId(elementId);
    dragRef.current = {
      mode: 'resize',
      elementId,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      stageWidth: box.width,
      stageHeight: box.height,
      startRect: resolvedRects[elementId],
    };
  };

  const handleSave = async () => {
    await onSaveLayout(layout);
    setSaveSuccess(true);
    window.setTimeout(() => setSaveSuccess(false), 2400);
  };

  const hudElements = GAME_LAYOUT_ELEMENT_ORDER.filter(
    (id) => GAME_LAYOUT_ELEMENT_META[id].category !== 'livepix',
  );
  const livepixElements = GAME_LAYOUT_ELEMENT_ORDER.filter(
    (id) => GAME_LAYOUT_ELEMENT_META[id].category === 'livepix',
  );

  const isPortrait = broadcastFormat === '9:16';

  const renderElementPreviewContent = (id: GameLayoutElementId) => {
    switch (id) {
      case 'scoreboard':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-1 px-2 py-1">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-200 leading-none">
              <span>HERÓIS 62%</span>
              <span>38% VILÕES</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden flex">
              <div className="h-full w-[62%] bg-emerald-400" />
              <div className="h-full w-[38%] bg-rose-500" />
            </div>
          </div>
        );
      case 'ranking':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-0.5 px-2 py-1 text-[8.5px] font-mono text-slate-200 leading-tight">
            <div className="flex items-center justify-between text-amber-300 font-bold">
              <span>1º @criador_top</span>
              <span className="tabular-nums">2.4k</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>2º @viewer_vip</span>
              <span className="tabular-nums">1.8k</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>3º @fã_live</span>
              <span className="tabular-nums">920</span>
            </div>
          </div>
        );
      case 'camera':
        return camera?.stream ? (
          <video
            ref={videoPreviewRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${camera.mirrored ? 'scale-x-[-1]' : ''}`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-300 px-1 text-center">
            <Camera className="w-4 h-4 text-pink-400" aria-hidden="true" />
            <span className="text-[9px] font-semibold">Sua Câmera</span>
          </div>
        );
      case 'gifts':
        return (
          <div className="w-full h-full grid grid-cols-2 gap-1 p-1.5 text-[8.5px] font-mono">
            <div className="rounded bg-emerald-950/70 border border-emerald-500/35 px-1.5 py-0.5 flex items-center justify-between text-emerald-200">
              <span className="truncate">Rosa</span>
              <span className="font-bold">+12</span>
            </div>
            <div className="rounded bg-rose-950/70 border border-rose-500/35 px-1.5 py-0.5 flex items-center justify-between text-rose-200">
              <span className="truncate">TikTok</span>
              <span className="font-bold">-12</span>
            </div>
            <div className="rounded bg-emerald-950/70 border border-emerald-500/35 px-1.5 py-0.5 flex items-center justify-between text-emerald-200">
              <span className="truncate">Rosquinha</span>
              <span className="font-bold">+120</span>
            </div>
            <div className="rounded bg-rose-950/70 border border-rose-500/35 px-1.5 py-0.5 flex items-center justify-between text-rose-200">
              <span className="truncate">Perfume</span>
              <span className="font-bold">-120</span>
            </div>
          </div>
        );
      case 'timer':
        return (
          <div className="w-full h-full flex items-center justify-center gap-2 px-2 text-[10px] font-mono font-bold text-violet-200 tabular-nums">
            <Clock className="w-3 h-3 text-violet-300 shrink-0" aria-hidden="true" />
            <span>03:00 · R1</span>
          </div>
        );
      case 'livepix-alert':
        return (
          <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 px-2 text-center">
            <span className="text-[9px] font-bold text-emerald-300">LivePix Alerta</span>
            <span className="text-[8px] text-slate-300 truncate max-w-full">
              {livepixSettings?.enabled ? 'Ativo na live' : 'Configure na aba LivePix'}
            </span>
          </div>
        );
      case 'livepix-goal':
        return (
          <div className="w-full h-full flex flex-col justify-center gap-1 px-2">
            <div className="flex items-center justify-between text-[8.5px] font-semibold text-teal-200">
              <span>Meta LivePix</span>
              <span className="font-mono tabular-nums">65%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
              <div className="h-full w-[65%] bg-teal-400" />
            </div>
          </div>
        );
      case 'livepix-qr':
        return (
          <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-cyan-200">
            <QrCode className="w-5 h-5" aria-hidden="true" />
            <span className="text-[8px] font-semibold">QR LivePix</span>
          </div>
        );
    }
  };

  return (
    <div data-testid="studio-layout-editor" className="space-y-4">
      {/* Top Toolbar: Scope + Format + Activation + Guides */}
      <div className="rounded-2xl border border-white/10 bg-[#121726] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 w-full lg:w-auto">
          <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-xs text-slate-300 font-medium w-full sm:w-auto">
            <span className="whitespace-nowrap">Aplicar em:</span>
            <select
              data-testid="studio-layout-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as GameLayoutScope)}
              className="min-h-[44px] sm:h-9 w-full sm:w-auto rounded-lg border border-white/15 bg-[#090C15] px-2.5 text-base sm:text-xs font-semibold text-white focus:outline-none focus:border-sky-400 cursor-pointer"
            >
              <option value="global">{GAME_LAYOUT_GAME_LABELS.global}</option>
              {GAME_LAYOUT_GAME_IDS.map((g) => (
                <option key={g} value={g}>
                  {GAME_LAYOUT_GAME_LABELS[g]}
                </option>
              ))}
            </select>
          </label>

          <div
            role="group"
            aria-label="Formato da tela"
            className="grid grid-cols-2 sm:inline-flex items-center w-full sm:w-auto rounded-lg border border-white/10 bg-[#090C15] p-0.5"
          >
            <button
              type="button"
              data-testid="studio-layout-aspect-916"
              onClick={() => onBroadcastFormatChange('9:16')}
              className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                isPortrait
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>9:16 Vertical</span>
            </button>
            <button
              type="button"
              data-testid="studio-layout-aspect-169"
              onClick={() => onBroadcastFormatChange('16:9')}
              className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                !isPortrait
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>16:9 Horizontal</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            role="switch"
            aria-checked={layout.enabled}
            data-testid="studio-layout-enable-toggle"
            onClick={() => onChangeLayout({ ...layout, enabled: !layout.enabled })}
            className={`inline-flex items-center justify-center sm:justify-start gap-2 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              layout.enabled
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                : 'border-white/15 bg-[#090C15] text-slate-300 hover:text-white'
            }`}
          >
            <span
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                layout.enabled ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white block" />
            </span>
            <span>Layout livre nos jogos</span>
          </button>

          <button
            type="button"
            data-testid="studio-layout-guides-toggle"
            aria-pressed={showGuides}
            onClick={() => onShowGuidesChange(!showGuides)}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              showGuides
                ? 'border-sky-400/45 bg-sky-500/12 text-sky-200'
                : 'border-white/15 bg-[#090C15] text-slate-300 hover:text-white'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Guias 5% / 90% / 5%</span>
          </button>
        </div>
      </div>

      {/* Main 2-column Workspace: Interactive Canvas + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-4 items-start">
        {/* Interactive Broadcast Canvas Card */}
        <div className="rounded-2xl border border-white/10 bg-[#121726] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Arraste qualquer elemento para posicionar · puxe as bordas para redimensionar
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              Cabeçalho {FIXED_HEADER_HEIGHT_PCT}% · Área Livre 90% · Rodapé{' '}
              {FIXED_FOOTER_HEIGHT_PCT}%
            </span>
          </div>

          <div className="w-full flex justify-center py-1">
            <div
              ref={stageRef}
              data-testid="studio-layout-stage"
              className={`relative overflow-hidden rounded-xl border border-white/15 bg-[#070B16] select-none shadow-2xl ${
                isPortrait
                  ? 'w-full max-w-[296px] aspect-[9/16]'
                  : 'w-full max-w-[660px] aspect-[16/9]'
              }`}
            >
              {/* Subtle stage background grid */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)',
                  backgroundSize: '10% 10%',
                }}
              />

              {/* FIXED TOP 5% HEADER ZONE — LOCKED */}
              <div
                data-testid="studio-fixed-header-zone"
                data-fixed-pct={FIXED_HEADER_HEIGHT_PCT}
                style={{ height: `${FIXED_HEADER_HEIGHT_PCT}%` }}
                className="absolute inset-x-0 top-0 z-40 bg-[#0D1426]/95 border-b border-amber-400/55 px-2 flex items-center justify-between gap-1.5"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 text-[9px] font-bold text-white leading-none">
                    Voltar
                  </span>
                  {liveControlButtons?.pauseResume.enabled && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-bold text-emerald-200 leading-none truncate">
                      {liveControlButtons.pauseResume.label}
                    </span>
                  )}
                  {liveControlButtons?.skipAlert.enabled && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-bold text-sky-200 leading-none truncate">
                      {liveControlButtons.skipAlert.label}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-300 shrink-0">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  Botões fixos (5%)
                </span>
              </div>

              {/* PLAYABLE MIDDLE 90% ZONE SAFE GUIDES */}
              {showGuides && (
                <div
                  data-testid="studio-playable-zone"
                  aria-hidden="true"
                  style={{
                    top: `${PLAYABLE_SAFE_TOP_PCT}%`,
                    bottom: `${FIXED_FOOTER_HEIGHT_PCT}%`,
                  }}
                  className="pointer-events-none absolute inset-x-0 z-10 border-y border-dashed border-sky-400/35"
                >
                  <div className="absolute left-1/2 top-0 bottom-0 w-px border-l border-dashed border-white/10" />
                  <div className="absolute top-1/2 left-0 right-0 h-px border-t border-dashed border-white/10" />
                </div>
              )}

              {/* MAGNETIC ALIGNMENT GUIDES DURING DRAG */}
              {activeGuides.map((g, idx) =>
                g.axis === 'x' ? (
                  <div
                    key={`gx-${idx}`}
                    aria-hidden="true"
                    style={{ left: `${g.pct}%` }}
                    className="pointer-events-none absolute top-[5%] bottom-[5%] z-50 w-px bg-amber-400"
                  />
                ) : (
                  <div
                    key={`gy-${idx}`}
                    aria-hidden="true"
                    style={{ top: `${g.pct}%` }}
                    className="pointer-events-none absolute inset-x-0 z-50 h-px bg-amber-400"
                  />
                ),
              )}

              {/* DRAGGABLE & RESIZABLE ELEMENTS INSIDE 5%..95% */}
              {GAME_LAYOUT_ELEMENT_ORDER.map((id) => {
                const rect = resolvedRects[id];
                if (!rect.visible) return null;
                const meta = GAME_LAYOUT_ELEMENT_META[id];
                const isSelected = selectedId === id;

                return (
                  <div
                    key={id}
                    data-testid={`studio-element-${id}`}
                    data-x-pct={rect.xPct}
                    data-y-pct={rect.yPct}
                    data-width-pct={rect.widthPct}
                    data-height-pct={rect.heightPct}
                    onPointerDown={(e) => startMoveElement(e, id)}
                    style={{
                      left: `${rect.xPct}%`,
                      top: `${rect.yPct}%`,
                      width: `${rect.widthPct}%`,
                      height: `${rect.heightPct}%`,
                      zIndex: isSelected ? 38 : rect.zIndex,
                      borderColor: isSelected ? '#FFFFFF' : `${meta.accentHex}99`,
                      touchAction: 'none',
                    }}
                    className={`absolute rounded-lg border-2 bg-[#0F172A]/88 backdrop-blur-xs cursor-grab active:cursor-grabbing transition-shadow ${
                      isSelected
                        ? 'ring-2 ring-sky-400/70 shadow-[0_0_24px_rgba(56,189,248,0.28)]'
                        : 'hover:brightness-110'
                    }`}
                  >
                    {/* Element Label Strip */}
                    <div
                      style={{ backgroundColor: `${meta.accentHex}26` }}
                      className="flex items-center justify-between gap-1 px-1.5 py-0.5 border-b border-white/10 rounded-t-[6px]"
                    >
                      <span className="inline-flex items-center gap-1 text-[9px] font-bold text-white truncate">
                        <ElementIcon id={id} className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{meta.shortLabel}</span>
                      </span>
                      <Move className="w-2.5 h-2.5 text-slate-300 shrink-0" aria-hidden="true" />
                    </div>

                    {/* Visual Miniature Body */}
                    <div className="w-full h-[calc(100%-18px)] overflow-hidden">
                      {renderElementPreviewContent(id)}
                    </div>

                    {/* Resize Handles when Selected — 4 large corner handles on mobile/touch, all 8 on lg+ */}
                    {isSelected &&
                      RESIZE_HANDLES.map((h) => {
                        const isEdgeHandle = h.id.length === 1;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            aria-label={`Redimensionar ${meta.label} (${h.id})`}
                            data-testid={`studio-resize-${id}-${h.id}`}
                            onPointerDown={(e) => startResizeElement(e, id, h.id)}
                            style={{ cursor: h.cursor, touchAction: 'none' }}
                            className={`absolute ${h.className} ${
                              isEdgeHandle ? 'hidden lg:block' : 'w-4 h-4 lg:w-3 lg:h-3 after:-inset-3.5 lg:after:-inset-2.5'
                            } rounded-sm bg-white border border-slate-900 shadow-xs z-40 after:content-[''] after:absolute`}
                          />
                        );
                      })}
                  </div>
                );
              })}

              {/* FIXED BOTTOM 5% FOOTER ZONE — LOCKED BRAND LOGO */}
              <div
                data-testid="studio-fixed-footer-zone"
                data-fixed-pct={FIXED_FOOTER_HEIGHT_PCT}
                style={{ height: `${FIXED_FOOTER_HEIGHT_PCT}%` }}
                className="absolute inset-x-0 bottom-0 z-40 bg-[#0D1426]/95 border-t border-amber-400/55 px-2 flex items-center justify-between gap-1.5"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <img
                    src={BRAND_LOGO_SRC}
                    alt="Level Up Live"
                    width={16}
                    height={16}
                    className="w-4 h-4 rounded object-contain bg-[#090C15] p-0.5 border border-amber-400/50 shrink-0"
                  />
                  <span className="font-mono text-[10px] font-bold text-white truncate">
                    {SITE_DOMAIN}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-300 shrink-0">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  Logo fixo (5%)
                </span>
              </div>
            </div>
          </div>

          {/* Mobile compact horizontal scrollable element selector pill bar */}
          <div
            aria-label="Selecionar elemento para editar"
            className="lg:hidden flex overflow-x-auto no-scrollbar gap-1.5 -mx-1 px-1 py-0.5"
          >
            {GAME_LAYOUT_ELEMENT_ORDER.map((id) => {
              const meta = GAME_LAYOUT_ELEMENT_META[id];
              const rect = resolvedRects[id];
              const active = selectedId === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] shrink-0 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'border-sky-400/70 bg-sky-500/20 text-white'
                      : 'border-white/10 bg-[#090C15] text-slate-300 hover:text-white'
                  } ${!rect.visible ? 'opacity-55' : ''}`}
                >
                  <span
                    style={{ backgroundColor: meta.accentHex }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-400 text-center">
            Os botões no topo (5%) e o logo da marca no rodapé (5%) permanecem fixos em todos os
            jogos. Todos os demais elementos se movem livremente na área central (90%).
          </p>
        </div>

        {/* Right Sidebar: Element Layers + Selected Element Inspector */}
        <div className="flex flex-col gap-4">
          {/* Layer List (shown below inspector on mobile since mobile pill bar is directly below canvas) */}
          <div className="order-2 lg:order-1 rounded-2xl border border-white/10 bg-[#121726] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Elementos da Tela</h3>
              <span className="text-[11px] text-slate-400">Toque para editar</span>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-400">Jogo e Câmera</p>
              <div className="space-y-1.5 sm:space-y-1">
                {hudElements.map((id) => {
                  const meta = GAME_LAYOUT_ELEMENT_META[id];
                  const rect = resolvedRects[id];
                  const active = selectedId === id;
                  return (
                    <div
                      key={id}
                      className={`flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 transition-colors ${
                        active
                          ? 'border-sky-400/60 bg-sky-500/12'
                          : 'border-white/8 bg-[#0B1020] hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`studio-layer-${id}`}
                        onClick={() => setSelectedId(id)}
                        className="flex items-center gap-2 min-h-[44px] sm:min-h-[36px] min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          style={{ backgroundColor: meta.accentHex }}
                          className="w-2 h-2 rounded-full shrink-0"
                        />
                        <span className="text-xs font-semibold text-white truncate">
                          {meta.label}
                        </span>
                      </button>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                        {Math.round(rect.xPct)}%, {Math.round(rect.yPct)}%
                      </span>
                      <button
                        type="button"
                        data-testid={`studio-toggle-visible-${id}`}
                        aria-label={
                          rect.visible ? `Ocultar ${meta.label}` : `Mostrar ${meta.label}`
                        }
                        onClick={() => commitPatch(id, { visible: !rect.visible }, true)}
                        className={`min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors ${
                          rect.visible
                            ? 'text-slate-200 hover:bg-white/10'
                            : 'text-slate-500 hover:bg-white/10'
                        }`}
                      >
                        {rect.visible ? (
                          <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        ) : (
                          <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <p className="text-[11px] font-semibold text-slate-400">Widgets LivePix</p>
              <div className="space-y-1.5 sm:space-y-1">
                {livepixElements.map((id) => {
                  const meta = GAME_LAYOUT_ELEMENT_META[id];
                  const rect = resolvedRects[id];
                  const active = selectedId === id;
                  return (
                    <div
                      key={id}
                      className={`flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 transition-colors ${
                        active
                          ? 'border-emerald-400/60 bg-emerald-500/12'
                          : 'border-white/8 bg-[#0B1020] hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`studio-layer-${id}`}
                        onClick={() => setSelectedId(id)}
                        className="flex items-center gap-2 min-h-[44px] sm:min-h-[36px] min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          style={{ backgroundColor: meta.accentHex }}
                          className="w-2 h-2 rounded-full shrink-0"
                        />
                        <span className="text-xs font-semibold text-white truncate">
                          {meta.label}
                        </span>
                      </button>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                        {Math.round(rect.xPct)}%, {Math.round(rect.yPct)}%
                      </span>
                      <button
                        type="button"
                        data-testid={`studio-toggle-visible-${id}`}
                        aria-label={
                          rect.visible ? `Ocultar ${meta.label}` : `Mostrar ${meta.label}`
                        }
                        onClick={() => commitPatch(id, { visible: !rect.visible }, true)}
                        className={`min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors ${
                          rect.visible
                            ? 'text-slate-200 hover:bg-white/10'
                            : 'text-slate-500 hover:bg-white/10'
                        }`}
                      >
                        {rect.visible ? (
                          <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        ) : (
                          <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Selected Element Fine Controls */}
          <div
            data-testid="studio-element-inspector"
            className="order-1 lg:order-2 rounded-2xl border border-white/10 bg-[#121726] p-4 space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">{selectedMeta.label}</h3>
                <p className="text-xs text-slate-400 mt-0.5">{selectedMeta.description}</p>
              </div>
              <button
                type="button"
                data-testid="studio-reset-single-element-btn"
                onClick={() => onChangeLayout(resetSingleGameElement(layout, scope, selectedId))}
                title="Restaurar posição deste elemento"
                className="shrink-0 min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-1.5 rounded-lg border border-white/10 bg-[#090C15] text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Quick Snap Presets */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'top', label: 'Topo' },
                  { id: 'center', label: 'Centro' },
                  { id: 'bottom', label: 'Base' },
                  { id: 'left', label: 'Esquerda' },
                  { id: 'right', label: 'Direita' },
                  { id: 'full-width', label: 'Largura' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`studio-preset-${preset.id}`}
                  onClick={() => {
                    const nextRect = applyQuickPresetToElement(selectedRect, preset.id);
                    commitPatch(selectedId, nextRect, true);
                  }}
                  className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/10 bg-[#090C15] hover:border-sky-400/50 text-xs sm:text-[11px] font-semibold text-slate-200 cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Sliders with Tabular Readouts */}
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Posição Horizontal (X)</span>
                  <span className="font-mono tabular-nums text-white">{selectedRect.xPct}%</span>
                </div>
                <input
                  type="range"
                  data-testid="studio-slider-x"
                  min={0}
                  max={Math.max(0, Math.round((100 - selectedRect.widthPct) * 10) / 10)}
                  step={0.5}
                  value={selectedRect.xPct}
                  onChange={(e) => commitPatch(selectedId, { xPct: Number(e.target.value) }, true)}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Posição Vertical (Y · 5% a 95%)</span>
                  <span className="font-mono tabular-nums text-white">{selectedRect.yPct}%</span>
                </div>
                <input
                  type="range"
                  data-testid="studio-slider-y"
                  min={PLAYABLE_SAFE_TOP_PCT}
                  max={Math.max(
                    PLAYABLE_SAFE_TOP_PCT,
                    Math.round((PLAYABLE_SAFE_BOTTOM_PCT - selectedRect.heightPct) * 10) / 10,
                  )}
                  step={0.5}
                  value={selectedRect.yPct}
                  onChange={(e) => commitPatch(selectedId, { yPct: Number(e.target.value) }, true)}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Largura</span>
                  <span className="font-mono tabular-nums text-white">
                    {selectedRect.widthPct}%
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="studio-slider-width"
                  min={selectedMeta.minWidthPct}
                  max={selectedMeta.maxWidthPct}
                  step={1}
                  value={selectedRect.widthPct}
                  onChange={(e) =>
                    commitPatch(selectedId, { widthPct: Number(e.target.value) }, true)
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Altura</span>
                  <span className="font-mono tabular-nums text-white">
                    {selectedRect.heightPct}%
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="studio-slider-height"
                  min={selectedMeta.minHeightPct}
                  max={selectedMeta.maxHeightPct}
                  step={0.5}
                  value={selectedRect.heightPct}
                  onChange={(e) =>
                    commitPatch(selectedId, { heightPct: Number(e.target.value) }, true)
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            {/* Save & Reset Actions */}
            <div className="pt-2 border-t border-white/10 flex items-center gap-2">
              <button
                type="button"
                data-testid="studio-reset-scope-btn"
                onClick={() => onChangeLayout(resetGameLayoutScope(layout, scope))}
                className="flex-1 min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-[#090C15] hover:bg-white/5 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Restaurar
              </button>
              <button
                type="button"
                data-testid="studio-save-layout-btn"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex-1 min-h-[44px] sm:min-h-[36px] rounded-lg bg-[#FF1E56] hover:bg-[#E01447] disabled:opacity-60 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {saveSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Salvo
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    {saving ? 'Salvando...' : 'Salvar Layout'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
