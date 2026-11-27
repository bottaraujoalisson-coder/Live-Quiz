import type { SessionStats } from '../types/tiktok';
import { formatNumberPtBr } from '../utils/tiktokHelpers';

interface MetricsStripProps {
  stats: SessionStats;
}

export function MetricsStrip({ stats }: MetricsStripProps) {
  const displayLikes = stats.totalLikeCount > 0 ? stats.totalLikeCount : stats.likeCount;

  return (
    <section aria-label="Métricas da transmissão" className="bg-white border border-slate-200 rounded-xl">
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Espectadores agora</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumberPtBr(stats.viewerCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatNumberPtBr(stats.memberCount)} entradas na live
          </p>
        </div>

        <div className="p-5 border-l lg:border-l-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Mensagens no chat</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumberPtBr(stats.chatCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatNumberPtBr(stats.totalEvents)} interações no total
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Curtidas na live</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumberPtBr(displayLikes)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            +{formatNumberPtBr(stats.likeCount)} nesta sessão
          </p>
        </div>

        <div className="p-5 border-l lg:border-l-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Presentes recebidos</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumberPtBr(stats.giftCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatNumberPtBr(stats.diamondCount)} diamantes · {formatNumberPtBr(stats.followCount)} novos seguidores · {formatNumberPtBr(stats.shareCount)} compartilhamentos
          </p>
        </div>
      </div>
    </section>
  );
}
