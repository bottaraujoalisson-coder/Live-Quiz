import type { SessionStats } from '../types/tiktok';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import { SpotlightCard } from './ui/effects';

interface MetricsStripProps {
  stats: SessionStats;
}

export function MetricsStrip({ stats }: MetricsStripProps) {
  const displayLikes = stats.totalLikeCount > 0 ? stats.totalLikeCount : stats.likeCount;

  return (
    <SpotlightCard as="section" aria-label="Métricas da transmissão">
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
        <div className="p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-400">Espectadores agora</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
            {formatNumberPtBr(stats.viewerCount)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {formatNumberPtBr(stats.memberCount)} entradas na live
          </p>
        </div>

        <div className="p-3.5 sm:p-5 border-l lg:border-l-0 border-white/10">
          <p className="text-xs font-medium text-slate-400">Mensagens no chat</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
            {formatNumberPtBr(stats.chatCount)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {formatNumberPtBr(stats.totalEvents)} interações no total
          </p>
        </div>

        <div className="p-3.5 sm:p-5">
          <p className="text-xs font-medium text-slate-400">Curtidas na live</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
            {formatNumberPtBr(displayLikes)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            +{formatNumberPtBr(stats.likeCount)} nesta sessão
          </p>
        </div>

        <div className="p-3.5 sm:p-5 border-l lg:border-l-0 border-white/10">
          <p className="text-xs font-medium text-slate-400">Presentes recebidos</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
            {formatNumberPtBr(stats.giftCount)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {formatNumberPtBr(stats.diamondCount)} diamantes · {formatNumberPtBr(stats.followCount)} novos seguidores · {formatNumberPtBr(stats.shareCount)} compartilhamentos
          </p>
        </div>
      </div>
    </SpotlightCard>
  );
}
