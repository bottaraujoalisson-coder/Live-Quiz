import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Gamepad2,
  Hammer,
  Handshake,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Trophy,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import { BrandMark, BRAND_LOGO_SRC, BRAND_NAME } from './BrandMark';
import { WHATSAPP_SUPPORT_URL } from './GlobalChrome';

export type AppTab =
  | 'games'
  | 'battle-tiktok'
  | 'community-tower'
  | 'farm-fury'
  | 'ranking-arena'
  | 'ranking'
  | 'tower'
  | 'live-config'
  | 'credits'
  | 'partnership'
  | 'partner-panel'
  | 'admin-games'
  | 'admin';

const MOBILE_TAB_LABELS: Record<AppTab, string> = {
  games: 'Jogos',
  'battle-tiktok': 'Batle Tik Tok',
  'community-tower': 'Torre da Comunidade',
  'farm-fury': 'Fúria na Granja',
  'ranking-arena': 'Arena dos Rankings',
  ranking: 'Quiz Interativo',
  tower: 'Torre Espiral 3D',
  'live-config': 'Level Up Studio',
  credits: 'Horas e Créditos',
  partnership: 'Seja Parceiro',
  'partner-panel': 'Painel de Parceiro',
  'admin-games': 'Jogos ADM',
  admin: 'Auditoria ADM',
};

const GAME_SUBTABS = new Set<AppTab>([
  'battle-tiktok',
  'community-tower',
  'farm-fury',
  'ranking-arena',
  'ranking',
  'tower',
  'admin-games',
]);

interface SidebarNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenTutorial?: () => void;
  accountDisplayName?: string;
  isAdmin?: boolean;
  isPartner?: boolean;
  activeUsername: string;
  connectionStatus: LiveConnectionStatus;
  availableSeconds?: number;
  onLogout?: () => void;
  hidden?: boolean;
}

interface NavSubItem {
  id: AppTab;
  label: string;
  icon: ReactNode;
}

interface NavGroupConfig {
  id: 'jogos';
  label: string;
  icon: ReactNode;
  items: NavSubItem[];
}

const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: 'jogos',
    label: 'Jogos',
    icon: <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    items: [
      {
        id: 'games',
        label: 'Todos os Jogos',
        icon: <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'battle-tiktok',
        label: 'Batle Tik Tok',
        icon: <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'community-tower',
        label: 'Torre da Comunidade',
        icon: <Hammer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'farm-fury',
        label: 'Fúria na Granja',
        icon: <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'tower',
        label: 'Torre Espiral',
        icon: <Boxes className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
    ],
  },
];

export function SidebarNav({
  activeTab,
  onTabChange,
  onOpenTutorial,
  accountDisplayName,
  isAdmin = false,
  isPartner = false,
  activeUsername,
  connectionStatus,
  availableSeconds = 0,
  onLogout,
  hidden = false,
}: SidebarNavProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    jogos: true,
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen]);

  if (hidden) {
    return null;
  }

  const isInsideGame = GAME_SUBTABS.has(activeTab);
  const isGamesSectionActive = activeTab === 'games' || isInsideGame;
  const currentTabTitle = MOBILE_TAB_LABELS[activeTab] || BRAND_NAME;

  const toggleGroup = (groupId: string) => {
    if (collapsed) {
      setCollapsed(false);
      setOpenGroups((prev) => ({ ...prev, [groupId]: true }));
      return;
    }
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSelectTab = (tab: AppTab) => {
    onTabChange(tab);
    setMobileOpen(false);
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const isSlim = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full bg-[#121726] border-r border-white/10 text-slate-100 select-none">
        {/* Brand + Collapse Toggle (Logo top-left — Jakob's Law) */}
        <div
          className={`h-16 flex items-center border-b border-white/10 px-3 shrink-0 ${
            isSlim ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isSlim && (
            <button
              type="button"
              onClick={() => handleSelectTab('games')}
              className="flex items-center min-h-[44px] min-w-0 text-left cursor-pointer group touch-manipulation"
            >
              <BrandMark size="sm" tone="dark" subtitle="Estúdio de Jogos" />
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu lateral"
              className="w-11 h-11 rounded-xl border border-white/15 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer active:scale-[0.96] touch-manipulation"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-collapse-btn"
              onClick={() => setCollapsed((prev) => !prev)}
              title={isSlim ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-label={isSlim ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-expanded={!isSlim}
              className="w-9 h-9 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors shrink-0"
            >
              {isSlim ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Menus & Sub-Menus — Standard Icons ALWAYS with Labels (Jakob's Law) */}
        <nav
          aria-label="Navegação lateral do estúdio"
          className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-4 space-y-2"
        >
          {NAV_GROUPS.map((group) => {
            const isGroupExpanded = Boolean(openGroups[group.id]);
            const hasActiveChild = group.items.some((item) => item.id === activeTab);

            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  data-testid={`sidebar-group-${group.id}`}
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isSlim && isGroupExpanded}
                  title={isSlim ? group.label : undefined}
                  className={`w-full flex items-center rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation ${
                    isSlim
                      ? 'flex-col justify-center gap-1 px-1 py-2'
                      : 'justify-between min-h-[44px] lg:min-h-0 px-3 py-2.5 lg:py-2'
                  } ${
                    hasActiveChild
                      ? 'text-white bg-white/[0.06]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className={`flex items-center min-w-0 ${isSlim ? 'flex-col gap-1' : 'gap-2.5'}`}>
                    <span className={hasActiveChild ? 'text-[#00D8FF]' : 'text-slate-500'}>
                      {group.icon}
                    </span>
                    <span className={isSlim ? 'text-[9px] font-bold tracking-normal normal-case' : 'truncate'}>
                      {group.label}
                    </span>
                  </span>
                  {!isSlim &&
                    (isGroupExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ))}
                </button>

                {!isSlim && isGroupExpanded && (
                  <div
                    data-testid={`sidebar-submenu-${group.id}`}
                    className="ml-3 pl-2.5 border-l border-white/10 space-y-0.5"
                  >
                    {group.items.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`sidebar-item-${item.id}`}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => handleSelectTab(item.id)}
                          className={`w-full flex items-center gap-2.5 min-h-[44px] lg:min-h-0 px-2.5 py-2.5 lg:py-2 rounded-lg text-sm transition-colors cursor-pointer active:scale-[0.98] touch-manipulation ${
                            isActive
                              ? 'bg-[#FF1E56] text-white font-semibold shadow-sm shadow-[#FF1E56]/30'
                              : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
                          }`}
                        >
                          <span className={isActive ? 'text-white' : 'text-slate-400'}>
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {isSlim && (
                  <div className="space-y-1 pt-0.5">
                    {group.items.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`sidebar-item-${item.id}`}
                          aria-current={isActive ? 'page' : undefined}
                          title={item.label}
                          aria-label={item.label}
                          onClick={() => handleSelectTab(item.id)}
                          className={`w-full flex flex-col items-center justify-center gap-0.5 px-1 py-2 rounded-lg transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#FF1E56] text-white shadow-sm shadow-[#FF1E56]/30'
                              : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          {item.icon}
                          <span className="text-[9px] font-semibold leading-tight truncate max-w-full">
                            {item.label.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Level Up Studio, Horas e Créditos, Seja Parceiro & Auditoria ADM */}
          <div className="pt-2 border-t border-white/10 space-y-1">
            <button
              type="button"
              data-testid="sidebar-item-live-config"
              aria-current={activeTab === 'live-config' ? 'page' : undefined}
              title={isSlim ? 'Configurações do Studio' : undefined}
              aria-label="Configurações do Studio"
              onClick={() => handleSelectTab('live-config')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
              } ${
                activeTab === 'live-config'
                  ? 'bg-[#FF1E56] text-white font-semibold shadow-sm shadow-[#FF1E56]/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <Settings
                className={`w-4 h-4 shrink-0 ${activeTab === 'live-config' ? 'text-white' : 'text-[#00D8FF]'}`}
                aria-hidden="true"
              />
              <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                {isSlim ? 'Config.' : 'Configurações Studio'}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-item-credits"
              aria-current={activeTab === 'credits' ? 'page' : undefined}
              title={isSlim ? 'Horas e Créditos' : undefined}
              aria-label="Horas e Créditos"
              onClick={() => handleSelectTab('credits')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
              } ${
                activeTab === 'credits'
                  ? 'bg-[#FF1E56] text-white font-semibold shadow-sm shadow-[#FF1E56]/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <Wallet
                className={`w-4 h-4 shrink-0 ${activeTab === 'credits' ? 'text-white' : 'text-[#00D8FF]'}`}
                aria-hidden="true"
              />
              <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                {isSlim ? 'Horas' : 'Horas e Créditos'}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-item-partnership"
              aria-current={activeTab === 'partnership' ? 'page' : undefined}
              title={isSlim ? 'Seja Parceiro' : undefined}
              aria-label="Seja Parceiro"
              onClick={() => handleSelectTab('partnership')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
              } ${
                activeTab === 'partnership'
                  ? 'bg-[#FF1E56] text-white font-semibold shadow-sm shadow-[#FF1E56]/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <Handshake
                className={`w-4 h-4 shrink-0 ${activeTab === 'partnership' ? 'text-white' : 'text-[#00D8FF]'}`}
                aria-hidden="true"
              />
              <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                {isSlim ? 'Parceiro' : 'Seja Parceiro'}
              </span>
            </button>

            {onOpenTutorial && (
              <button
                type="button"
                data-testid="sidebar-item-tutorial"
                title={isSlim ? 'Tutoriais e Ajuda' : undefined}
                aria-label="Tutoriais e Ajuda"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenTutorial();
                }}
                className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation border border-[#00D8FF]/25 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/18 text-[#7CEBFF] font-semibold ${
                  isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                  {isSlim ? 'Ajuda' : 'Tutoriais e Ajuda'}
                </span>
              </button>
            )}

            {isPartner && (
              <button
                type="button"
                data-testid="sidebar-item-partner-panel"
                aria-current={activeTab === 'partner-panel' ? 'page' : undefined}
                title={isSlim ? 'Painel de Parceiro' : undefined}
                aria-label="Painel de Parceiro"
                onClick={() => handleSelectTab('partner-panel')}
                className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                  isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
                } ${
                  activeTab === 'partner-panel'
                    ? 'bg-[#FF1E56] text-white font-semibold shadow-sm'
                    : 'text-[#7CEBFF] bg-[#00D8FF]/10 hover:bg-[#00D8FF]/18 font-semibold border border-[#00D8FF]/25'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                  {isSlim ? 'Painel' : 'Painel de Parceiro'}
                </span>
              </button>
            )}

            {isAdmin && (
              <>
                <button
                  type="button"
                  data-testid="sidebar-item-admin-games"
                  aria-current={activeTab === 'admin-games' ? 'page' : undefined}
                  title={isSlim ? 'Jogos ADM' : undefined}
                  aria-label="Jogos ADM"
                  onClick={() => handleSelectTab('admin-games')}
                  className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                    isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
                  } ${
                    activeTab === 'admin-games'
                      ? 'bg-[#FF1E56] text-white font-semibold shadow-sm'
                      : 'text-slate-200 bg-white/[0.04] hover:bg-white/[0.08] font-semibold border border-white/10'
                  }`}
                >
                  <Crown className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
                  <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                    {isSlim ? 'ADM' : 'Jogos ADM'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="sidebar-item-admin"
                  aria-current={activeTab === 'admin' ? 'page' : undefined}
                  title={isSlim ? 'Auditoria ADM' : undefined}
                  aria-label="Auditoria ADM"
                  onClick={() => handleSelectTab('admin')}
                  className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                    isSlim ? 'flex-col justify-center gap-0.5 px-1 py-2' : 'gap-2.5 px-3 py-2.5 lg:py-2'
                  } ${
                    activeTab === 'admin'
                      ? 'bg-[#FF1E56] text-white font-semibold shadow-sm'
                      : 'text-slate-200 bg-white/[0.04] hover:bg-white/[0.08] font-semibold border border-white/10'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
                  <span className={isSlim ? 'text-[9px] font-semibold' : 'truncate'}>
                    {isSlim ? 'Audit.' : 'Auditoria ADM'}
                  </span>
                </button>
              </>
            )}
          </div>
        </nav>

        {/* Account & Live Status Footer */}
        <div
          className={`border-t border-white/10 p-3 space-y-2 shrink-0 ${
            isMobileDrawer ? '' : 'pb-14'
          }`}
          style={
            isMobileDrawer
              ? { paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }
              : undefined
          }
        >
          {!isSlim && (
            <div className="px-2.5 py-2 rounded-xl bg-[#090C15] border border-white/10 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    connectionStatus === 'connected'
                      ? 'bg-emerald-400'
                      : connectionStatus === 'reconnecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-slate-600'
                  }`}
                />
                <span className="text-[11px] font-mono font-bold text-white truncate">
                  {activeUsername ? `@${activeUsername}` : 'Sem @ vinculado'}
                </span>
              </div>
              {accountDisplayName && (
                <p className="text-[11px] text-slate-400 truncate">{accountDisplayName}</p>
              )}
              <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="w-3 h-3 text-[#00D8FF]" aria-hidden="true" />
                  Saldo
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isAdmin
                      ? 'text-[#00D8FF]'
                      : availableSeconds <= 0
                        ? 'text-[#FF1E56]'
                        : 'text-[#00D8FF]'
                  }`}
                >
                  {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
                </span>
              </div>
            </div>
          )}

          {!isSlim && (
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="sidebar-whatsapp-support-link"
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#090C15]/80 hover:bg-white/10 text-xs font-semibold text-slate-200 px-3 py-2.5 lg:py-2 min-h-[44px] lg:min-h-0 transition-colors active:scale-[0.98] touch-manipulation"
            >
              <span className="w-2 h-2 rounded-full bg-[#25D366] shrink-0" aria-hidden="true" />
              <span>Suporte WhatsApp</span>
            </a>
          )}

          {onLogout && (
            <button
              type="button"
              data-testid="sidebar-logout-btn"
              onClick={onLogout}
              title="Sair da conta"
              aria-label="Sair da conta"
              className={`w-full flex items-center rounded-xl border border-white/10 bg-[#090C15]/70 text-xs font-semibold text-slate-300 hover:text-white hover:border-[#FF1E56]/50 hover:bg-[#FF1E56]/15 transition-colors cursor-pointer min-h-[44px] lg:min-h-0 active:scale-[0.98] touch-manipulation ${
                isSlim ? 'flex-col justify-center gap-0.5 py-2 px-1' : 'justify-center gap-2 px-3 py-2.5 lg:py-2'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className={isSlim ? 'text-[9px]' : ''}>Sair</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Compact Mobile Top Header (lg:hidden) — Dark Native 60/30/10 */}
      <header
        className="lg:hidden fixed top-0 inset-x-0 z-40 bg-[#090C15]/95 backdrop-blur-md border-b border-white/10 px-2.5 text-slate-100 shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="h-14 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {isInsideGame ? (
              <button
                type="button"
                data-testid="mobile-header-back-btn"
                onClick={() => handleSelectTab('games')}
                aria-label="Voltar para a lista de jogos"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl bg-[#121726] text-white text-xs font-bold border border-white/15 cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
              >
                <ArrowLeft className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
                <span>Início</span>
              </button>
            ) : null}

            <button
              type="button"
              data-testid="mobile-sidebar-open-btn"
              onClick={() => setMobileOpen(true)}
              aria-label={`Abrir menu lateral — ${BRAND_NAME}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl bg-[#121726] text-white text-xs font-bold border border-white/10 cursor-pointer min-w-0 active:scale-[0.98] touch-manipulation"
            >
              {!isInsideGame && (
                <img
                  src={BRAND_LOGO_SRC}
                  alt={BRAND_NAME}
                  className="w-5 h-5 rounded object-contain shrink-0"
                />
              )}
              <span className="truncate font-bold">{currentTabTitle}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenTutorial && (
              <button
                type="button"
                onClick={onOpenTutorial}
                data-testid="mobile-header-tutorial-btn"
                aria-label="Abrir tutoriais e ajuda"
                title="Tutoriais e ajuda"
                className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 text-[#7CEBFF] cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectTab('credits')}
              aria-label="Abrir Horas e Créditos"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl bg-[#121726] border border-[#00D8FF]/25 text-slate-100 text-[11px] cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  connectionStatus === 'connected'
                    ? 'bg-emerald-400'
                    : connectionStatus === 'reconnecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-600'
                }`}
              />
              <span className="hidden min-[400px]:inline font-mono font-semibold text-slate-300 truncate max-w-[70px]">
                {activeUsername ? `@${activeUsername}` : 'Sem @'}
              </span>
              <span
                className={`font-mono font-bold tabular-nums shrink-0 ${
                  isAdmin
                    ? 'text-[#00D8FF]'
                    : availableSeconds <= 0
                      ? 'text-[#FF1E56]'
                      : 'text-[#00D8FF]'
                }`}
              >
                {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Fixed Thumb-Zone Bottom Tab Bar for Mobile/Tablet (lg:hidden) — Jakob's Law: Standard Icons + Labels */}
      <nav
        aria-label="Navegação rápida mobile"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#090C15]/98 backdrop-blur-lg border-t border-white/10 px-1.5 pt-1.5 shadow-[0_-8px_24px_rgba(0,0,0,0.5)]"
        style={{ paddingBottom: 'calc(0.35rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          <button
            type="button"
            data-testid="mobile-nav-games"
            aria-current={isGamesSectionActive ? 'page' : undefined}
            onClick={() => handleSelectTab('games')}
            className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
              isGamesSectionActive
                ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {isGamesSectionActive && (
              <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
            )}
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="mt-0.5 truncate max-w-full">Início</span>
          </button>

          <button
            type="button"
            data-testid="mobile-nav-live-config"
            aria-current={activeTab === 'live-config' ? 'page' : undefined}
            onClick={() => handleSelectTab('live-config')}
            className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
              activeTab === 'live-config'
                ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {activeTab === 'live-config' && (
              <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
            )}
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="mt-0.5 truncate max-w-full">Studio</span>
          </button>

          <button
            type="button"
            data-testid="mobile-nav-credits"
            aria-current={activeTab === 'credits' ? 'page' : undefined}
            onClick={() => handleSelectTab('credits')}
            className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
              activeTab === 'credits'
                ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {activeTab === 'credits' && (
              <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
            )}
            <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="mt-0.5 truncate max-w-full">Horas</span>
          </button>

          {isAdmin ? (
            <button
              type="button"
              data-testid="mobile-nav-admin"
              aria-current={activeTab === 'admin' ? 'page' : undefined}
              onClick={() => handleSelectTab('admin')}
              className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
                activeTab === 'admin'
                  ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {activeTab === 'admin' && (
                <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
              )}
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="mt-0.5 truncate max-w-full">Admin</span>
            </button>
          ) : isPartner ? (
            <button
              type="button"
              data-testid="mobile-nav-partner-panel"
              aria-current={activeTab === 'partner-panel' ? 'page' : undefined}
              onClick={() => handleSelectTab('partner-panel')}
              className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
                activeTab === 'partner-panel'
                  ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {activeTab === 'partner-panel' && (
                <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
              )}
              <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="mt-0.5 truncate max-w-full">Parceiro</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="mobile-nav-partnership"
              aria-current={activeTab === 'partnership' ? 'page' : undefined}
              onClick={() => handleSelectTab('partnership')}
              className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
                activeTab === 'partnership'
                  ? 'text-[#FF1E56] bg-[#FF1E56]/15'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {activeTab === 'partnership' && (
                <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#FF1E56]" />
              )}
              <Handshake className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="mt-0.5 truncate max-w-full">Parceiro</span>
            </button>
          )}

          <button
            type="button"
            data-testid="mobile-nav-menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-xl px-1 py-1 text-[11px] font-bold transition-all cursor-pointer active:scale-[0.97] touch-manipulation ${
              mobileOpen ? 'text-[#00D8FF] bg-[#00D8FF]/15' : 'text-slate-400 hover:text-white'
            }`}
          >
            {mobileOpen && (
              <span aria-hidden="true" className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#00D8FF]" />
            )}
            <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="mt-0.5 truncate max-w-full">Menu</span>
          </button>
        </div>
      </nav>

      <aside
        data-testid="studio-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[82px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
          className="lg:hidden fixed inset-0 z-50 flex"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs ui-backdrop-fade"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 w-72 max-w-[85vw] h-[100dvh] bg-[#121726] shadow-2xl ui-drawer-left"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
