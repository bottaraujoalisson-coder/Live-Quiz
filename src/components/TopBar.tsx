import { LogOut } from 'lucide-react';

export type AppTab = 'ranking' | 'performance' | 'feed' | 'chat' | 'room';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  accountDisplayName?: string;
  onLogout?: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string; mobileLabel: string }[] = [
  { id: 'ranking', label: 'Quiz e Ranking', mobileLabel: 'Quiz' },
  { id: 'performance', label: 'Desempenho', mobileLabel: 'Métricas' },
  { id: 'feed', label: 'Atividade ao Vivo', mobileLabel: 'Atividade' },
  { id: 'chat', label: 'Chat e Presentes', mobileLabel: 'Chat' },
  { id: 'room', label: 'Dados da Live', mobileLabel: 'Live' },
];

export function TopBar({
  activeTab,
  onTabChange,
  accountDisplayName,
  onLogout,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onTabChange('ranking');
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
        >
          TikTok Live Quiz
        </a>

        <nav
          aria-label="Seções do painel"
          className="hidden md:flex items-center gap-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded ${
                  isActive
                    ? 'text-slate-950'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-rose-600"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {accountDisplayName && (
            <span
              data-testid="topbar-account-name"
              className="hidden lg:inline-block max-w-[140px] truncate text-xs font-semibold text-slate-600"
              title={accountDisplayName}
            >
              {accountDisplayName}
            </span>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              data-testid="topbar-logout-btn"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sair
            </button>
          )}
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Seções do painel mobile"
        className="grid grid-cols-5 md:hidden px-1 border-t border-slate-100"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 text-center text-xs font-medium whitespace-nowrap cursor-pointer border-b-2 transition-colors ${
                isActive
                  ? 'border-rose-600 text-slate-950'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {item.mobileLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
