import communityTowerCover760 from '../assets/images/community-tower-cover-760.webp';
import communityTowerCover1000 from '../assets/images/community-tower-cover-1000.webp';
import quizCover760 from '../assets/images/quiz-cover-760.webp';
import quizCover1000 from '../assets/images/quiz-cover-1000.webp';
import towerCover760 from '../assets/images/tower-cover-760.webp';
import towerCover1000 from '../assets/images/tower-cover-1000.webp';

export type GameCoverKey = 'community-tower' | 'tower' | 'ranking';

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
  'community-tower': {
    src: communityTowerCover1000,
    srcSet: `${communityTowerCover760} 760w, ${communityTowerCover1000} 1000w`,
    width: 1000,
    height: 558,
    alt: 'Capa do jogo Torre da Comunidade — parede interativa de 300 blocos para TikTok Live',
  },
  tower: {
    src: towerCover1000,
    srcSet: `${towerCover760} 760w, ${towerCover1000} 1000w`,
    width: 1000,
    height: 558,
    alt: 'Capa do jogo Torre Espiral 3D com 2.000 degraus flutuantes até as nuvens',
  },
  ranking: {
    src: quizCover1000,
    srcSet: `${quizCover760} 760w, ${quizCover1000} 1000w`,
    width: 1000,
    height: 558,
    alt: 'Capa do jogo Quiz Interativo Heróis contra Vilão para TikTok Live',
  },
};
