export type PublicSeoRoutePath =
  | '/'
  | '/planos'
  | '/torre-espiral-3d'
  | '/como-usar-na-live';

export type PublicGuideRoutePath = Exclude<PublicSeoRoutePath, '/' | '/planos'>;

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoGuideHighlight {
  label: string;
  value: string;
  detail: string;
}

export interface SeoGuideStep {
  title: string;
  description: string;
}

export interface PublicSeoRouteConfig {
  path: PublicSeoRoutePath;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  lead: string;
  ctaPrimaryLabel: string;
  schemaType: 'WebApplication' | 'VideoGame' | 'HowTo';
  highlights: SeoGuideHighlight[];
  steps: SeoGuideStep[];
  faqs: SeoFaqItem[];
}

export const LANDING_FAQS: SeoFaqItem[] = [
  {
    question: 'Preciso de computador potente para rodar os jogos na live do TikTok?',
    answer:
      'Não. A plataforma roda direto no navegador no computador (Windows ou Mac) e no celular Android ou iPhone, com visualização compatível com OBS Studio, TikTok LIVE Studio e captura em tela cheia.',
  },
  {
    question: 'Como o chat e os presentes controlam a Torre da Comunidade e a Torre Espiral?',
    answer:
      'Na Torre da Comunidade, compartilhamentos, curtidas individuais e presentes lançam drones construtores e bombas em tempo real numa parede de 3.000 blocos. Na Torre Espiral, novos seguidores, compartilhamentos, curtidas e presentes movimentam o personagem entre os 2.000 degraus.',
  },
  {
    question: 'Como funcionam o bônus de cadastro e os planos de horas para transmitir ao vivo?',
    answer:
      'Ao realizar seu primeiro cadastro, você ganha automaticamente 1 hora gratuita de LIVE para começar. Para contratar saldo adicional com descontos progressivos: 1h por R$ 0,99 (sem desconto), 3h por R$ 2,82 (5% OFF), 6h por R$ 5,35 (10% OFF), 12h por R$ 10,10 (15% OFF), 24h por R$ 19,01 (20% OFF) ou 48h por R$ 35,64 (25% OFF). O saldo pago é liberado automaticamente após a confirmação.',
  },
  {
    question: 'Meu saldo de horas é descontado quando não estou transmitindo?',
    answer:
      'Não. As horas só são consumidas enquanto a transmissão ao vivo está conectada dentro de um jogo, com pausa automática em caso de oscilação de internet.',
  },
  {
    question: 'Posso configurar quais presentes ajudam ou atrapalham na Torre Espiral 3D?',
    answer:
      'Sim. Na aba de configuração da Torre você escolhe os presentes e quantidades que somam degraus para o Herói ou derrubam degraus para o Vilão, além de ajustar câmera, tema e chroma key.',
  },
  {
    question: 'Precisa baixar algum programa pesado para começar?',
    answer:
      'Não é necessário instalar executáveis. Você pode operar direto pelo navegador ou instalar o Level Up como aplicativo web (PWA) na tela inicial do seu celular ou desktop.',
  },
];

export const PUBLIC_SEO_ROUTES: Record<PublicSeoRoutePath, PublicSeoRouteConfig> = {
  '/': {
    path: '/',
    title: 'Level Up Live — Jogos Interativos para TikTok Live',
    description:
      'Jogos interativos para TikTok Live: Batle Tik Tok, Torre da Comunidade e Torre Espiral 3D. 1º cadastro ganha 1h de LIVE grátis e planos a partir de R$ 0,99.',
    eyebrow: '1 Hora Grátis no 1º Cadastro · Planos a partir de R$ 0,99',
    h1: 'Jogos interativos onde o chat decide quem vence',
    lead: 'Transforme sua live em um show interativo com Batle Tik Tok, Torre da Comunidade de 3.000 blocos e Torre Espiral de 2.000 degraus. Cada compartilhamento, curtida e presente movimenta a partida ao vivo.',
    ctaPrimaryLabel: 'Criar Conta e Ganhar 1h Grátis',
    schemaType: 'WebApplication',
    highlights: [],
    steps: [],
    faqs: LANDING_FAQS,
  },
  '/planos': {
    path: '/planos',
    title: 'Planos e Vantagens — Level Up Live',
    description:
      'Compare todos os planos sob demanda do Level Up Live para TikTok Live: primeiro cadastro ganha 1 hora grátis e pacotes de 1h a 48h a partir de R$ 0,99 com descontos progressivos de até 25% OFF.',
    eyebrow: '1ª Hora Grátis no Cadastro · Descontos Progressivos até 25% OFF',
    h1: 'Planos e Vantagens — Level Up Live',
    lead: 'Escolha a quantidade ideal de horas para suas lives interativas no TikTok com descontos progressivos automáticos. Todos os planos liberam acesso completo aos jogos, Level Up Studio e só consomem saldo enquanto você estiver ao vivo.',
    ctaPrimaryLabel: 'Criar Conta e Contratar',
    schemaType: 'WebApplication',
    highlights: [],
    steps: [],
    faqs: LANDING_FAQS,
  },
  '/torre-espiral-3d': {
    path: '/torre-espiral-3d',
    title: 'Torre Espiral 3D — Jogo para TikTok Live | Level Up Live',
    description:
      'Escale 2.000 degraus na Torre Espiral 3D para TikTok Live. Seguidores, compartilhamentos e presentes movem herói e vilão em tempo real. Planos a partir de R$ 0,99.',
    eyebrow: 'Jogo 3D Interativo · 2.000 Degraus até as Nuvens',
    h1: 'Torre Espiral 3D para TikTok Live',
    lead: 'Transforme presentes, novos seguidores e compartilhamentos em movimento real numa torre vertical de 2.000 plataformas. Alcance o topo e resista por 10 segundos ao vivo para vencer.',
    ctaPrimaryLabel: 'Jogar Torre Espiral 3D',
    schemaType: 'VideoGame',
    highlights: [
      {
        label: 'Percurso completo',
        value: '2.000 degraus',
        detail: 'Subida contínua em espiral 3D do chão até o pódio final nas nuvens.',
      },
      {
        label: 'Disputa Herói vs. Vilão',
        value: 'Presentes em tempo real',
        detail: 'Regras configuráveis para impulsionar o personagem ou derrubar plataformas.',
      },
      {
        label: 'Transmissão flexível',
        value: 'Vertical e Horizontal',
        detail: 'Compatível com celular, OBS Studio, TikTok LIVE Studio e modo tela cheia.',
      },
    ],
    steps: [
      {
        title: '1. Cadastre-se (ganhe 1h grátis) e conecte a live',
        description:
          'Crie sua conta para receber 1 hora gratuita de LIVE ou escolha um plano de horas (a partir de R$ 0,99), informe seu @ e clique em SINCRONIZAR TIKTOK enquanto estiver ao vivo.',
      },
      {
        title: '2. Personalize os presentes e a câmera',
        description:
          'Defina quais presentes sobem ou descem degraus, ajuste o layout vertical 9:16 ou horizontal 16:9 e ative sua câmera se desejar.',
      },
      {
        title: '3. Dispute até o degrau 2.000 com o chat',
        description:
          'Cada seguidor, curtida e presente reage instantaneamente na tela com placar de apoiadores e áudio ativo.',
      },
    ],
    faqs: [
      {
        question: 'Como o espectador ajuda ou atrapalha na Torre Espiral 3D?',
        answer:
          'Seguidores, compartilhamentos e presentes positivos fazem o personagem subir degraus. Presentes definidos para o Vilão empurram para baixo e deixam a corrida até o topo mais acirrada.',
      },
      {
        question: 'Como o jogo termina e declara vitória na Torre Espiral 3D?',
        answer:
          'Ao alcançar a plataforma 2.000 nas nuvens, inicia uma contagem regressiva final de 10 segundos. Se permanecer no topo até zerar, a vitória dos Heróis é registrada e você pode iniciar nova partida em um clique.',
      },
      {
        question: 'Consigo jogar pelo controle manual além das interações da live?',
        answer:
          'Sim. Você pode usar teclado ou joystick virtual na tela enquanto o chat envia presentes e interações simultaneamente.',
      },
    ],
  },
  '/como-usar-na-live': {
    path: '/como-usar-na-live',
    title: 'Como Fazer Live Interativa com Jogos no TikTok | Level Up',
    description:
      'Aprenda passo a passo como conectar jogos interativos na sua live do TikTok pelo celular, OBS Studio ou TikTok LIVE Studio com planos a partir de R$ 0,99.',
    eyebrow: 'Guia Completo · Celular, OBS e TikTok LIVE Studio',
    h1: 'Como colocar jogos interativos na sua live do TikTok',
    lead: 'Configure sua conta Level Up Live em menos de dois minutos e transforme curtidas, comentários e presentes do TikTok em partidas ao vivo sem complicação.',
    ctaPrimaryLabel: 'Criar Conta e Contratar Horas',
    schemaType: 'HowTo',
    highlights: [
      {
        label: 'Tempo de configuração',
        value: 'Menos de 2 min',
        detail: 'Sem instalar programas pesados ou plugins complexos no computador.',
      },
      {
        label: 'Planos sob demanda',
        value: 'A partir de R$ 0,99',
        detail: '1h grátis no primeiro cadastro e pacotes de 1h a 48h com até 25% OFF.',
      },
      {
        label: 'Estabilidade ao vivo',
        value: 'Reconexão automática',
        detail: 'Pausa inteligente de horas se houver oscilação na sua conexão.',
      },
    ],
    steps: [
      {
        title: '1. Cadastre sua conta e ganhe 1h grátis',
        description:
          'Acesse a plataforma pelo navegador ou app instalado, crie sua conta para ganhar 1 hora de LIVE gratuita e contrate mais horas quando precisar (1h a 48h) via PIX ou cartão.',
      },
      {
        title: '2. Inicie sua transmissão no TikTok',
        description:
          'Abra sua live pelo aplicativo do TikTok no celular, TikTok LIVE Studio ou OBS antes de clicar para sincronizar.',
      },
      {
        title: '3. Clique em SINCRONIZAR TIKTOK',
        description:
          'Digite seu @ de transmissão, clique em SINCRONIZAR TIKTOK para validar a sala ao vivo e depois clique em INICIAR LIVE.',
      },
      {
        title: '4. Capture a tela no formato da sua live',
        description:
          'Use o modo Vertical (9:16) para lives no celular/TikTok LIVE Studio ou Horizontal (16:9) com câmera dividida integrada.',
      },
    ],
    faqs: [
      {
        question: 'Preciso estar ao vivo no TikTok antes de clicar em Sincronizar?',
        answer:
          'Sim. A validação ao vivo confirma que seu canal tem uma transmissão aberta naquele momento para conectar os comentários, curtidas, seguidores e presentes sem desperdício de saldo.',
      },
      {
        question: 'Funciona direto no celular sem computador?',
        answer:
          'Sim. Você pode instalar o Level Up na tela inicial do Android ou iPhone e operar os jogos direto pelo aparelho em tela cheia.',
      },
      {
        question: 'Posso trocar a conta do TikTok vinculada depois?',
        answer:
          'Sim. Basta informar o novo @ na barra de transmissão e clicar em SINCRONIZAR TIKTOK antes de iniciar sua próxima live.',
      },
    ],
  },
};

export const DEDICATED_GUIDE_PATHS: readonly PublicGuideRoutePath[] = [
  '/torre-espiral-3d',
  '/como-usar-na-live',
];

export const KNOWN_PUBLIC_SEO_PATHS: readonly PublicSeoRoutePath[] = [
  '/',
  '/planos',
  '/torre-espiral-3d',
  '/como-usar-na-live',
];

export function isKnownPublicSeoPath(pathname: string): boolean {
  const clean = pathname.trim().replace(/\/+$/, '') || '/';
  return (KNOWN_PUBLIC_SEO_PATHS as readonly string[]).includes(clean);
}

export function resolveDirectAuthRoute(pathname: string): 'login' | 'register' | null {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  if (clean === '/cadastro' || clean === '/register') return 'register';
  if (clean === '/login' || clean === '/entrar') return 'login';
  return null;
}

export function normalizePublicRoutePath(pathname: string): PublicSeoRoutePath {
  const clean = pathname.trim().replace(/\/+$/, '') || '/';
  if (clean === '/planos') return '/planos';
  if (clean === '/torre-espiral-3d') return '/torre-espiral-3d';
  if (clean === '/como-usar-na-live') return '/como-usar-na-live';
  return '/';
}

export function getPublicSeoRouteConfig(pathname: string): PublicSeoRouteConfig {
  return PUBLIC_SEO_ROUTES[normalizePublicRoutePath(pathname)];
}

export function buildRouteStructuredData(pathname: string, origin: string): Record<string, unknown>[] {
  const safeOrigin = origin.trim().replace(/\/+$/, '') || 'https://leveluplive.com.br';
  const cfg = getPublicSeoRouteConfig(pathname);
  const canonicalUrl = cfg.path === '/' ? `${safeOrigin}/` : `${safeOrigin}${cfg.path}`;

  const graph: Record<string, unknown>[] = [];

  if (cfg.schemaType === 'WebApplication') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Level Up Live',
      url: canonicalUrl,
      applicationCategory: 'GameApplication',
      operatingSystem: 'All',
      inLanguage: 'pt-BR',
      description: cfg.description,
      image: `${safeOrigin}/tiktok-app-icon-1024x1024.png`,
      offers: {
        '@type': 'Offer',
        price: '0.99',
        priceCurrency: 'BRL',
      },
    });
  } else if (cfg.schemaType === 'VideoGame') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'VideoGame',
      name: cfg.h1,
      url: canonicalUrl,
      applicationCategory: 'GameApplication',
      operatingSystem: 'All',
      gamePlatform: ['Web Browser', 'TikTok Live', 'Android', 'iOS'],
      inLanguage: 'pt-BR',
      description: cfg.description,
      image: `${safeOrigin}/images/hero-arena-1200.v1.webp`,
      offers: {
        '@type': 'Offer',
        price: '0.99',
        priceCurrency: 'BRL',
      },
    });
  } else {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: cfg.h1,
      description: cfg.description,
      inLanguage: 'pt-BR',
      totalTime: 'PT2M',
      step: cfg.steps.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: step.description,
      })),
    });
  }

  if (cfg.path !== '/') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Início',
          item: `${safeOrigin}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: cfg.h1,
          item: canonicalUrl,
        },
      ],
    });
  }

  if (cfg.faqs.length > 0) {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: cfg.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return graph;
}
