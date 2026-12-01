import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  Clock,
  Gamepad2,
  Handshake,
  Info,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  ShieldCheck,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import { BrandMark, BRAND_LOGO_SRC, BRAND_NAME } from './BrandMark';

export type AppTab =
  | 'games'
  | 'ranking'
  | 'tower'
  | 'credits'
  | 'performance'
  | 'partnership'
  | 'marketing'
  | 'admin'
  | 'feed'
  | 'chat'
  | 'room';

interface SidebarNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  accountDisplayName?: string;
  isAdmin?: boolean;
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
  id: 'jogos' | 'live';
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
        id: 'ranking',
        label: 'Quiz Interativo',
        icon: <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'tower',
        label: 'Torre Espiral 3D',
        icon: <Boxes className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
    ],
  },
  {
    id: 'live',
    label: 'Live TikTok',
    icon: <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />,
    items: [
      {
        id: 'feed',
        label: 'Atividade ao Vivo',
        icon: <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'chat',
        label: 'Chat e Presentes',
        icon: <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
      {
        id: 'room',
        label: 'Dados da Live',
        icon: <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      },
    ],
  },
];

export function SidebarNav({
  activeTab,
  onTabChange,
  accountDisplayName,
  isAdmin = false,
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
    live: true,
  });

  if (hidden) {
    return null;
  }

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
      <div className="flex flex-col h-full bg-[#0B1120] border-r border-white/10 text-slate-100 select-none">
        {/* Brand + Collapse Toggle */}
        <div
          className={`h-16 flex items-center border-b border-white/10 px-3 shrink-0 ${
            isSlim ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isSlim && (
            <button
              type="button"
              onClick={() => handleSelectTab('games')}
              className="flex items-center min-w-0 text-left cursor-pointer group"
            >
              <BrandMark size="sm" tone="dark" subtitle="Estúdio de Jogos" />
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu lateral"
              className="w-11 h-11 rounded-xl border border-white/15 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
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
              className="w-8 h-8 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors shrink-0"
            >
              {isSlim ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Menus & Sub-Menus */}
        <nav
          aria-label="Navegação lateral do estúdio"
          className="flex-1 overflow-y-auto px-2.5 py-4 space-y-2"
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
                  className={`w-full flex items-center rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    isSlim ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'
                  } ${
                    hasActiveChild
                      ? 'text-white bg-white/[0.06]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={hasActiveChild ? 'text-rose-400' : 'text-slate-500'}>
                      {group.icon}
                    </span>
                    {!isSlim && <span className="truncate">{group.label}</span>}
                  </span>
                  {!isSlim &&
                    (isGroupExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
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
                          className={`w-full flex items-center gap-2.5 min-h-[44px] sm:min-h-0 px-2.5 py-2.5 sm:py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-rose-600 text-white font-semibold shadow-sm'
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
                          className={`w-full flex items-center justify-center p-2 rounded-lg transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          {item.icon}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Horas e Créditos, Desempenho, Seja Parceiro & Auditoria ADM */}
          <div className="pt-2 border-t border-white/10 space-y-1">
            <button
              type="button"
              data-testid="sidebar-item-credits"
              aria-current={activeTab === 'credits' ? 'page' : undefined}
              title={isSlim ? 'Horas e Créditos' : undefined}
              aria-label="Horas e Créditos"
              onClick={() => handleSelectTab('credits')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] sm:min-h-0 ${
                isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5 sm:py-2'
              } ${
                activeTab === 'credits'
                  ? 'bg-rose-600 text-white font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <Wallet
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'credits' ? 'text-white' : 'text-amber-400'
                }`}
                aria-hidden="true"
              />
              {!isSlim && <span className="truncate">Horas e Créditos</span>}
            </button>

            <button
              type="button"
              data-testid="sidebar-item-performance"
              aria-current={activeTab === 'performance' ? 'page' : undefined}
              title={isSlim ? 'Desempenho' : undefined}
              aria-label="Desempenho"
              onClick={() => handleSelectTab('performance')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] sm:min-h-0 ${
                isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5 sm:py-2'
              } ${
                activeTab === 'performance'
                  ? 'bg-rose-600 text-white font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <BarChart3
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'performance' ? 'text-white' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              {!isSlim && <span className="truncate">Desempenho</span>}
            </button>

            <button
              type="button"
              data-testid="sidebar-item-partnership"
              aria-current={activeTab === 'partnership' ? 'page' : undefined}
              title={isSlim ? 'Seja Parceiro' : undefined}
              aria-label="Seja Parceiro"
              onClick={() => handleSelectTab('partnership')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] sm:min-h-0 ${
                isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5 sm:py-2'
              } ${
                activeTab === 'partnership'
                  ? 'bg-rose-600 text-white font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] font-medium'
              }`}
            >
              <Handshake
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'partnership' ? 'text-white' : 'text-emerald-400'
                }`}
                aria-hidden="true"
              />
              {!isSlim && <span className="truncate">Seja Parceiro</span>}
            </button>

            {isAdmin && (
              <button
                type="button"
                data-testid="sidebar-item-admin"
                aria-current={activeTab === 'admin' ? 'page' : undefined}
                title={isSlim ? 'Auditoria ADM' : undefined}
                aria-label="Auditoria ADM"
                onClick={() => handleSelectTab('admin')}
                className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer min-h-[44px] sm:min-h-0 ${
                  isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5 sm:py-2'
                } ${
                  activeTab === 'admin'
                    ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                    : 'text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/50 font-semibold border border-emerald-500/30'
                }`}
              >
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    activeTab === 'admin' ? 'text-white' : 'text-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                {!isSlim && <span className="truncate">Auditoria ADM</span>}
              </button>
            )}
          </div>
        </nav>

        {/* Account & Live Status Footer (cleared above fixed bottom footer) */}
        <div className="border-t border-white/10 p-3 pb-16 lg:pb-14 space-y-2 shrink-0">
          {!isSlim && (
            <div className="px-2.5 py-2 rounded-xl bg-[#070B14] border border-white/10 space-y-1.5">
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
                  @{activeUsername}
                </span>
              </div>
              {accountDisplayName && (
                <p className="text-[11px] text-slate-400 truncate">{accountDisplayName}</p>
              )}
              <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  Saldo
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isAdmin
                      ? 'text-emerald-300'
                      : availableSeconds <= 0
                        ? 'text-rose-400'
                        : 'text-emerald-300'
                  }`}
                >
                  {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
                </span>
              </div>
            </div>
          )}

          {onLogout && (
            <button
              type="button"
              data-testid="sidebar-logout-btn"
              onClick={onLogout}
              title="Sair da conta"
              aria-label="Sair da conta"
              className={`w-full flex items-center rounded-xl border border-white/10 bg-[#070B14]/60 text-xs font-semibold text-slate-300 hover:text-rose-300 hover:border-rose-500/40 hover:bg-rose-950/30 transition-colors cursor-pointer min-h-[44px] sm:min-h-0 ${
                isSlim ? 'justify-center p-2' : 'justify-center gap-2 px-3 py-2.5 sm:py-2'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {!isSlim && <span>Sair</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-[#070B14]/92 backdrop-blur-md border-b border-white/10 px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="mobile-sidebar-open-btn"
          onClick={() => setMobileOpen(true)}
          aria-label={`Abrir menu lateral — ${BRAND_NAME}`}
          className="inline-flex items-center gap-2 min-h-[44px] px-2.5 rounded-xl bg-[#0F172A] text-white text-xs font-bold border border-white/15 cursor-pointer shrink-0"
        >
          <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
          <img
            src={BRAND_LOGO_SRC}
            alt={BRAND_NAME}
            className="w-5 h-5 rounded object-cover shrink-0"
          />
          <span className="truncate">{BRAND_NAME}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('credits')}
          aria-label="Abrir Horas e Créditos"
          className="inline-flex items-center gap-2 min-h-[44px] px-2.5 rounded-xl bg-[#0F172A]/90 border border-white/10 text-[11px] cursor-pointer min-w-0"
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
          <span className="font-mono font-semibold text-slate-200 truncate max-w-[96px]">
            @{activeUsername}
          </span>
          <span
            className={`font-mono font-bold tabular-nums shrink-0 ${
              isAdmin
                ? 'text-emerald-300'
                : availableSeconds <= 0
                  ? 'text-rose-400'
                  : 'text-emerald-300'
            }`}
          >
            {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
          </span>
        </button>
      </div>

      <aside
        data-testid="studio-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
