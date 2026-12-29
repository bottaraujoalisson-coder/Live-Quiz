export type TutorialTopicId =
  | 'primeiro-acesso'
  | 'conectar-live'
  | 'celular-pc'
  | 'studio-config'
  | 'horas-pix';

export type TutorialActionTarget =
  | 'login'
  | 'register'
  | 'plans'
  | 'games'
  | 'live-config'
  | 'credits'
  | 'close';

export interface TutorialStepItem {
  id: string;
  badge: string;
  title: string;
  summary: string;
  bullets: string[];
  tip: string;
  iconKey:
    | 'rocket'
    | 'tiktok'
    | 'gamepad'
    | 'radio'
    | 'smartphone'
    | 'monitor'
    | 'camera'
    | 'sliders'
    | 'gift'
    | 'qr'
    | 'clock'
    | 'wallet'
    | 'shield';
  actionLabel?: string;
  actionTarget?: TutorialActionTarget;
}

export interface TutorialTopic {
  id: TutorialTopicId;
  shortLabel: string;
  title: string;
  subtitle: string;
  durationLabel: string;
  recommendedForFirstAccess?: boolean;
  steps: TutorialStepItem[];
}

export const TUTORIAL_TOPICS: TutorialTopic[] = [
  {
    id: 'primeiro-acesso',
    shortLabel: 'Primeiro Acesso',
    title: 'Guia Rápido de Primeiro Acesso',
    subtitle: 'Siga estes 4 passos para colocar sua primeira live interativa no ar em poucos minutos.',
    durationLabel: '2 min',
    recommendedForFirstAccess: true,
    steps: [
      {
        id: 'pa-1',
        badge: 'Passo 1 de 4 · Conta e Bônus',
        title: 'Entre com sua conta oficial do TikTok',
        summary:
          'O acesso ao Level Up Live é feito direto pelo login oficial do TikTok. Não precisa criar senha nova nem cadastrar cartão.',
        bullets: [
          'Seu primeiro acesso já libera 1 hora grátis (01:00:00) para testar todos os jogos.',
          'Seu saldo e suas configurações ficam vinculados com segurança ao seu perfil.',
          'Você pode abrir o site pelo navegador do celular ou instalar como App na tela inicial.',
        ],
        tip: 'Se você ainda não entrou, toque em "Entrar com TikTok" e autorize o acesso em segundos.',
        iconKey: 'rocket',
        actionLabel: 'Criar Conta / Entrar',
        actionTarget: 'register',
      },
      {
        id: 'pa-2',
        badge: 'Passo 2 de 4 · Vincular @',
        title: 'Confirme seu @ do TikTok no estúdio',
        summary:
          'Dentro de qualquer jogo, a barra superior "Conexão e Controle da Live" vincula o seu @ do TikTok à plataforma.',
        bullets: [
          'Digite apenas seu usuário sem espaços (ex.: @seuperfil) e clique em vincular.',
          'A vinculação protege sua conta e agiliza todas as próximas transmissões.',
          'Precisa trocar de @ depois? Nossa equipe de suporte ajuda pelo botão do WhatsApp.',
        ],
        tip: 'Confira se o @ digitado está idêntico ao da conta em que você vai abrir a live no TikTok.',
        iconKey: 'tiktok',
        actionLabel: 'Ir para Jogos',
        actionTarget: 'games',
      },
      {
        id: 'pa-3',
        badge: 'Passo 3 de 4 · Catálogo',
        title: 'Escolha o jogo ideal para o seu público',
        summary:
          'Todos os 4 jogos funcionam com o mesmo saldo de horas — você pode trocar de jogo quando quiser durante a live.',
        bullets: [
          'Batle Tik Tok: disputa X1 de moedas e curtidas com ranking diário e semanal.',
          'Fúria na Granja 3D: arena 3D vertical onde o público ajuda heróis ou vilões.',
          'Torre da Comunidade & Torre Espiral 3D: escalada cooperativa e desafios ao vivo.',
        ],
        tip: 'Dica de ouro: abra o jogo antes de iniciar a live para conhecer os botões sem gastar horas.',
        iconKey: 'gamepad',
        actionLabel: 'Explorar Catálogo',
        actionTarget: 'games',
      },
      {
        id: 'pa-4',
        badge: 'Passo 4 de 4 · Ao Vivo',
        title: 'Conecte à live e coloque na tela',
        summary:
          'Abra sua transmissão no TikTok primeiro. Depois, no painel do jogo, sincronize e coloque em Tela Cheia ou no TikTok LIVE Studio.',
        bullets: [
          'Toque em "Sincronizar TikTok" para validar que sua live está ativa.',
          'Toque em "Iniciar Live" para começar a receber curtidas, presentes e seguidores.',
          'No celular use "Tela Cheia"; no PC clique em "Copiar Link TikTok LIVE" (formato 9:16).',
        ],
        tip: 'Seu saldo de horas só começa a contar depois que a live estiver conectada e ativa.',
        iconKey: 'radio',
        actionLabel: 'Começar Agora',
        actionTarget: 'games',
      },
    ],
  },
  {
    id: 'conectar-live',
    shortLabel: 'Conectar Live',
    title: 'Como Conectar ao TikTok LIVE',
    subtitle: 'Entenda a ordem correta para sincronizar sem erros e proteger seu saldo.',
    durationLabel: '1 min',
    steps: [
      {
        id: 'cl-1',
        badge: 'Passo 1 de 3 · Preparação',
        title: 'Inicie a transmissão no TikTok antes',
        summary:
          'O conector oficial só consegue localizar sua sala quando a live já está aberta no aplicativo do TikTok ou no TikTok LIVE Studio.',
        bullets: [
          'Abra sua live no TikTok normalmente (pelo celular ou PC).',
          'Mantenha o @ vinculado igual ao perfil que iniciou a transmissão.',
          'Se a live ainda estiver fechada, o painel avisará para você abrir primeiro.',
        ],
        tip: 'Sempre aguarde 5 a 10 segundos após clicar em "Iniciar LIVE" no TikTok antes de sincronizar.',
        iconKey: 'radio',
      },
      {
        id: 'cl-2',
        badge: 'Passo 2 de 3 · Sincronização',
        title: 'Use "Sincronizar" e depois "Iniciar Live"',
        summary:
          'O botão "Sincronizar TikTok" testa se a sala está online; em seguida, o botão "Iniciar Live" libera a leitura em tempo real.',
        bullets: [
          'Quando conectar, o indicador no topo muda para verde ("Ao vivo").',
          'Curtidas, novos seguidores, compartilhamentos e presentes passam a agir no jogo na hora.',
          'Ao terminar sua transmissão, toque em "Encerrar Live" para encerrar a sessão.',
        ],
        tip: 'No celular, você pode tocar em "Minimizar" na barra de conexão para deixar mais espaço para o jogo.',
        iconKey: 'tiktok',
        actionLabel: 'Ir para Jogos',
        actionTarget: 'games',
      },
      {
        id: 'cl-3',
        badge: 'Passo 3 de 3 · Proteção',
        title: 'Queda de internet não desperdiça horas',
        summary:
          'Se sua internet oscilar durante a transmissão, o sistema detecta automaticamente e protege seu saldo.',
        bullets: [
          'O contador de horas pausa imediatamente durante reconexões.',
          'O sistema tenta reconectar sozinho assim que o sinal volta.',
          'Você pode acompanhar todo o histórico detalhado na aba "Horas e Créditos".',
        ],
        tip: 'Para maior estabilidade no celular, prefira Wi-Fi estável ou 5G com economia de bateria desativada.',
        iconKey: 'shield',
        actionLabel: 'Ver Horas e Histórico',
        actionTarget: 'credits',
      },
    ],
  },
  {
    id: 'celular-pc',
    shortLabel: 'Celular e PC',
    title: 'Usar no Celular vs. PC (LIVE Studio)',
    subtitle: 'Veja o melhor jeito de transmitir em tela vertical 9:16 no aparelho que você usa.',
    durationLabel: '2 min',
    steps: [
      {
        id: 'cp-1',
        badge: 'Modo 1 · Smartphone',
        title: 'Transmitindo direto pelo celular',
        summary:
          'A interface foi pensada para smartphones: instale o app na tela inicial e use o modo Tela Cheia.',
        bullets: [
          'Toque em "Instalar App" para abrir sem a barra de endereço do navegador.',
          'Dentro do jogo escolhido, toque no botão rosa "Tela Cheia".',
          'Use o espelhamento de tela do TikTok LIVE para mostrar o jogo em 9:16 limpo.',
        ],
        tip: 'Ative o "Não Perturbe" no celular durante a live para evitar notificações aparecendo na tela.',
        iconKey: 'smartphone',
      },
      {
        id: 'cp-2',
        badge: 'Modo 2 · Computador',
        title: 'Captura limpa no TikTok LIVE Studio ou OBS',
        summary:
          'No PC, você não precisa capturar a janela inteira do navegador — use o link exclusivo de captura 9:16.',
        bullets: [
          'Conecte sua live no painel do jogo e clique em "Copiar Link TikTok LIVE".',
          'No TikTok LIVE Studio ou OBS, adicione uma nova "Fonte de Navegador" (Browser Source).',
          'Cole o link e configure a resolução para 1080 × 1920 (vertical 9:16).',
        ],
        tip: 'A tela de captura mostra apenas o jogo limpo, sem menus, botões ou barras laterais.',
        iconKey: 'monitor',
      },
      {
        id: 'cp-3',
        badge: 'Modo 3 · Câmera',
        title: 'Apareça junto com o jogo usando a câmera',
        summary:
          'Você pode ativar sua câmera frontal ou traseira direto no cabeçalho de qualquer jogo.',
        bullets: [
          'Toque em "Ativar Câmera" no topo do jogo para ligar ou desligar quando quiser.',
          'Em "Configurações Studio", escolha entre tela dividida ou janela flutuante (PiP).',
          'Ative o espelhamento se preferir a câmera frontal igual ao app do TikTok.',
        ],
        tip: 'Configure o tamanho e a posição da câmera antes de entrar ao vivo para testar o enquadramento.',
        iconKey: 'camera',
        actionLabel: 'Abrir Configurações Studio',
        actionTarget: 'live-config',
      },
    ],
  },
  {
    id: 'studio-config',
    shortLabel: 'Studio e LivePix',
    title: 'Configurações Studio, Presentes e LivePix',
    subtitle: 'Personalize visual, presentes do TikTok e alertas do LivePix em um único lugar.',
    durationLabel: '2 min',
    steps: [
      {
        id: 'sc-1',
        badge: 'Studio · Layout e Formato',
        title: 'Organize o layout visual da transmissão',
        summary:
          'Na aba "Configurações Studio", você define o formato da tela (9:16 vertical ou 16:9 horizontal) e posiciona os elementos.',
        bullets: [
          'Escolha a prévia em 9:16 para visualizar exatamente como o público vê no celular.',
          'Ative ou desative guias visuais para alinhar câmera, placares e alertas.',
          'Salve suas preferências uma vez e elas ficam guardadas na sua conta.',
        ],
        tip: 'Sempre clique em "Salvar Configurações" ao concluir os ajustes no Studio.',
        iconKey: 'sliders',
        actionLabel: 'Ir para Configurações Studio',
        actionTarget: 'live-config',
      },
      {
        id: 'sc-2',
        badge: 'Studio · Presentes Globais',
        title: 'Ajuste quais presentes ativam efeitos nos jogos',
        summary:
          'Defina os presentes do TikTok que disparam forças, ataques, escudos ou combos na partida.',
        bullets: [
          'Acesse a subaba "Presentes" dentro de Configurações Studio.',
          'Escolha presentes populares e acessíveis para incentivar mais pessoas a participar.',
          'As mudanças são aplicadas automaticamente nos jogos compatíveis.',
        ],
        tip: 'Combinar presentes baratos (como Rosa) com presentes maiores mantém o chat sempre agitado.',
        iconKey: 'gift',
        actionLabel: 'Configurar Presentes',
        actionTarget: 'live-config',
      },
      {
        id: 'sc-3',
        badge: 'Studio · LivePix',
        title: 'Exiba alertas e QR Code do LivePix na tela',
        summary:
          'Integre seus widgets do LivePix direto sobre o jogo para receber mensagens e contribuições via PIX ao vivo.',
        bullets: [
          'Abra a subaba "LivePix" em Configurações Studio.',
          'Cole a URL do seu widget de Alertas, QR Code ou Meta do painel do LivePix.',
          'Ajuste largura, altura e posição na tela e ative o botão de exibição.',
        ],
        tip: 'Use apenas links oficiais de widget do LivePix para garantir carregamento rápido e seguro.',
        iconKey: 'qr',
        actionLabel: 'Configurar LivePix',
        actionTarget: 'live-config',
      },
    ],
  },
  {
    id: 'horas-pix',
    shortLabel: 'Horas e PIX',
    title: 'Como Funcionam Horas, 1h Grátis e PIX',
    subtitle: 'Modelo pré-pago transparente: sem mensalidade, sem cobrança surpresa.',
    durationLabel: '1 min',
    steps: [
      {
        id: 'hp-1',
        badge: 'Saldo · 100% Transparente',
        title: 'Seu tempo só desconta enquanto está ao vivo',
        summary:
          'Você pode entrar no painel, explorar jogos, configurar câmera e testar o layout à vontade sem gastar nada.',
        bullets: [
          'Novas contas começam com 1 hora grátis (01:00:00) liberada automaticamente.',
          'O relógio só roda enquanto sua live estiver conectada no TikTok.',
          'Ao desconectar ou pausar por queda de internet, o consumo para imediatamente.',
        ],
        tip: 'Acompanhe seu saldo em tempo real no topo do celular ou no rodapé do menu lateral.',
        iconKey: 'clock',
      },
      {
        id: 'hp-2',
        badge: 'Recarga · Sem Mensalidade',
        title: 'Pacotes a partir de R$ 0,99/h com até 25% OFF',
        summary:
          'Compre apenas as horas que precisar, com desconto progressivo nos pacotes maiores e liberação automática.',
        bullets: [
          'Pagamento via PIX (QR Code ou Copia e Cola) libera o saldo na hora.',
          'Também aceita cartão com checkout seguro via Mercado Pago.',
          'Não existe assinatura nem renovação automática: você tem controle total.',
        ],
        tip: 'As horas compradas acumulam no seu saldo e podem ser usadas em quantas lives quiser.',
        iconKey: 'wallet',
        actionLabel: 'Ver Planos e Saldo',
        actionTarget: 'credits',
      },
    ],
  },
];

export function getTutorialTopicById(id: TutorialTopicId): TutorialTopic {
  return TUTORIAL_TOPICS.find((t) => t.id === id) ?? TUTORIAL_TOPICS[0];
}
