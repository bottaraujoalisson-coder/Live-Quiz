import type { RoomMetadata } from '../types/tiktok';
import {
  formatDateTimePtBr,
  formatNumberPtBr,
  isSafeImageUrl,
} from '../utils/tiktokHelpers';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/primitives';
import { SpotlightCard } from './ui/effects';

interface RoomInfoViewProps {
  roomMetadata: RoomMetadata | null;
  activeUsername: string;
}

export function RoomInfoView({ roomMetadata, activeUsername }: RoomInfoViewProps) {
  if (!roomMetadata) {
    return (
      <SpotlightCard
        as="section"
        aria-label="Dados da live"
        className="px-6 py-16 text-center"
      >
        <h2 className="font-display text-base font-bold text-white">
          Nenhuma informação da live carregada
        </h2>
        <p className="mt-1.5 text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
          Use <strong className="text-white">SINCRONIZAR TIKTOK</strong> e{' '}
          <strong className="text-white">INICIAR LIVE</strong> para exibir as
          informações da transmissão de <span className="font-mono text-slate-200">@{activeUsername}</span>.
        </p>
      </SpotlightCard>
    );
  }

  const ownerAvatar = isSafeImageUrl(roomMetadata.owner?.avatarUrl);

  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: 'Título da Live', value: roomMetadata.title || 'Sem título informado' },
    {
      label: 'Início da Transmissão',
      value: formatDateTimePtBr(roomMetadata.createTime),
      mono: true,
    },
    {
      label: 'Espectadores atuais',
      value: formatNumberPtBr(roomMetadata.viewerCount),
      mono: true,
    },
    {
      label: 'Total acumulado de espectadores',
      value: formatNumberPtBr(roomMetadata.totalUserCount),
      mono: true,
    },
    {
      label: 'Curtidas na live',
      value: formatNumberPtBr(roomMetadata.likeCount),
      mono: true,
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <SpotlightCard
        as="section"
        aria-label="Informações principais da live"
        className="lg:col-span-7 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10">
          <h2 className="font-display text-base font-bold text-white">
            Informações da Live
          </h2>
        </div>

        {roomMetadata.owner && (
          <div className="px-5 py-4 border-b border-white/10 flex items-start gap-4">
            {ownerAvatar ? (
              <img
                src={ownerAvatar}
                alt={`Foto de perfil de ${roomMetadata.owner.nickname}`}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover bg-slate-800 border border-white/10 shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-12 h-12 rounded-full bg-slate-800 border border-white/10 text-slate-200 font-semibold text-base flex items-center justify-center shrink-0"
              >
                {(roomMetadata.owner.nickname || activeUsername).charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {roomMetadata.owner.nickname || activeUsername}
              </p>
              <p className="text-xs font-mono text-slate-400">
                @{roomMetadata.owner.uniqueId || activeUsername}
                {roomMetadata.owner.followerCount !== null && (
                  <> · {formatNumberPtBr(roomMetadata.owner.followerCount)} seguidores</>
                )}
                {roomMetadata.owner.followingCount !== null && (
                  <> · {formatNumberPtBr(roomMetadata.owner.followingCount)} seguindo</>
                )}
              </p>
              {roomMetadata.owner.bio && (
                <p className="mt-1.5 text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                  {roomMetadata.owner.bio}
                </p>
              )}
            </div>
          </div>
        )}

        <dl className="divide-y divide-white/5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
            >
              <dt className="text-xs font-medium text-slate-400">{row.label}</dt>
              <dd
                className={`text-sm text-white sm:text-right break-all ${
                  row.mono ? 'font-mono tabular-nums' : ''
                }`}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </SpotlightCard>

      <SpotlightCard
        as="section"
        aria-label="Presentes disponíveis na live"
        className="lg:col-span-5 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-white">
            Presentes da Live
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {formatNumberPtBr(roomMetadata.availableGifts.length)} itens
          </span>
        </div>

        {roomMetadata.availableGifts.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-400">
            Os presentes disponíveis aparecerão aqui quando enviados na transmissão.
          </div>
        ) : (
          <div className="max-h-[380px] overflow-y-auto">
            <Table>
              <TableHeader className="sticky top-0">
                <TableRow>
                  <TableHead>Presente</TableHead>
                  <TableHead className="text-right">Diamantes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {roomMetadata.availableGifts.map((gift) => (
                  <TableRow key={gift.id}>
                    <TableCell className="text-white font-medium">{gift.name}</TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums font-semibold text-amber-300">
                      {formatNumberPtBr(gift.diamondCount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
