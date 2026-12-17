export type PublicSeoRoutePath =
  | '/'
  | '/planos'
  | '/batle-tik-tok'
  | '/furia-na-granja'
  | '/torre-da-comunidade'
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
  navLabel: string;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  lead: string;
  ctaPrimaryLabel: string;
  schemaType: 'WebApplication' | 'VideoGame' | 'HowTo';
  genre?: string[];
  ogImagePath: string;
  ogImageAlt: string;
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
    question: 'Quais jogos interativos para TikTok Live estão disponíveis na Level Up Live?',
    answer:
      'Você tem acesso a quatro jogos interativos ao vivo: Batle Tik Tok (arena X1 de moedas e curtidas com Top 10 diário e semanal), Fúria na Granja 3D (celeiro em primeira pessoa com 10.000 ovos e aspirador de ovos), Torre da Comunidade (parede de 3.000 blocos com drones e bombas) e Torre Espiral 3D (corrida vertical de 2.000 degraus até as nuvens).',
  },
  {
    question: 'Como o chat e os presentes controlam a Torre da Comunidade e a Torre Espiral?',
    answer:
      'Na Torre da Comunidade, compartilhamentos, curtidas individuais e presentes lançam drones construtores e bombas em tempo real numa parede de 3.000 blocos. Na Torre Espiral, novos seguidores, compartilhamentos, curtidas e presentes movimentam o personagem entre os 2.000 degraus.',
  },
  {
    question: 'Como funcionam o bônus de cadastro e os planos de horas para transmitir ao vivo?',
    answer:
      'Ao realizar seu primeiro cadastro, você ganha automaticamente 1 hora gratuita de LIVE para começar. Para contratar saldo adicional com descontos progressivos: 1h por R$ 0,99 (sem desconto), 3h por R$ 2,82 (5% OFF), 6h por R$ 5,35 (10% OFF), 12h por R$ 10,10 (15% OFF), 24h por R$ 19,01 (20% OFF) ou 48h por R$ 35,64 (25% OFF). O saldo pago é liberado automaticamente após a confirmação via PIX ou cartão.',
  },
  {
    question: 'Meu saldo de horas é descontado quando não estou transmitindo?',
    answer:
      'Não. As horas só são consumidas enquanto a transmissão ao vivo está conectada dentro de um jogo, com pausa automática em caso de oscilação de internet.',
  },
  {
    question: 'Posso configurar quais presentes ajudam ou atrapalham nos jogos?',
    answer:
      'Sim. No Level Up Studio você personaliza quais presentes do catálogo do TikTok ajudam os Heróis ou os Vilões, além de ajustar câmera dividida, formato vertical 9:16 ou horizontal 16:9 e integração com LivePix.',
  },
  {
    question: 'Precisa baixar algum programa pesado para começar?',
    answer:
      'Não é necessário instalar executáveis. Você pode operar direto pelo navegador, usar o link de captura Browser Source no TikTok LIVE Studio/OBS ou instalar o Level Up como aplicativo web (PWA) na tela inicial do seu celular ou desktop.',
  },
];

export const PUBLIC_SEO_ROUTES: Record<PublicSeoRoutePath, PublicSeoRouteConfig> = {
  '/': {
    path: '/',
    navLabel: 'Início',
    title: 'Level Up Live — Jogos Interativos para TikTok Live',
    description:
      'Jogos interativos para TikTok Live: Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade e Torre Espiral 3D. 1h grátis no cadastro e planos desde R$ 0,99.',
    eyebrow: '1 Hora Grátis no 1º Cadastro · Planos a partir de R$ 0,99',
    h1: 'Jogos interativos onde o chat decide quem vence',
    lead: 'Transforme sua live em um show interativo com Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade de 3.000 blocos e Torre Espiral de 2.000 degraus. Cada compartilhamento, curtida e presente movimenta a partida ao vivo.',
    ctaPrimaryLabel: 'Criar Conta e Ganhar 1h Grátis',
    schemaType: 'WebApplication',
    ogImagePath: '/images/hero-arena-1200.v1.webp',
    ogImageAlt: 'Level Up Live — Jogos interativos em tempo real para TikTok Live',
    highlights: [],
    steps: [],
    faqs: LANDING_FAQS,
  },
  '/planos': {
    path: '/planos',
    navLabel: 'Planos e Vantagens',
    title: 'Planos e Preços para TikTok Live — Level Up Live',
    description:
      'Compare os planos de horas do Level Up Live para TikTok Live: 1h grátis no cadastro e pacotes de 1h a 48h desde R$ 0,99 com até 25% OFF via PIX.',
    eyebrow: '1ª Hora Grátis no Cadastro · Descontos Progressivos até 25% OFF',
    h1: 'Planos sob demanda com descontos progressivos até 25% OFF',
    lead: 'Escolha a quantidade ideal de horas para suas lives interativas no TikTok com descontos progressivos automáticos. Todos os planos liberam acesso completo aos 4 jogos, Level Up Studio e só consomem saldo enquanto você estiver ao vivo.',
    ctaPrimaryLabel: 'Criar Conta e Contratar',
    schemaType: 'WebApplication',
    ogImagePath: '/images/hero-arena-1200.v1.webp',
    ogImageAlt: 'Planos sob demanda de horas para jogos interativos no TikTok Live — Level Up Live',
    highlights: [],
    steps: [],
    faqs: LANDING_FAQS,
  },
  '/batle-tik-tok': {
    path: '/batle-tik-tok',
    navLabel: 'Batle Tik Tok',
    title: 'Batle Tik Tok para TikTok Live — Arena Ao Vivo | Level Up',
    description:
      'Disputa ao vivo de moedas e curtidas no TikTok Live com Top 10 em tempo real, fogos de presentes e rankings diário e semanal. 1h grátis no cadastro.',
    eyebrow: 'Arena Competitiva ao Vivo · Moedas, Curtidas e Ranking Top 10',
    h1: 'Batle Tik Tok para TikTok Live',
    lead: 'Coloque seus espectadores frente a frente em disputas eletrizantes de moedas e curtidas com placar animado em tempo real, fogos de presentes, pódio Top 10 e rankings diário e semanal.',
    ctaPrimaryLabel: 'Jogar Batle Tik Tok',
    schemaType: 'VideoGame',
    genre: ['Interactive Live Game', 'Casual', 'Arcade'],
    ogImagePath: '/images/hero-arena-1200.v1.webp',
    ogImageAlt: 'Batle Tik Tok — Arena ao vivo de moedas e curtidas para TikTok Live',
    highlights: [
      {
        label: 'Disputa em tempo real',
        value: 'Moedas × Curtidas',
        detail: 'Cada presente e curtida atualiza o placar ao vivo com alertas visuais de ultrapassagem e virada.',
      },
      {
        label: 'Retenção de audiência',
        value: 'Top 10 Diário e Semanal',
        detail: 'Pódio com fotos dos maiores apoiadores da live, mantendo a comunidade competindo durante toda a semana.',
      },
      {
        label: 'Pronto para transmissão',
        value: 'Vertical 9:16 e Browser Source',
        detail: 'Capture facilmente pelo celular, OBS Studio ou TikTok LIVE Studio com link direto em alta definição.',
      },
    ],
    steps: [
      {
        title: '1. Cadastre-se e sincronize seu @ do TikTok',
        description:
          'Crie sua conta com 1 hora grátis de LIVE, abra sua transmissão no TikTok e clique em SINCRONIZAR TIKTOK para conectar curtidas e presentes em tempo real.',
      },
      {
        title: '2. Personalize os rankings e câmera',
        description:
          'Configure o tempo de rodada, ative o ranking diário/semanal e posicione sua câmera dividida ou widget LivePix direto pelo estúdio.',
      },
      {
        title: '3. Incentive viradas ao vivo no chat',
        description:
          'A cada combo de presentes ou sequência de curtidas, os efeitos visuais destacam os líderes do Top 10 e impulsionam novas interações na live.',
      },
    ],
    faqs: [
      {
        question: 'Como funciona o placar do Batle Tik Tok durante a live?',
        answer:
          'O jogo contabiliza automaticamente as moedas enviadas em presentes e as curtidas dos espectadores, exibindo barras reativas, alertas de virada e tabelas Top 10 atualizadas instantaneamente.',
      },
      {
        question: 'Os rankings diário e semanal ficam salvos entre as lives?',
        answer:
          'Sim. Os recordes diários e semanais de moedas e curtidas ficam registrados na sua conta para você premiar os maiores apoiadores da semana.',
      },
      {
        question: 'Posso usar o Batle Tik Tok no TikTok LIVE Studio ou direto no celular?',
        answer:
          'Sim. Ele funciona tanto em tela cheia no celular quanto via Browser Source no TikTok LIVE Studio e OBS Studio, sem precisar instalar programas pesados.',
      },
    ],
  },
  '/furia-na-granja': {
    path: '/furia-na-granja',
    navLabel: 'Fúria na Granja 3D',
    title: 'Fúria na Granja 3D para TikTok Live | Level Up Live',
    description:
      'Jogue Fúria na Granja 3D no TikTok Live: 10.000 ovos no celeiro, galinhas vilãs e fazendeiros com aspirador controlados por presentes e curtidas ao vivo.',
    eyebrow: 'Jogo 3D em Primeira Pessoa · 10.000 Ovos no Celeiro · 9:16',
    h1: 'Fúria na Granja 3D para TikTok Live',
    lead: 'Entre no celeiro 3D em primeira pessoa com o Aspirador de Ovos. Enquanto presentes dos Vilões soltam galinhas para lotar o chão até 20.000 ovos, os Heróis convocam fazendeiros turbo para zerar o placar ao vivo.',
    ctaPrimaryLabel: 'Jogar Fúria na Granja 3D',
    schemaType: 'VideoGame',
    genre: ['3D Action', 'Interactive Live Game', 'First-Person'],
    ogImagePath: '/images/hero-arena-1200.v1.webp',
    ogImageAlt: 'Fúria na Granja 3D — Celeiro interativo Heróis vs. Vilões para TikTok Live',
    highlights: [
      {
        label: 'Desafio contínuo',
        value: '10.000 Ovos Iniciais',
        detail: 'Os Heróis vencem ao zerar os ovos com o aspirador; os Vilões vencem ao lotar o celeiro até 20.000 ovos.',
      },
      {
        label: 'Interações do chat',
        value: 'Curtidas, Shares e Presentes',
        detail: '100 curtidas aplicam lentidão (-50% por 5s) e +5 ovos; 3 compartilhamentos dão turbo (+50% por 5s) e -5 ovos.',
      },
      {
        label: 'Controle fluido PC e Mobile',
        value: 'Joystick 3D + WASD',
        detail: 'Movimentação ágil em primeira pessoa no celular com joystick virtual responsivo ou no computador com teclado e mouse.',
      },
    ],
    steps: [
      {
        title: '1. Conecte sua live do TikTok ao celeiro 3D',
        description:
          'Crie sua conta (1 hora grátis no 1º cadastro), informe seu @ ao vivo e inicie a partida em formato vertical 9:16 otimizado para lives.',
      },
      {
        title: '2. Personalize os 5 presentes de Vilões e Heróis',
        description:
          'Escolha os presentes do catálogo oficial do TikTok que disparam de 12 a 3.000 ovos por presente, além de combos multiplicadores de até ×3.',
      },
      {
        title: '3. Aspire ovos ao vivo enquanto o público decide a rodada',
        description:
          'Ande pelo celeiro aspirando ovos em tempo real enquanto galinhas saem dos ninhos e fazendeiros aliados entram em ação com a foto dos doadores.',
      },
    ],
    faqs: [
      {
        question: 'Como curtidas e compartilhamentos afetam o jogador em Fúria na Granja 3D?',
        answer:
          'Por padrão, a cada 100 curtidas o personagem fica 50% mais lento por 5 segundos e o celeiro recebe +5 ovos. A cada 3 compartilhamentos o jogador ganha +50% de velocidade por 5 segundos e remove 5 ovos.',
      },
      {
        question: 'Posso jogar Fúria na Granja 3D no celular com joystick?',
        answer:
          'Sim. O jogo conta com joystick virtual na tela com velocidade total equivalente ao teclado (WASD) e giro de câmera por toque simultâneo.',
      },
      {
        question: 'O que acontece quando o placar chega a 0 ou 20.000 ovos?',
        answer:
          'É declarada a vitória dos Heróis (0 ovos) ou dos Vilões (20.000 ovos), o placar de rodadas é atualizado e uma contagem regressiva automática de 10 segundos inicia a próxima rodada.',
      },
    ],
  },
  '/torre-da-comunidade': {
    path: '/torre-da-comunidade',
    navLabel: 'Torre da Comunidade',
    title: 'Torre da Comunidade — 3.000 Blocos no TikTok Live | Level Up',
    description:
      'Construa ou derrube 3.000 blocos ao vivo na Torre da Comunidade para TikTok Live: drones, bombas, presentes e curtidas em tempo real. 1h grátis.',
    eyebrow: 'Batalha de Construção ao Vivo · 3.000 Blocos · Drones vs. Bombas',
    h1: 'Torre da Comunidade para TikTok Live',
    lead: 'Sua audiência se divide entre Construtores e Destruidores em uma disputa épica de 3.000 blocos até o espaço. Presentes, curtidas e compartilhamentos lançam drones construtores e bombas em tempo real.',
    ctaPrimaryLabel: 'Jogar Torre da Comunidade',
    schemaType: 'VideoGame',
    genre: ['Interactive Live Game', 'Strategy', 'Arcade'],
    ogImagePath: '/images/tower-cover-1000.v1.webp',
    ogImageAlt: 'Torre da Comunidade — Jogo interativo de 3.000 blocos para TikTok Live',
    highlights: [
      {
        label: 'Escala massiva',
        value: '3.000 Blocos ao Vivo',
        detail: 'Cada bloco construído ou explodido atualiza o progresso visual da torre com efeitos sonoros e animações.',
      },
      {
        label: 'Times na live',
        value: 'Construtores × Destruidores',
        detail: '5 faixas configuráveis de presentes para cada lado (de 1 a 200 moedas), mantendo o chat engajado o tempo todo.',
      },
      {
        label: 'Visual pronto para live',
        value: 'HUD Vertical 9:16',
        detail: 'Exibe foto dos maiores apoiadores, maior combo, placar de rodadas e espaço integrado para câmera do criador.',
      },
    ],
    steps: [
      {
        title: '1. Crie sua conta e abra a Torre da Comunidade',
        description:
          'Ganhe 1 hora gratuita no primeiro cadastro, selecione a Torre da Comunidade e sincronize seu @ do TikTok ao vivo.',
      },
      {
        title: '2. Ajuste os presentes de Construtores e Destruidores',
        description:
          'Use o catálogo oficial do TikTok para trocar os ícones de cada faixa de moedas ou mantenha o balanceamento padrão da plataforma.',
      },
      {
        title: '3. Transmita a disputa bloco a bloco',
        description:
          'Use o link direto de captura 9:16 no TikTok LIVE Studio/OBS ou transmita em tela cheia no celular enquanto o chat disputa a vitória.',
      },
    ],
    faqs: [
      {
        question: 'Como os espectadores participam da Torre da Comunidade?',
        answer:
          'Compartilhamentos, curtidas e presentes dos Construtores acionam drones que adicionam blocos na parede. Presentes e interações dos Destruidores lançam bombas que derrubam blocos em tempo real.',
      },
      {
        question: 'Posso trocar quais presentes do TikTok ativam cada poder?',
        answer:
          'Sim. Você pode personalizar cada presente diretamente na aba de configurações do jogo usando o catálogo atualizado do TikTok.',
      },
      {
        question: 'O jogo mostra quem enviou os presentes na tela da live?',
        answer:
          'Sim. A HUD destaca em tempo real o apelido, foto de perfil, combo e ranking Top 3 de moedas e curtidas da transmissão.',
      },
    ],
  },
  '/torre-espiral-3d': {
    path: '/torre-espiral-3d',
    navLabel: 'Torre Espiral 3D',
    title: 'Torre Espiral 3D — Jogo para TikTok Live | Level Up Live',
    description:
      'Escale 2.000 degraus na Torre Espiral 3D para TikTok Live. Seguidores, compartilhamentos e presentes movem herói e vilão ao vivo. Planos desde R$ 0,99.',
    eyebrow: 'Jogo 3D Interativo · 2.000 Degraus até as Nuvens',
    h1: 'Torre Espiral 3D para TikTok Live',
    lead: 'Transforme presentes, novos seguidores e compartilhamentos em movimento real numa torre vertical de 2.000 plataformas. Alcance o topo e resista por 10 segundos ao vivo para vencer.',
    ctaPrimaryLabel: 'Jogar Torre Espiral 3D',
    schemaType: 'VideoGame',
    genre: ['3D Platformer', 'Interactive Live Game', 'Arcade'],
    ogImagePath: '/images/tower-cover-1000.v1.webp',
    ogImageAlt: 'Torre Espiral 3D — 2.000 degraus interativos para TikTok Live',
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
    navLabel: 'Como Usar na Live',
    title: 'Como Fazer Live com Jogos no TikTok | Level Up Live',
    description:
      'Aprenda passo a passo como colocar jogos interativos na sua live do TikTok pelo celular, OBS ou TikTok LIVE Studio. 1h grátis no cadastro e planos desde R$ 0,99.',
    eyebrow: 'Guia Completo · Celular, OBS e TikTok LIVE Studio',
    h1: 'Como colocar jogos interativos na sua live do TikTok',
    lead: 'Configure sua conta Level Up Live em menos de dois minutos e transforme curtidas, compartilhamentos e presentes do TikTok em partidas ao vivo no Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade e Torre Espiral 3D.',
    ctaPrimaryLabel: 'Criar Conta e Ganhar 1h Grátis',
    schemaType: 'HowTo',
    ogImagePath: '/images/hero-arena-1200.v1.webp',
    ogImageAlt: 'Passo a passo para colocar jogos interativos na live do TikTok com a Level Up Live',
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
          'Acesse a plataforma pelo navegador ou app instalado (PWA), crie sua conta para ganhar 1 hora de LIVE gratuita e contrate mais horas quando precisar (1h a 48h) via PIX ou cartão.',
      },
      {
        title: '2. Inicie sua transmissão no TikTok',
        description:
          'Abra sua live pelo aplicativo do TikTok no celular, TikTok LIVE Studio ou OBS antes de clicar para sincronizar.',
      },
      {
        title: '3. Clique em SINCRONIZAR TIKTOK',
        description:
          'Digite seu @ de transmissão, clique em SINCRONIZAR TIKTOK para validar a sala ao vivo e escolha um dos quatro jogos interativos.',
      },
      {
        title: '4. Capture a tela no formato da sua live',
        description:
          'Use o link exclusivo Browser Source 9:16 no TikTok LIVE Studio/OBS, o modo tela cheia no celular ou o layout 16:9 com câmera dividida integrada.',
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
          'Sim. Você pode instalar o Level Up na tela inicial do Android ou iPhone e operar todos os jogos direto pelo aparelho em tela cheia.',
      },
      {
        question: 'Como adicionar o jogo no TikTok LIVE Studio ou OBS Studio?',
        answer:
          'Dentro de cada jogo existe um botão para copiar o link exclusivo de captura em 9:16 (1080×1920). Basta adicionar uma fonte de navegador (Browser Source) com esse link.',
      },
    ],
  },
};

export const DEDICATED_GUIDE_PATHS: readonly PublicGuideRoutePath[] = [
  '/batle-tik-tok',
  '/furia-na-granja',
  '/torre-da-comunidade',
  '/torre-espiral-3d',
  '/como-usar-na-live',
];

export const KNOWN_PUBLIC_SEO_PATHS: readonly PublicSeoRoutePath[] = [
  '/',
  '/planos',
  '/batle-tik-tok',
  '/furia-na-granja',
  '/torre-da-comunidade',
  '/torre-espiral-3d',
  '/como-usar-na-live',
];

export function isKnownPublicSeoPath(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  return (KNOWN_PUBLIC_SEO_PATHS as readonly string[]).includes(clean);
}

export function resolveDirectAuthRoute(pathname: string): 'login' | 'register' | null {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  if (clean === '/cadastro' || clean === '/register') return 'register';
  if (clean === '/login' || clean === '/entrar') return 'login';
  return null;
}

export function normalizePublicRoutePath(pathname: string): PublicSeoRoutePath {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if ((KNOWN_PUBLIC_SEO_PATHS as readonly string[]).includes(clean)) {
    return clean as PublicSeoRoutePath;
  }
  return '/';
}

export function getPublicSeoRouteConfig(pathname: string): PublicSeoRouteConfig {
  return PUBLIC_SEO_ROUTES[normalizePublicRoutePath(pathname)];
}

const PLAN_OFFERS_SCHEMA = [
  { name: 'Pacote 1 Hora de LIVE', price: '0.99' },
  { name: 'Pacote 3 Horas de LIVE (5% OFF)', price: '2.82' },
  { name: 'Pacote 6 Horas de LIVE (10% OFF)', price: '5.35' },
  { name: 'Pacote 12 Horas de LIVE (15% OFF)', price: '10.10' },
  { name: 'Pacote 24 Horas de LIVE (20% OFF)', price: '19.01' },
  { name: 'Pacote 48 Horas de LIVE (25% OFF)', price: '35.64' },
] as const;

export function buildRouteStructuredData(pathname: string, origin: string): Record<string, unknown>[] {
  const safeOrigin = origin.trim().replace(/\/+$/, '') || 'https://leveluplive.com.br';
  const cfg = getPublicSeoRouteConfig(pathname);
  const canonicalUrl = cfg.path === '/' ? `${safeOrigin}/` : `${safeOrigin}${cfg.path}`;
  const orgId = `${safeOrigin}/#organization`;
  const websiteId = `${safeOrigin}/#website`;
  const webpageId = `${canonicalUrl}#webpage`;
  const imageUrl = `${safeOrigin}${cfg.ogImagePath}`;

  const graph: Record<string, unknown>[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': orgId,
      name: 'Level Up Live',
      url: `${safeOrigin}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${safeOrigin}/tiktok-app-icon-1024x1024.png`,
        width: 1024,
        height: 1024,
      },
      founder: {
        '@type': 'Person',
        name: 'Alisson Araújo Bott',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': websiteId,
      name: 'Level Up Live',
      url: `${safeOrigin}/`,
      inLanguage: 'pt-BR',
      publisher: { '@id': orgId },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': webpageId,
      url: canonicalUrl,
      name: cfg.title,
      description: cfg.description,
      inLanguage: 'pt-BR',
      isPartOf: { '@id': websiteId },
      about: { '@id': orgId },
      primaryImageOfPage: {
        '@type': 'ImageObject',
        url: imageUrl,
      },
    },
  ];

  if (cfg.schemaType === 'WebApplication') {
    const offersNode =
      cfg.path === '/planos'
        ? {
            '@type': 'AggregateOffer',
            lowPrice: '0.99',
            highPrice: '35.64',
            priceCurrency: 'BRL',
            offerCount: PLAN_OFFERS_SCHEMA.length,
            availability: 'https://schema.org/InStock',
            url: `${safeOrigin}/planos`,
            offers: PLAN_OFFERS_SCHEMA.map((item) => ({
              '@type': 'Offer',
              name: item.name,
              price: item.price,
              priceCurrency: 'BRL',
              availability: 'https://schema.org/InStock',
              url: `${safeOrigin}/planos`,
            })),
          }
        : {
            '@type': 'AggregateOffer',
            lowPrice: '0.99',
            highPrice: '35.64',
            priceCurrency: 'BRL',
            offerCount: PLAN_OFFERS_SCHEMA.length,
            availability: 'https://schema.org/InStock',
            url: `${safeOrigin}/planos`,
          };

    graph.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Level Up Live',
      url: canonicalUrl,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Web, Android, iOS, Windows, macOS',
      browserRequirements: 'Requires JavaScript and HTML5',
      inLanguage: 'pt-BR',
      description: cfg.description,
      image: imageUrl,
      publisher: { '@id': orgId },
      offers: offersNode,
    });
  } else if (cfg.schemaType === 'VideoGame') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'VideoGame',
      name: cfg.h1,
      url: canonicalUrl,
      genre: cfg.genre ?? ['Interactive Live Game', 'Arcade'],
      playMode: ['SinglePlayer', 'MultiPlayer'],
      gamePlatform: ['Web Browser', 'TikTok Live', 'Android', 'iOS'],
      inLanguage: 'pt-BR',
      description: cfg.description,
      image: imageUrl,
      publisher: { '@id': orgId },
      offers: {
        '@type': 'AggregateOffer',
        lowPrice: '0.99',
        highPrice: '35.64',
        priceCurrency: 'BRL',
        offerCount: PLAN_OFFERS_SCHEMA.length,
        availability: 'https://schema.org/InStock',
        url: `${safeOrigin}/planos`,
      },
    });
  } else {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: cfg.h1,
      description: cfg.description,
      image: imageUrl,
      inLanguage: 'pt-BR',
      totalTime: 'PT2M',
      step: cfg.steps.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: step.description,
        url: `${canonicalUrl}#passo-${index + 1}`,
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
          name: cfg.navLabel,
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
