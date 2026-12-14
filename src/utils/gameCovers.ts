import quizCover760 from '../assets/images/quiz-cover-760.webp';
import quizCover1000 from '../assets/images/quiz-cover-1000.webp';
import rankingArenaCover from '../assets/images/ranking_arena_cover_1796418443276.jpg';
import cockroachWeddingCover from '../assets/images/cockroach_wedding_cover_1796951289909.jpg';
import abismoDoOuroCover from '../assets/images/abismo-do-ouro-cover.svg';

export type GameCoverKey =
  | 'battle-tiktok'
  | 'community-tower'
  | 'ranking-arena'
  | 'tower'
  | 'ranking'
  | 'cockroach-wedding'
  | 'abyssal-vault';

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
    src: '/assets/aistudio/1796907983678_9ba02ab0.jpg',
    width: 1024,
    height: 1024,
    alt: 'Capa do jogo Batle Tik Tok — Arena X1 de Moedas e Curtidas com Rankings Top 10',
  },
  'community-tower': {
    src: '/assets/aistudio/541982426_1796636321073863_e27ba78e.jpg',
    width: 1080,
    height: 1080,
    alt: 'Capa do jogo Torre da Comunidade — parede interativa de 3.000 blocos para TikTok Live',
  },
  'ranking-arena': {
    src: rankingArenaCover,
    width: 1376,
    height: 768,
    alt: 'Capa do jogo Arena dos Rankings — Top 10 ao vivo de Curtidas, Compartilhamentos e Moedas',
  },
  tower: {
    src: '/assets/aistudio/sem_esse_efeito_de_raio_7b4209f7_2K_9ed88f14.jpg',
    width: 2048,
    height: 2048,
    alt: 'Capa do jogo Torre Espiral com 2.000 degraus flutuantes até as nuvens',
  },
  ranking: {
    src: quizCover1000,
    srcSet: `${quizCover760} 760w, ${quizCover1000} 1000w`,
    width: 1000,
    height: 558,
    alt: 'Capa do jogo Quiz Interativo Heróis contra Vilão para TikTok Live',
  },
  'cockroach-wedding': {
    src: cockroachWeddingCover,
    width: 1408,
    height: 768,
    alt: 'Capa do jogo Festa de Casamento das Baratas — pista 3D festiva ao ar livre para TikTok Live',
  },
  'abyssal-vault': {
    src: abismoDoOuroCover,
    width: 1280,
    height: 720,
    alt: 'Capa do jogo Abismo do Ouro — batiscafo submarino em missão de extração de ouro até 1.000m',
  },
};
