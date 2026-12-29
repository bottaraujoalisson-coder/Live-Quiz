import { useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Download,
  Megaphone,
  Radio,
  Share2,
  Sparkles,
} from 'lucide-react';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';
import { Button } from './ui/primitives';

export function MarketingPromotionView() {
  const [copiedCaption, setCopiedCaption] = useState<string | null>(null);

  const promoCaptions = [
    {
      id: 'tiktok-viral',
      title: 'Legenda Viral para TikTok / Reels',
      text: '🚀 Quer transformar sua live do TikTok em uma arena de jogos interativos? Conheça o Level Up Live! 🎮 Construa a Torre da Comunidade de 3.000 blocos ou escale a Torre Espiral com seu chat ao vivo! 🎁 Primeiro cadastro ganha 1 hora grátis e planos a partir de R$ 0,99 por hora! Acesse o link da bio e comece agora! #LevelUpLive #TikTokLive #JogosAoVivo #Streamer',
    },
    {
      id: 'whatsapp-group',
      title: 'Convite para Grupos de Streamers (WhatsApp / Discord)',
      text: '🔥 Fala galera das lives! Conheça a plataforma Level Up Live para criadores do TikTok Live. Seus seguidores participam em tempo real com drones, bombas, compartilhamentos, curtidas e presentes. 🎁 1h grátis no primeiro cadastro e planos flexíveis de 1h a 48h a partir de R$ 0,99! Quem vai colar na live hoje? 🕹️',
    },
    {
      id: 'partner-pitch',
      title: 'Pitch para Parcerias e Convidados',
      text: 'Olá! Conheça o Level Up Live, uma plataforma de jogos interativos para transmissões ao vivo no TikTok com estabilidade extrema, reconexão automática e planos flexíveis por hora. Vamos elevar o nível das nossas lives!',
    },
  ];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCaption(id);
      window.setTimeout(() => setCopiedCaption(null), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header Banner */}
      <SpotlightCard
        as="section"
        aria-label="Central de Divulgação e Marketing"
        className="p-6 sm:p-8 relative overflow-hidden"
      >
        <SubtleTopBeam />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Kit de Divulgação & Crescimento
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Atraia novos usuários e espectadores para suas lives
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Use nossa arte promocional oficial e legendas prontas para divulgar a plataforma nas redes sociais, grupos de streamers e no seu perfil do TikTok.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
            <a
              href="#arte-oficial"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs sm:text-sm font-bold shadow-lg transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              Baixar Arte Promocional
            </a>
          </div>
        </div>
      </SpotlightCard>

      {/* Official Promo Art Showcase */}
      <SpotlightCard
        as="section"
        id="arte-oficial"
        aria-label="Arte Promocional Oficial Level Up Live"
        className="p-4 sm:p-7 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
              Arte Oficial de Divulgação (16:9)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ideal para posts no feed, status do WhatsApp, stories e banners de divulgação
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-mono text-xs font-bold shrink-0">
            Pronta para Uso
          </span>
        </div>

        <div className="relative rounded-2xl border border-white/15 overflow-hidden bg-slate-950 shadow-2xl group">
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4 pointer-events-none">
            <p className="text-xs text-white font-medium">
              Arte Level Up Live — Torre da Comunidade & Torre Espiral para TikTok Live.
            </p>
          </div>
          <div className="p-3 sm:p-6 flex items-center justify-center bg-[#090C15]">
            <div className="w-full max-w-3xl rounded-xl border border-rose-500/40 overflow-hidden shadow-2xl bg-gradient-to-br from-slate-950 via-[#0C1222] to-rose-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-3">
                <div className="px-2.5 py-1 rounded-lg bg-slate-950/85 border border-white/20 text-white flex items-center gap-1.5 shadow-lg">
                  <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse shrink-0" aria-hidden="true" />
                  <span className="text-[10px] font-black uppercase tracking-wider">LEVEL UP LIVE</span>
                </div>
                <div className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black text-xs shadow-lg uppercase tracking-wide">
                  A partir de R$ 0,99
                </div>
              </div>
              <div className="px-5 py-7 sm:p-12 flex flex-col items-center text-center">
                <h3 className="font-display text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight max-w-lg mb-3">
                  Jogue ao vivo com seu chat no TikTok em tempo real!
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mb-6">
                  Torre da Comunidade de 3.000 blocos (Terra ao Espaço) e Torre Espiral de 2.000 degraus ao vivo.
                </p>
                <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 text-white font-bold text-xs sm:text-sm shadow-xl">
                  <span>leveluplive.com.br</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-slate-400">
            💡 Dica: Compartilhe esta arte marcando o perfil oficial da plataforma para impulsionar novos seguidores.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void handleCopy('platform-link', 'https://leveluplive.com.br');
            }}
            className="gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
            Compartilhar Link da Plataforma
          </Button>
        </div>
      </SpotlightCard>

      {/* Ready-to-use Captions */}
      <SpotlightCard
        as="section"
        aria-label="Legendas e Textos Prontos para Divulgação"
        className="p-4 sm:p-7 space-y-4"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Share2 className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
            Legendas e Textos de Apoio
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Clique em "Copiar Legenda" para colar instantaneamente em suas redes sociais ou grupos
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {promoCaptions.map((item) => {
            const isCopied = copiedCaption === item.id;
            return (
              <div
                key={item.id}
                className="bg-[#161D31] border border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-2 min-w-0">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/70 p-3 rounded-xl border border-white/5 font-mono break-words">
                    {item.text}
                  </p>
                </div>

                <Button
                  type="button"
                  variant={isCopied ? 'emerald' : 'outline'}
                  size="sm"
                  onClick={() => void handleCopy(item.id, item.text)}
                  className="w-full text-xs font-bold gap-1.5"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Copiado com Sucesso!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Copiar Legenda
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </SpotlightCard>
    </div>
  );
}
