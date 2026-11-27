import type { RoomMetadata } from '../types/tiktok';
import {
  formatDateTimePtBr,
  formatNumberPtBr,
  isSafeImageUrl,
} from '../utils/tiktokHelpers';

interface RoomInfoViewProps {
  roomMetadata: RoomMetadata | null;
  activeUsername: string;
}

export function RoomInfoView({ roomMetadata, activeUsername }: RoomInfoViewProps) {
  if (!roomMetadata) {
    return (
      <section
        aria-label="Dados da live"
        className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Nenhuma informação da live carregada
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
          Use <strong>Verificar Status</strong> ou <strong>Conectar à Live</strong> para exibir as
          informações da transmissão de <span className="font-mono">@{activeUsername}</span>.
        </p>
      </section>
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
      <section
        aria-label="Informações principais da live"
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Informações da Live
          </h2>
        </div>

        {roomMetadata.owner && (
          <div className="px-5 py-4 border-b border-slate-100 flex items-start gap-4">
            {ownerAvatar ? (
              <img
                src={ownerAvatar}
                alt={`Foto de perfil de ${roomMetadata.owner.nickname}`}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover bg-slate-100 shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 font-semibold text-base flex items-center justify-center shrink-0"
              >
                {(roomMetadata.owner.nickname || activeUsername).charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {roomMetadata.owner.nickname || activeUsername}
              </p>
              <p className="text-xs font-mono text-slate-500">
                @{roomMetadata.owner.uniqueId || activeUsername}
                {roomMetadata.owner.followerCount !== null && (
                  <> · {formatNumberPtBr(roomMetadata.owner.followerCount)} seguidores</>
                )}
                {roomMetadata.owner.followingCount !== null && (
                  <> · {formatNumberPtBr(roomMetadata.owner.followingCount)} seguindo</>
                )}
              </p>
              {roomMetadata.owner.bio && (
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                  {roomMetadata.owner.bio}
                </p>
              )}
            </div>
          </div>
        )}

        <dl className="divide-y divide-slate-100">
          {rows.map((row) => (
            <div
              key={row.label}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
            >
              <dt className="text-xs font-medium text-slate-500">{row.label}</dt>
              <dd
                className={`text-sm text-slate-900 sm:text-right break-all ${
                  row.mono ? 'font-mono tabular-nums' : ''
                }`}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        aria-label="Presentes disponíveis na live"
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Presentes da Live
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {formatNumberPtBr(roomMetadata.availableGifts.length)} itens
          </span>
        </div>

        {roomMetadata.availableGifts.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            Os presentes disponíveis aparecerão aqui quando enviados na transmissão.
          </div>
        ) : (
          <div className="max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 text-xs font-semibold text-slate-600">Presente</th>
                  <th className="px-4 py-2.5 text-xs font-semibold text-slate-600 text-right">
                    Diamantes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {roomMetadata.availableGifts.map((gift) => (
                  <tr key={gift.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-900 font-medium">{gift.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums font-semibold text-slate-800">
                      {formatNumberPtBr(gift.diamondCount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
