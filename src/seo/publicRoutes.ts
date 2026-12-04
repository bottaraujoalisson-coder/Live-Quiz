export type PublicSeoRoutePath =
  | '/'
  | '/planos'
  | '/torre-espiral-3d'
  | '/quiz-tiktok-live'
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
    question: 'Como o chat e os presentes controlam a Torre Espiral 3D e o Quiz?',
    answer:
      'Na Torre Espiral 3D, novos seguidores, compartilhamentos, curtidas e presentes configurados movimentam o personagem entre os 2.000 degraus em tempo real. No Quiz Heróis vs. Vilão, os espectadores votam digitando A, B ou C no chat ou enviando presentes.',
  },
  {
    question: 'Como funcionam os planos de horas para transmitir ao vivo?',
    answer:
      'Toda transmissão requer a contratação de um dos planos pagos via PIX: 1h por R$ 2,99 (0% OFF), 3h por R$ 8,52 (5% OFF), 6h por R$ 16,14 (10% OFF), 12h por R$ 28,68 (20% OFF), 24h por R$ 50,16 (30% OFF) ou 48h por R$ 85,92 (40% OFF). O saldo é liberado automaticamente após a confirmação do pagamento.',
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
      'Jogos interativos para TikTok Live: Torre Espiral 3D com 2.000 degraus e Quiz Heróis vs. Vilão pelo chat em tempo real. Planos a partir de R$ 2,99.',
    eyebrow: 'Planos a partir de R$ 2,99 · Jogos ao Vivo no TikTok Live',
    h1: 'Jogos interativos onde o chat decide quem vence',
    lead: 'Escale a Torre Espiral 3D de 2.000 degraus ou enfrente o Vilão no Quiz Heróis vs. Vilão com 500 perguntas. Cada comentário, curtida e presente movimenta a partida ao vivo.',
    ctaPrimaryLabel: 'Criar Conta e Escolher Plano',
    schemaType: 'WebApplication',
    highlights: [],
    steps: [],
    faqs: LANDING_FAQS,
  },
  '/planos': {
    path: '/planos',
    title: 'Planos e Vantagens — Level Up Live',
    description:
      'Compare todos os planos sob demanda do Level Up Live para TikTok Live: pacotes de 1h a 48h a partir de R$ 2,99 com até 40% de desconto por hora e PIX imediato.',
    eyebrow: 'Planos Sob Demanda · Sem Mensalidade · Até 40% OFF',
    h1: 'Planos e Vantagens — Level Up Live',
    lead: 'Escolha a quantidade ideal de horas para suas lives interativas no TikTok. Todos os planos liberam acesso completo aos 3 jogos, Level Up Studio e só consomem saldo enquanto você estiver ao vivo.',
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
      'Escale 2.000 degraus na Torre Espiral 3D para TikTok Live. Seguidores, compartilhamentos e presentes movem herói e vilão em tempo real. Planos a partir de R$ 2,99.',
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
        title: '1. Contrate seu plano e conecte a live',
        description:
          'Crie sua conta, escolha um plano de horas (a partir de R$ 2,99), informe seu @ e clique em SINCRONIZAR TIKTOK enquanto estiver ao vivo.',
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
  '/quiz-tiktok-live': {
    path: '/quiz-tiktok-live',
    title: 'Quiz Heróis vs. Vilão para TikTok Live | Level Up Live',
    description:
      'Quiz interativo para TikTok Live com 500 perguntas, voto A, B ou C direto no chat, narração por voz e placar ao vivo. Planos a partir de R$ 2,99.',
    eyebrow: 'Quiz Interativo · 500 Perguntas · Votação no Chat',
    h1: 'Quiz Heróis vs. Vilão para TikTok Live',
    lead: 'Engaje sua audiência em baterias de 10 rodadas rápidas de 20 segundos. Seus espectadores respondem digitando A, B ou C no chat ou enviando presentes com narração automática em português.',
    ctaPrimaryLabel: 'Abrir Quiz Ao Vivo',
    schemaType: 'VideoGame',
    highlights: [
      {
        label: 'Banco completo',
        value: '500 perguntas',
        detail: 'Dez categorias variadas com sorteio inteligente sem repetição na bateria.',
      },
      {
        label: 'Votação instantânea',
        value: 'A, B ou C no chat',
        detail: 'Cada usuário vota direto pelos comentários ou multiplica votos com presentes.',
      },
      {
        label: 'Apresentação automática',
        value: 'Narração + Pódios',
        detail: 'Leitura automática das perguntas, música de game show e ranking de quem mais acertou.',
      },
    ],
    steps: [
      {
        title: '1. Escolha tema, posição e voz',
        description:
          'Selecione visual escuro, claro ou chroma key para sobrepor na sua câmera do OBS/TikTok LIVE Studio e escolha o narrador em português.',
      },
      {
        title: '2. Sincronize seu @ ao vivo',
        description:
          'Com a live aberta no TikTok, valide seu usuário para conectar o chat em tempo real e iniciar a bateria de 10 rodadas.',
      },
      {
        title: '3. O chat enfrenta o Vilão a cada rodada',
        description:
          'Se a opção correta vencer na votação dentro dos 20 segundos, os Heróis pontuam. Caso contrário, o Vilão leva a rodada.',
      },
    ],
    faqs: [
      {
        question: 'Como funcionam os votos pelo chat no Quiz Heróis vs. Vilão?',
        answer:
          'Durante os 20 segundos da pergunta, os espectadores digitam apenas A, B ou C no chat da live. A barra mostra a porcentagem ao vivo antes da revelação da resposta.',
      },
      {
        question: 'O Quiz funciona com chroma key para OBS e TikTok LIVE Studio?',
        answer:
          'Sim. Você pode escolher o tema Chroma Key para recortar o fundo e posicionar o painel de perguntas sobre sua webcam ou gameplay.',
      },
      {
        question: 'O Quiz lê as perguntas automaticamente em voz alta?',
        answer:
          'Sim. Você pode ativar a narração em português nas configurações para que cada pergunta seja lida automaticamente quando a rodada começa.',
      },
    ],
  },
  '/como-usar-na-live': {
    path: '/como-usar-na-live',
    title: 'Como Fazer Live Interativa com Jogos no TikTok | Level Up',
    description:
      'Aprenda passo a passo como conectar jogos interativos na sua live do TikTok pelo celular, OBS Studio ou TikTok LIVE Studio com planos a partir de R$ 2,99.',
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
        value: 'A partir de R$ 2,99',
        detail: 'Pacotes de 1h a 48h com até 40% de desconto e contagem somente ao vivo.',
      },
      {
        label: 'Estabilidade ao vivo',
        value: 'Reconexão automática',
        detail: 'Pausa inteligente de horas se houver oscilação na sua conexão.',
      },
    ],
    steps: [
      {
        title: '1. Cadastre sua conta e contrate um plano',
        description:
          'Acesse a plataforma pelo navegador ou app instalado, crie sua conta e escolha um dos planos de horas pagos (1h a 48h) via PIX.',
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
  '/quiz-tiktok-live',
  '/como-usar-na-live',
];

export function normalizePublicRoutePath(pathname: string): PublicSeoRoutePath {
  const clean = pathname.trim().replace(/\/+$/, '') || '/';
  if (clean === '/planos') return '/planos';
  if (clean === '/torre-espiral-3d') return '/torre-espiral-3d';
  if (clean === '/quiz-tiktok-live') return '/quiz-tiktok-live';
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
        price: '2.99',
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
        price: '2.99',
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
