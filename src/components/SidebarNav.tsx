import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Info,
  LayoutGrid,
  LogOut,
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
import { BrandMark, BRAND_LOGO_SRC, BRAND_NAME } from './BrandMark';

export type AppTab =
  | 'games'
  | 'ranking'
  | 'tower'
  | 'credits'
  | 'performance'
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
      <div className="flex flex-col h-full bg-white border-r border-slate-200/90 text-slate-900 select-none">
        {/* Brand + Collapse Toggle */}
        <div
          className={`h-16 flex items-center border-b border-slate-200/80 px-3 shrink-0 ${
            isSlim ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isSlim && (
            <button
              type="button"
              onClick={() => handleSelectTab('games')}
              className="flex items-center min-w-0 text-left cursor-pointer group"
            >
              <BrandMark size="sm" subtitle="Estúdio de Jogos" />
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu lateral"
              className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-collapse-btn"
              onClick={() => setCollapsed((prev) => !prev)}
              title={isSlim ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-label={isSlim ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-expanded={!isSlim}
              className="w-8 h-8 rounded-lg border border-slate-200/80 flex items-center justify-center text-slate-600 hover:text-slate-950 hover:bg-slate-100 cursor-pointer transition-colors shrink-0"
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
                      ? 'text-slate-950 bg-slate-100/90'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={hasActiveChild ? 'text-rose-600' : 'text-slate-500'}>
                      {group.icon}
                    </span>
                    {!isSlim && <span className="truncate">{group.label}</span>}
                  </span>
                  {!isSlim &&
                    (isGroupExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ))}
                </button>

                {/* Sub-Menu Items */}
                {!isSlim && isGroupExpanded && (
                  <div
                    data-testid={`sidebar-submenu-${group.id}`}
                    className="ml-3 pl-2.5 border-l border-slate-200 space-y-0.5"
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
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-slate-950 text-white font-semibold shadow-sm'
                              : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 font-medium'
                          }`}
                        >
                          <span className={isActive ? 'text-rose-400' : 'text-slate-400'}>
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* When collapsed, render slim icon shortcuts for each sub-item */}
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
                              ? 'bg-slate-950 text-rose-400 shadow-sm'
                              : 'text-slate-500 hover:text-slate-950 hover:bg-slate-100'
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

          {/* Top-level Créditos, Desempenho & Auditoria ADM items */}
          <div className="pt-2 border-t border-slate-200/80 space-y-1">
            <button
              type="button"
              data-testid="sidebar-item-credits"
              aria-current={activeTab === 'credits' ? 'page' : undefined}
              title={isSlim ? 'Créditos e Pagamentos' : undefined}
              aria-label="Créditos e Pagamentos"
              onClick={() => handleSelectTab('credits')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer ${
                isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
              } ${
                activeTab === 'credits'
                  ? 'bg-slate-950 text-white font-semibold shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 font-medium'
              }`}
            >
              <Wallet
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'credits' ? 'text-amber-400' : 'text-amber-600'
                }`}
                aria-hidden="true"
              />
              {!isSlim && <span className="truncate">Créditos e Pagamentos</span>}
            </button>

            <button
              type="button"
              data-testid="sidebar-item-performance"
              aria-current={activeTab === 'performance' ? 'page' : undefined}
              title={isSlim ? 'Desempenho' : undefined}
              aria-label="Desempenho"
              onClick={() => handleSelectTab('performance')}
              className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer ${
                isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
              } ${
                activeTab === 'performance'
                  ? 'bg-slate-950 text-white font-semibold shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 font-medium'
              }`}
            >
              <BarChart3
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'performance' ? 'text-rose-400' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              {!isSlim && <span className="truncate">Desempenho</span>}
            </button>

            {isAdmin && (
              <button
                type="button"
                data-testid="sidebar-item-admin"
                aria-current={activeTab === 'admin' ? 'page' : undefined}
                title={isSlim ? 'Auditoria ADM' : undefined}
                aria-label="Auditoria ADM"
                onClick={() => handleSelectTab('admin')}
                className={`w-full flex items-center rounded-xl text-sm transition-colors cursor-pointer ${
                  isSlim ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
                } ${
                  activeTab === 'admin'
                    ? 'bg-slate-950 text-white font-semibold shadow-sm'
                    : 'text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100/80 font-semibold border border-emerald-200/80'
                }`}
              >
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    activeTab === 'admin' ? 'text-emerald-400' : 'text-emerald-600'
                  }`}
                  aria-hidden="true"
                />
                {!isSlim && <span className="truncate">Auditoria ADM</span>}
              </button>
            )}
          </div>
        </nav>

        {/* Account & Live Status Footer */}
        <div className="border-t border-slate-200/80 p-3 space-y-2 shrink-0">
          {!isSlim && (
            <div className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200/70">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <span className="text-[11px] font-mono font-bold text-slate-800 truncate">
                  @{activeUsername}
                </span>
              </div>
              {accountDisplayName && (
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{accountDisplayName}</p>
              )}
            </div>
          )}

          {onLogout && (
            <button
              type="button"
              data-testid="sidebar-logout-btn"
              onClick={onLogout}
              title="Sair da conta"
              aria-label="Sair da conta"
              className={`w-full flex items-center rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50/70 transition-colors cursor-pointer ${
                isSlim ? 'justify-center p-2' : 'justify-center gap-2 px-3 py-2'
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
      {/* Mobile-only floating trigger button (no top navigation bar) */}
      <button
        type="button"
        data-testid="mobile-sidebar-open-btn"
        onClick={() => setMobileOpen(true)}
        aria-label={`Abrir menu lateral — ${BRAND_NAME}`}
        className="lg:hidden fixed top-3 left-3 z-40 inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950 text-white text-xs font-bold shadow-lg border border-slate-700 cursor-pointer"
      >
        <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
        <img
          src={BRAND_LOGO_SRC}
          alt={BRAND_NAME}
          className="w-5 h-5 rounded object-cover shrink-0"
        />
        <span>{BRAND_NAME}</span>
      </button>

      {/* Desktop Retractable Left Sidebar */}
      <aside
        data-testid="studio-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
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
