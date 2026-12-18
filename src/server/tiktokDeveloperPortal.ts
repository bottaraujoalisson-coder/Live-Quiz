import type { Express, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';

export interface TikTokVerificationRecord {
  fileName: string;
  fileContent: string;
  updatedAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VERIFICATION_FILE_PATH = path.join(DATA_DIR, 'tiktok-url-verification.json');

const BUILTIN_VERIFICATION_RECORDS: TikTokVerificationRecord[] = [
  {
    fileName: 'tiktokJl8g2rPvA7j0JF7XkmF78NTgJldYOrlO.txt',
    fileContent: 'tiktok-developers-site-verification=Jl8g2rPvA7j0JF7XkmF78NTgJldYOrlO',
    updatedAt: 1795763827000,
  },
  {
    fileName: 'tiktokBt8sqERysdUtOXemPfUp0SGw9U8ZwSqC.txt',
    fileContent: 'tiktok-developers-site-verification=Bt8sqERysdUtOXemPfUp0SGw9U8ZwSqC',
    updatedAt: 1795762650000,
  },
  {
    fileName: 'tiktok5Y1lzrxkczgbgX4ozpba324CJ3UVzdF9.txt',
    fileContent: 'tiktok-developers-site-verification=5Y1lzrxkczgbgX4ozpba324CJ3UVzdF9',
    updatedAt: 1795762200000,
  },
];

let cachedVerificationRecords: TikTokVerificationRecord[] | null = null;

function loadVerificationRecords(): TikTokVerificationRecord[] {
  if (cachedVerificationRecords) {
    return cachedVerificationRecords;
  }
  try {
    if (!fs.existsSync(VERIFICATION_FILE_PATH)) {
      cachedVerificationRecords = [...BUILTIN_VERIFICATION_RECORDS];
      return cachedVerificationRecords;
    }
    const raw = fs.readFileSync(VERIFICATION_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedVerificationRecords = [...BUILTIN_VERIFICATION_RECORDS];
      return cachedVerificationRecords;
    }
    const custom = parsed.filter(
      (item): item is TikTokVerificationRecord =>
        item &&
        typeof item.fileName === 'string' &&
        typeof item.fileContent === 'string' &&
        typeof item.updatedAt === 'number',
    );
    const merged = [...custom];
    for (const builtin of BUILTIN_VERIFICATION_RECORDS) {
      if (!merged.some((r) => r.fileName === builtin.fileName)) {
        merged.push(builtin);
      }
    }
    cachedVerificationRecords = merged;
    return cachedVerificationRecords;
  } catch {
    cachedVerificationRecords = [...BUILTIN_VERIFICATION_RECORDS];
    return cachedVerificationRecords;
  }
}

function saveVerificationRecord(record: TikTokVerificationRecord): TikTokVerificationRecord[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const existing = loadVerificationRecords().filter((r) => r.fileName !== record.fileName);
    const updated = [record, ...existing].slice(0, 20);
    fs.writeFileSync(VERIFICATION_FILE_PATH, JSON.stringify(updated, null, 2), 'utf8');
    cachedVerificationRecords = updated;
    return updated;
  } catch {
    return [record];
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseOrigin(req: Request): string {
  const configuredAppUrl = (process.env.APP_URL || '').trim();
  if (configuredAppUrl && configuredAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configuredAppUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid APP_URL
    }
  }
  if (process.env.NODE_ENV === 'production') {
    return 'https://leveluplive.com.br';
  }
  const rawHost = (req.get('host') || 'localhost:3000').trim().toLowerCase().replace(/^www\./i, '');
  if (rawHost === 'leveluplive.com.br') {
    return 'https://leveluplive.com.br';
  }
  if (/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(rawHost)) {
    return `http://${rawHost}`;
  }
  return 'https://leveluplive.com.br';
}

function buildVerificationMetaTags(records: TikTokVerificationRecord[]): string {
  return records
    .map((r) => {
      const token = r.fileContent
        .replace(/^tiktok-developers-site-verification=/i, '')
        .trim();
      if (!token) return '';
      return `<meta name="tiktok-developers-site-verification" content="${escapeHtml(token)}" />`;
    })
    .filter(Boolean)
    .join('\n  ');
}

function renderTermsOfServiceHtml(origin: string, records: TikTokVerificationRecord[]): string {
  const metaTags = buildVerificationMetaTags(records);
  const canonicalOrigin = 'https://leveluplive.com.br';
  const canonicalUrl = `${canonicalOrigin}/terms`;
  const title = 'Termos de Serviço — Level Up Live (Jogos Interativos para TikTok Live)';
  const description =
    'Termos de Serviço oficiais da plataforma Level Up Live: Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade, Torre Espiral 3D, planos de horas via PIX e regras de utilização ao vivo.';
  const ogImage = `${canonicalOrigin}/images/hero-arena-1200.v1.webp`;
  const webPageJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: canonicalUrl,
    inLanguage: 'pt-BR',
    isPartOf: {
      '@type': 'WebSite',
      '@id': `${canonicalOrigin}/#website`,
      name: 'Level Up Live',
      url: `${canonicalOrigin}/`,
    },
  });
  const breadcrumbJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: `${canonicalOrigin}/` },
      { '@type': 'ListItem', position: 2, name: 'Termos de Serviço', item: canonicalUrl },
    ],
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:site_name" content="Level Up Live" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:alt" content="Termos de Serviço — Level Up Live" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  ${metaTags}
  <script type="application/ld+json">${webPageJsonLd}</script>
  <script type="application/ld+json">${breadcrumbJsonLd}</script>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #070B14; color: #f8fafc; margin: 0; padding: 24px 16px; line-height: 1.65; }
    .container { max-width: 820px; margin: 24px auto; background: #0F172A; border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 36px 40px; box-shadow: 0 20px 40px rgba(0,0,0,0.45); }
    h1 { font-size: 1.85rem; margin-top: 0; color: #ffffff; }
    h2 { font-size: 1.2rem; margin-top: 28px; color: #f1f5f9; }
    p, li { font-size: 0.96rem; color: #cbd5e1; }
    code { background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 6px; color: #38bdf8; }
    .badge { display: inline-block; background: rgba(225,29,72,0.18); border: 1px solid rgba(225,29,72,0.4); color: #fda4af; font-weight: 700; font-size: 0.78rem; padding: 4px 10px; border-radius: 6px; margin-bottom: 12px; }
    .nav { margin-top: 32px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.12); display: flex; gap: 18px; flex-wrap: wrap; font-size: 0.9rem; }
    .nav a { color: #34d399; text-decoration: none; font-weight: 600; }
    .nav a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main class="container">
    <span class="badge">Documento Oficial · Level Up Live</span>
    <h1>Termos de Serviço — Level Up Live</h1>
    <p><strong>Última atualização:</strong> Dezembro de 2026</p>
    <p>Bem-vindo à <strong>Level Up Live</strong> (acessível em <code>${escapeHtml(origin)}</code>), plataforma web de jogos interativos em tempo real para transmissões ao vivo no TikTok Live, incluindo <strong>Batle Tik Tok</strong>, <strong>Fúria na Granja 3D (10.000 ovos)</strong>, <strong>Torre da Comunidade (3.000 blocos)</strong> e <strong>Torre Espiral 3D (2.000 degraus)</strong>.</p>

    <h2>1. Aceitação dos Termos</h2>
    <p>Ao criar uma conta, contratar planos de horas, vincular seu perfil do TikTok ou utilizar os jogos e painéis da Level Up Live, você concorda integralmente com estes Termos de Serviço e com as diretrizes da comunidade do TikTok.</p>

    <h2>2. Funcionamento dos Jogos e Interações</h2>
    <ul>
      <li>A plataforma disponibiliza jogos interativos controlados em tempo real pelas interações públicas do chat da transmissão ao vivo (comentários, curtidas, novos seguidores, compartilhamentos e presentes).</li>
      <li>O criador pode configurar layout 9:16 ou 16:9, câmera dividida, integração com LivePix, captura via Browser Source e regras de presentes dentro da aba correspondente a cada jogo.</li>
    </ul>

    <h2>3. Planos de Horas, Bônus de Cadastro e Pagamentos via PIX</h2>
    <ul>
      <li>Todo usuário que conclui seu primeiro cadastro recebe automaticamente <strong>1 hora gratuita</strong> de LIVE para testar e transmitir na plataforma, concedida uma única vez por conta.</li>
      <li>Para contratar saldo adicional, o uso da transmissão ao vivo sincronizada funciona mediante pacotes oficiais com descontos progressivos: <strong>1 hora (R$ 0,99)</strong>, <strong>3 horas (R$ 2,82 — 5% OFF)</strong>, <strong>6 horas (R$ 5,35 — 10% OFF)</strong>, <strong>12 horas (R$ 10,10 — 15% OFF)</strong>, <strong>24 horas (R$ 19,01 — 20% OFF)</strong> e <strong>48 horas (R$ 35,64 — 25% OFF)</strong>.</li>
      <li>Os pagamentos são processados exclusivamente via PIX ou Cartão via Mercado Pago em nome de <strong>Alisson Araújo Bott</strong>, responsável pelo desenvolvimento e criação da plataforma Level Up Live.</li>
      <li>Após a confirmação do pagamento, o crédito de horas é liberado automaticamente na carteira do usuário e consumido apenas enquanto a transmissão ao vivo estiver ativa.</li>
    </ul>

    <h2>4. Vinculação de Conta do TikTok e Responsabilidades</h2>
    <p>Cada conta cadastrada pode configurar seu identificador público de perfil do TikTok (<code>@username</code>) para sincronização ao vivo. O criador titular é responsável pelo conteúdo transmitido em sua live e pela guarda segura de suas credenciais de acesso.</p>

    <h2>5. Disponibilidade e Suporte</h2>
    <p>O serviço é fornecido continuamente via navegador e aplicativo instalável (PWA). Para dúvidas técnicas ou suporte, utilize os canais oficiais de atendimento na plataforma.</p>

    <nav class="nav" aria-label="Links institucionais">
      <a href="${escapeHtml(origin)}/">← Voltar para a Level Up Live</a>
      <a href="${escapeHtml(origin)}/planos">Planos e Preços</a>
      <a href="${escapeHtml(origin)}/batle-tik-tok">Batle Tik Tok</a>
      <a href="${escapeHtml(origin)}/furia-na-granja">Fúria na Granja 3D</a>
      <a href="${escapeHtml(origin)}/torre-da-comunidade">Torre da Comunidade</a>
      <a href="${escapeHtml(origin)}/torre-espiral-3d">Torre Espiral 3D</a>
      <a href="${escapeHtml(origin)}/como-usar-na-live">Como Usar na Live</a>
      <a href="${escapeHtml(origin)}/privacy">Política de Privacidade</a>
    </nav>
  </main>
</body>
</html>`;
}

function renderPrivacyPolicyHtml(origin: string, records: TikTokVerificationRecord[]): string {
  const metaTags = buildVerificationMetaTags(records);
  const canonicalOrigin = 'https://leveluplive.com.br';
  const canonicalUrl = `${canonicalOrigin}/privacy`;
  const title = 'Política de Privacidade — Level Up Live (LGPD e Proteção de Dados)';
  const description =
    'Política de Privacidade oficial da plataforma Level Up Live em conformidade com a LGPD para criadores e espectadores de lives interativas no TikTok Live.';
  const ogImage = `${canonicalOrigin}/images/hero-arena-1200.v1.webp`;
  const webPageJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: canonicalUrl,
    inLanguage: 'pt-BR',
    isPartOf: {
      '@type': 'WebSite',
      '@id': `${canonicalOrigin}/#website`,
      name: 'Level Up Live',
      url: `${canonicalOrigin}/`,
    },
  });
  const breadcrumbJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: `${canonicalOrigin}/` },
      { '@type': 'ListItem', position: 2, name: 'Política de Privacidade', item: canonicalUrl },
    ],
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:site_name" content="Level Up Live" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:alt" content="Política de Privacidade — Level Up Live" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  ${metaTags}
  <script type="application/ld+json">${webPageJsonLd}</script>
  <script type="application/ld+json">${breadcrumbJsonLd}</script>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #070B14; color: #f8fafc; margin: 0; padding: 24px 16px; line-height: 1.65; }
    .container { max-width: 820px; margin: 24px auto; background: #0F172A; border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 36px 40px; box-shadow: 0 20px 40px rgba(0,0,0,0.45); }
    h1 { font-size: 1.85rem; margin-top: 0; color: #ffffff; }
    h2 { font-size: 1.2rem; margin-top: 28px; color: #f1f5f9; }
    p, li { font-size: 0.96rem; color: #cbd5e1; }
    code { background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 6px; color: #38bdf8; }
    .badge { display: inline-block; background: rgba(56,189,248,0.16); border: 1px solid rgba(56,189,248,0.4); color: #7dd3fc; font-weight: 700; font-size: 0.78rem; padding: 4px 10px; border-radius: 6px; margin-bottom: 12px; }
    .nav { margin-top: 32px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.12); display: flex; gap: 18px; flex-wrap: wrap; font-size: 0.9rem; }
    .nav a { color: #34d399; text-decoration: none; font-weight: 600; }
    .nav a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main class="container">
    <span class="badge">Privacidade e Proteção de Dados · LGPD</span>
    <h1>Política de Privacidade — Level Up Live</h1>
    <p><strong>Última atualização:</strong> Dezembro de 2026</p>
    <p>Esta Política de Privacidade descreve como a plataforma <strong>Level Up Live</strong> (acessível em <code>${escapeHtml(origin)}</code>), desenvolvida sob responsabilidade de <strong>Alisson Araújo Bott</strong>, coleta, utiliza e protege as informações dos criadores e participantes das transmissões interativas em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).</p>

    <h2>1. Dados Coletados</h2>
    <ul>
      <li><strong>Dados da Conta do Criador:</strong> Nome de exibição, endereço de e-mail, credenciais autenticadas com hash criptográfico seguro, configurações de estúdio (LivePix, câmera e regras de presentes) e o identificador público do perfil do TikTok vinculado (<code>@username</code>).</li>
      <li><strong>Dados de Pagamento PIX:</strong> Identificador do pedido, plano contratado e status de confirmação retornado pela API oficial do Mercado Pago, sem armazenamento de dados bancários sensíveis nos servidores da plataforma.</li>
      <li><strong>Dados Públicos de Interação da Live:</strong> Apelido público, foto de perfil pública, comentários, curtidas, compartilhamentos e presentes públicos durante a sessão da live para exibição nos jogos e rankings em tempo real.</li>
    </ul>

    <h2>2. Finalidade do Tratamento dos Dados</h2>
    <ul>
      <li>Autenticar o criador, creditar e controlar o saldo de horas contratado e isolar suas preferências de jogos e métricas de desempenho.</li>
      <li>Processar eventos da transmissão ao vivo nos jogos Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade e Torre Espiral 3D em tempo real.</li>
    </ul>

    <h2>3. Armazenamento e Segurança</h2>
    <p>As senhas nunca são armazenadas em texto puro. As sessões utilizam cookies HTTP-only assinados e todas as comunicações ocorrem exclusivamente sob conexão criptografada HTTPS. Não vendemos nem compartilhamos dados pessoais com terceiros.</p>

    <h2>4. Direitos do Titular e Exclusão de Dados</h2>
    <p>O criador pode consultar seus pedidos, redefinir seu histórico de métricas ou excluir sua conta permanentemente a qualquer momento diretamente na aba <strong>Level Up Studio → Conta e Perfil</strong>.</p>

    <nav class="nav" aria-label="Links institucionais">
      <a href="${escapeHtml(origin)}/">← Voltar para a Level Up Live</a>
      <a href="${escapeHtml(origin)}/planos">Planos e Preços</a>
      <a href="${escapeHtml(origin)}/batle-tik-tok">Batle Tik Tok</a>
      <a href="${escapeHtml(origin)}/furia-na-granja">Fúria na Granja 3D</a>
      <a href="${escapeHtml(origin)}/torre-da-comunidade">Torre da Comunidade</a>
      <a href="${escapeHtml(origin)}/torre-espiral-3d">Torre Espiral 3D</a>
      <a href="${escapeHtml(origin)}/como-usar-na-live">Como Usar na Live</a>
      <a href="${escapeHtml(origin)}/terms">Termos de Serviço</a>
    </nav>
  </main>
</body>
</html>`;
}

function renderDeveloperSetupGuideHtml(origin: string, records: TikTokVerificationRecord[]): string {
  const description109 =
    'Quiz interativo ao vivo para lives no TikTok com perguntas, placar Heróis vs Vilão e rankings em tempo real.';
  const termsUrl = `${origin}/terms`;
  const privacyUrl = `${origin}/privacy`;
  const webUrl = `${origin}/`;
  const redirectUrl = `${origin}/auth/tiktok/callback`;
  const iconUrl = `${origin}/tiktok-app-icon-1024x1024.png`;

  const savedRecordsHtml =
    records.length === 0
      ? '<p style="font-size:0.86rem;color:#64748b;margin:8px 0 0;">Nenhum arquivo de verificação cadastrado ainda. Caso o botão "Propriedades da URL" do TikTok forneça um arquivo ou código, cole abaixo.</p>'
      : `<ul style="margin:10px 0 0;padding-left:18px;font-size:0.86rem;color:#0f172a;">
          ${records
            .map(
              (r) =>
                `<li>Arquivo ativo: <a href="${escapeHtml(origin)}/${escapeHtml(r.fileName)}" target="_blank" rel="noopener"><code>${escapeHtml(origin)}/${escapeHtml(r.fileName)}</code></a></li>`,
            )
            .join('')}
        </ul>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Guia TikTok for Developers — Preenchimento Sem Erros</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 24px 16px; line-height: 1.55; }
    .wrap { max-width: 880px; margin: 0 auto; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px 28px; margin-bottom: 20px; }
    h1 { font-size: 1.6rem; margin: 0 0 8px; color: #ffffff; }
    h2 { font-size: 1.15rem; margin: 0 0 14px; color: #38bdf8; }
    p { margin: 0 0 12px; color: #cbd5e1; font-size: 0.94rem; }
    .field-row { background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
    .field-label { font-size: 0.8rem; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
    .field-value-wrap { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    code.val { font-family: ui-monospace, monospace; font-size: 0.9rem; color: #f8fafc; word-break: break-all; background: #1e293b; padding: 6px 10px; border-radius: 8px; flex: 1; }
    button.copy-btn, a.btn { background: #e11d48; color: #ffffff; border: none; border-radius: 8px; padding: 8px 14px; font-size: 0.84rem; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
    button.copy-btn:hover, a.btn:hover { background: #be123c; }
    .input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-size: 0.9rem; margin-bottom: 10px; }
    .alert { background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.4); color: #fde68a; padding: 12px 16px; border-radius: 12px; font-size: 0.88rem; margin-bottom: 18px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Guia de Preenchimento — TikTok for Developers (Sandbox &amp; Produção)</h1>
      <p>O sistema já está 100% configurado com as rotas oficiais e o ícone 1024×1024 exigidos pelo formulário do TikTok. Copie e cole exatamente os campos abaixo:</p>
      <div class="alert">
        <strong>Importante antes de clicar em "Aplicar alterações":</strong> No topo direito da tela do TikTok Developers, clique no botão <strong>"Propriedades da URL"</strong> e adicione o prefixo de URL <code>${escapeHtml(webUrl)}</code> para que o TikTok autorize os links de Termos, Privacidade e Web.
      </div>

      <h2>1. Ícone do Aplicativo (1024px × 1024px, PNG, &lt; 5MB)</h2>
      <div class="field-row">
        <span class="field-label">Arquivo pronto nas dimensões exatas (1024×1024px · 136 KB · PNG)</span>
        <div class="field-value-wrap">
          <div style="display:flex;align-items:center;gap:14px;">
            <img src="/tiktok-app-icon-1024x1024.png" alt="Ícone 1024x1024" style="width:64px;height:64px;border-radius:14px;border:1px solid #475569;" />
            <div>
              <div style="font-weight:600;color:#fff;font-size:0.92rem;">tiktok-app-icon-1024x1024.png</div>
              <div style="font-size:0.8rem;color:#94a3b8;">Baixe este arquivo e envie no quadro "Ícone do aplicativo *"</div>
            </div>
          </div>
          <a class="btn" href="${escapeHtml(iconUrl)}" download="tiktok-app-icon-1024x1024.png">Baixar Ícone 1024×1024</a>
        </div>
      </div>

      <h2>2. Informações Básicas (Copie e Cole)</h2>

      <div class="field-row">
        <span class="field-label">Nome do aplicativo *</span>
        <div class="field-value-wrap">
          <code class="val" id="val-name">Live Quiz</code>
          <button class="copy-btn" onclick="copyText('val-name', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">Categoria *</span>
        <div class="field-value-wrap">
          <code class="val">Jogos</code>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">Descrição * (109 / 120 caracteres — dentro do limite máximo de 120)</span>
        <div class="field-value-wrap">
          <code class="val" id="val-desc">${escapeHtml(description109)}</code>
          <button class="copy-btn" onclick="copyText('val-desc', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">URL dos Termos de Serviço *</span>
        <div class="field-value-wrap">
          <code class="val" id="val-terms">${escapeHtml(termsUrl)}</code>
          <button class="copy-btn" onclick="copyText('val-terms', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">URL da Política de Privacidade *</span>
        <div class="field-value-wrap">
          <code class="val" id="val-privacy">${escapeHtml(privacyUrl)}</code>
          <button class="copy-btn" onclick="copyText('val-privacy', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">Plataformas * → Marque a caixa [x] Web → URL da Web/Desktop *</span>
        <div class="field-value-wrap">
          <code class="val" id="val-web">${escapeHtml(webUrl)}</code>
          <button class="copy-btn" onclick="copyText('val-web', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">Redirect URI (Caso adicione o produto "Kit de login / Login Kit")</span>
        <div class="field-value-wrap">
          <code class="val" id="val-redirect">${escapeHtml(redirectUrl)}</code>
          <button class="copy-btn" onclick="copyText('val-redirect', this)">Copiar</button>
        </div>
      </div>

      <div class="field-row">
        <span class="field-label">Análise do aplicativo (Aba Produção) — Explique como cada produto e escopo funciona * (até 1000 caracteres)</span>
        <div class="field-value-wrap">
          <code class="val" id="val-review">O Live Quiz é uma aplicação web interativa para criadores realizarem transmissões de perguntas e respostas (Quiz Heróis vs Vilão) ao vivo no TikTok Live. O Login Kit e o escopo user.info.basic são utilizados exclusivamente para autenticar e identificar o perfil oficial do criador titular da transmissão no painel web, vinculando sua conta ao estúdio de perguntas, placar em tempo real e histórico individual de métricas de desempenho da live.</code>
          <button class="copy-btn" onclick="copyText('val-review', this)">Copiar</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>3. Verificador de "Propriedades da URL" do TikTok (Arquivo de Assinatura)</h2>
      <p>Quando você clicar em <strong>Propriedades da URL → Adicionar propriedade → Prefixo de URL</strong> e colar <code>${escapeHtml(webUrl)}</code>, o TikTok pedirá para verificar o domínio com um arquivo <code>.txt</code> ou código <code>tiktok-developers-site-verification=...</code>. Cole abaixo para ativar imediatamente no servidor:</p>
      <form method="POST" action="/api/tiktok-developer/verification">
        <label class="field-label" style="display:block;margin-bottom:4px;">Nome do arquivo pedido pelo TikTok (ex: tiktok123456.txt)</label>
        <input class="input" type="text" name="fileName" placeholder="tiktok...txt (opcional se colar só o código abaixo)" />
        <label class="field-label" style="display:block;margin-bottom:4px;">Conteúdo do arquivo / Código de verificação</label>
        <input class="input" type="text" name="fileContent" required placeholder="tiktok-developers-site-verification=..." />
        <button type="submit" class="copy-btn">Ativar Verificação de URL no Servidor</button>
      </form>
      ${savedRecordsHtml}
    </div>

    <div style="text-align:center;margin-top:16px;">
      <a href="/" style="color:#38bdf8;text-decoration:none;font-weight:600;">← Voltar para a tela inicial do Live Quiz</a>
    </div>
  </div>

  <script>
    function copyText(id, btn) {
      var el = document.getElementById(id);
      if (!el) return;
      navigator.clipboard.writeText(el.textContent.trim()).then(function() {
        var old = btn.textContent;
        btn.textContent = 'Copiado!';
        setTimeout(function() { btn.textContent = old; }, 1600);
      });
    }
  </script>
</body>
</html>`;
}

export interface TikTokDeveloperPortalOptions {
  requireAuth?: (req: Request, res: Response) => boolean | Promise<boolean>;
  isTrustedMutationOrigin?: (req: Request) => boolean;
}

export function registerTikTokDeveloperPortalRoutes(
  app: Express,
  options?: TikTokDeveloperPortalOptions,
): void {
  // Public Terms of Service (canonical at /terms; 301 redirect from /termos to avoid duplicate content)
  app.get('/terms', (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(renderTermsOfServiceHtml(origin, records));
  });
  app.get('/termos', (_req: Request, res: Response) => {
    res.redirect(301, '/terms');
  });

  // Public Privacy Policy (canonical at /privacy; 301 redirect from /privacidade to avoid duplicate content)
  app.get('/privacy', (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(renderPrivacyPolicyHtml(origin, records));
  });
  app.get('/privacidade', (_req: Request, res: Response) => {
    res.redirect(301, '/privacy');
  });

  // Interactive Setup Guide — restricted to authenticated administrator (fail-closed)
  app.get('/tiktok-developers', async (req: Request, res: Response) => {
    if (!options?.requireAuth) {
      res.status(401).json({ ok: false, error: 'Autenticação administrativa obrigatória.' });
      return;
    }
    const allowed = await options.requireAuth(req, res);
    if (!allowed) {
      return;
    }
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(renderDeveloperSetupGuideHtml(origin, records));
  });

  // Register custom TikTok URL Property Verification file (.txt / token) — authenticated admin only
  app.post('/api/tiktok-developer/verification', async (req: Request, res: Response) => {
    if (options?.isTrustedMutationOrigin && !options.isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!options?.requireAuth) {
      res.status(401).json({ ok: false, error: 'Autenticação administrativa obrigatória.' });
      return;
    }
    const allowed = await options.requireAuth(req, res);
    if (!allowed) {
      return;
    }

    const rawContent =
      typeof req.body?.fileContent === 'string' ? req.body.fileContent.trim() : '';
    let rawName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';

    if (!rawContent || rawContent.length > 256) {
      res.status(400).json({ ok: false, error: 'Informe um código de verificação válido do TikTok.' });
      return;
    }

    const tokenOnly = rawContent
      .replace(/^tiktok-developers-site-verification=/i, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .trim();

    if (!tokenOnly || tokenOnly.length < 8) {
      res.status(400).json({ ok: false, error: 'Formato do token de verificação inválido.' });
      return;
    }

    if (!rawName) {
      rawName = `tiktok${tokenOnly}.txt`;
    }
    rawName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!rawName.startsWith('tiktok')) {
      rawName = `tiktok${rawName}`;
    }
    if (!rawName.endsWith('.txt')) {
      rawName = `${rawName}.txt`;
    }

    const normalizedContent = `tiktok-developers-site-verification=${tokenOnly}`;

    saveVerificationRecord({
      fileName: rawName,
      fileContent: normalizedContent,
      updatedAt: Date.now(),
    });

    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.json({ ok: true, fileName: rawName, fileContent: normalizedContent });
      return;
    }

    res.redirect(303, '/tiktok-developers');
  });

  // Serve ONLY explicitly registered/built-in TikTok verification .txt files at root path
  app.use((req: Request, res: Response, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (!/^\/tiktok[a-zA-Z0-9_-]+\.txt$/i.test(req.path)) {
      next();
      return;
    }
    const baseName = req.path.slice(1);
    const records = loadVerificationRecords();
    const matched = records.find((r) => r.fileName === baseName);
    if (matched) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(200).send(matched.fileContent);
      return;
    }
    res.status(404).type('text/plain').send('Not Found');
  });
}
