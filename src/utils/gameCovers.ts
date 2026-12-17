import quizCover760 from '../assets/images/quiz-cover-760.webp';
import quizCover1000 from '../assets/images/quiz-cover-1000.webp';
import rankingArenaCover from '../assets/images/ranking-arena-cover-960.webp';
import farmFuryCover from '../assets/images/farm-fury-cover-960.webp';
import battleTikTokCover from '../assets/images/battle-tiktok-cover-960.webp';
import communityTowerCover from '../assets/images/community-tower-new-cover-960.webp';
import spiralTowerCover from '../assets/images/spiral-tower-cover-960.webp';

export type GameCoverKey =
  | 'battle-tiktok'
  | 'community-tower'
  | 'farm-fury'
  | 'ranking-arena'
  | 'tower'
  | 'ranking';

export interface GameCoverAsset {
  src: string;
  srcSet?: string;
  width: number;
  height: number;
  alt: string;
}

/**
 * Single source of truth for game cover imagery across the Landing Page,
 * "Todos os Jogos" hub, and guide pages so all placements stay visually consistent.
 */
export const GAME_COVERS: Record<GameCoverKey, GameCoverAsset> = {
  'battle-tiktok': {
    src: battleTikTokCover,
    width: 960,
    height: 960,
    alt: 'Capa do jogo Batle Tik Tok — Arena X1 de Moedas e Curtidas com Rankings Top 10',
  },
  'community-tower': {
    src: communityTowerCover,
    width: 960,
    height: 960,
    alt: 'Capa do jogo Torre da Comunidade — parede interativa de 3.000 blocos para TikTok Live',
  },
  'farm-fury': {
    src: farmFuryCover,
    width: 960,
    height: 960,
    alt: 'Capa do jogo Fúria na Granja: Herói vs. Vilão — disputa de 10.000 ovos ao vivo em 9:16',
  },
  'ranking-arena': {
    src: rankingArenaCover,
    width: 960,
    height: 536,
    alt: 'Capa do jogo Arena dos Rankings — Top 10 ao vivo de Curtidas, Compartilhamentos e Moedas',
  },
  tower: {
    src: spiralTowerCover,
    width: 960,
    height: 960,
    alt: 'Capa do jogo Torre Espiral com 2.000 degraus flutuantes até as nuvens',
  },
  ranking: {
    src: quizCover1000,
    srcSet: `${quizCover760} 760w, ${quizCover1000} 1000w`,
    width: 1000,
    height: 558,
    alt: 'Capa do jogo Quiz Interativo Heróis contra Vilão para TikTok Live',
  },
};
