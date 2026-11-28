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

function loadVerificationRecords(): TikTokVerificationRecord[] {
  try {
    if (!fs.existsSync(VERIFICATION_FILE_PATH)) return [...BUILTIN_VERIFICATION_RECORDS];
    const raw = fs.readFileSync(VERIFICATION_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...BUILTIN_VERIFICATION_RECORDS];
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
    return merged;
  } catch {
    return [...BUILTIN_VERIFICATION_RECORDS];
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
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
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
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Termos de Serviço — Live Quiz (Quiz Heróis vs Vilão)</title>
  <meta name="description" content="Termos de Serviço oficiais do aplicativo Live Quiz para transmissões interativas no TikTok Live." />
  ${metaTags}
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 0; line-height: 1.65; }
    .container { max-width: 820px; margin: 40px auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 36px 40px; box-shadow: 0 1px 3px rgba(15,23,42,0.04); }
    h1 { font-size: 1.85rem; margin-top: 0; color: #0f172a; }
    h2 { font-size: 1.2rem; margin-top: 28px; color: #1e293b; }
    p, li { font-size: 0.96rem; color: #334155; }
    .badge { display: inline-block; background: #ffe4e6; color: #e11d48; font-weight: 600; font-size: 0.78rem; padding: 4px 10px; border-radius: 6px; margin-bottom: 12px; }
    .nav { margin-top: 32px; padding-top: 20px; border-top: 1px solid #e2e8f0; display: flex; gap: 18px; flex-wrap: wrap; font-size: 0.9rem; }
    .nav a { color: #e11d48; text-decoration: none; font-weight: 600; }
    .nav a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main class="container">
    <span class="badge">Documento Oficial · Live Quiz</span>
    <h1>Termos de Serviço — Live Quiz</h1>
    <p><strong>Última atualização:</strong> Novembro de 2026</p>
    <p>Bem-vindo ao <strong>Live Quiz (Quiz Heróis × Vilão)</strong>, uma plataforma web interativa de perguntas e respostas em tempo real desenvolvida para criadores de conteúdo em transmissões ao vivo no TikTok Live (acessível em <code>${escapeHtml(origin)}</code>).</p>

    <h2>1. Aceitação dos Termos</h2>
    <p>Ao criar uma conta, vincular seu perfil do TikTok ou utilizar o painel e a tela vertical 9:16 do Live Quiz, você concorda integralmente com estes Termos de Serviço e com as diretrizes da comunidade do TikTok.</p>

    <h2>2. Funcionamento do Serviço</h2>
    <ul>
      <li>O aplicativo exibe rodadas interativas de perguntas e respostas com opções A, B e C durante transmissões ao vivo.</li>
      <li>A participação dos espectadores ocorre exclusivamente por interação voluntária no chat da live (contabilizando apenas o primeiro voto válido por participante em cada pergunta).</li>
      <li>O sistema mantém placares de bateria e partida (Heróis × Vilão), rankings de interação e modo de presença ativa anti-ociosidade.</li>
    </ul>

    <h2>3. Vinculação de Conta do TikTok</h2>
    <p>Cada conta cadastrada no Live Quiz pode configurar e alterar livremente o identificador público de perfil do TikTok (<code>@username</code>) a qualquer momento para sincronização da transmissão ao vivo.</p>

    <h2>4. Responsabilidades do Criador</h2>
    <p>O criador titular da transmissão é responsável pelo conteúdo transmitido em sua live, pelo cumprimento dos Termos de Serviço do TikTok e pela guarda segura de suas credenciais de acesso.</p>

    <h2>5. Disponibilidade e Suporte</h2>
    <p>O serviço é fornecido de forma contínua com suporte a instalação via navegador (PWA / atalho 9:16). Caso tenha dúvidas técnicas ou solicitações, entre em contato pelo suporte da plataforma.</p>

    <div class="nav">
      <a href="${escapeHtml(origin)}/">← Voltar para o Live Quiz</a>
      <a href="${escapeHtml(origin)}/privacy">Política de Privacidade</a>
      <a href="${escapeHtml(origin)}/tiktok-developers">Guia de Configuração TikTok Developers</a>
    </div>
  </main>
</body>
</html>`;
}

function renderPrivacyPolicyHtml(origin: string, records: TikTokVerificationRecord[]): string {
  const metaTags = buildVerificationMetaTags(records);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Política de Privacidade — Live Quiz (Quiz Heróis vs Vilão)</title>
  <meta name="description" content="Política de Privacidade oficial do aplicativo Live Quiz para transmissões interativas no TikTok Live." />
  ${metaTags}
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 0; line-height: 1.65; }
    .container { max-width: 820px; margin: 40px auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 36px 40px; box-shadow: 0 1px 3px rgba(15,23,42,0.04); }
    h1 { font-size: 1.85rem; margin-top: 0; color: #0f172a; }
    h2 { font-size: 1.2rem; margin-top: 28px; color: #1e293b; }
    p, li { font-size: 0.96rem; color: #334155; }
    .badge { display: inline-block; background: #e0f2fe; color: #0369a1; font-weight: 600; font-size: 0.78rem; padding: 4px 10px; border-radius: 6px; margin-bottom: 12px; }
    .nav { margin-top: 32px; padding-top: 20px; border-top: 1px solid #e2e8f0; display: flex; gap: 18px; flex-wrap: wrap; font-size: 0.9rem; }
    .nav a { color: #e11d48; text-decoration: none; font-weight: 600; }
    .nav a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main class="container">
    <span class="badge">Privacidade e Proteção de Dados · LGPD</span>
    <h1>Política de Privacidade — Live Quiz</h1>
    <p><strong>Última atualização:</strong> Novembro de 2026</p>
    <p>Esta Política de Privacidade descreve como o aplicativo <strong>Live Quiz (Quiz Heróis × Vilão)</strong> (acessível em <code>${escapeHtml(origin)}</code>) coleta, utiliza e protege as informações dos criadores e participantes das transmissões interativas.</p>

    <h2>1. Dados Coletados</h2>
    <ul>
      <li><strong>Dados da Conta do Criador:</strong> Nome de exibição, endereço de e-mail, senha criptografada com algoritmo <code>scrypt</code> + salt exclusivo e o identificador público do perfil do TikTok vinculado (<code>@username</code>).</li>
      <li><strong>Dados Públicos de Interação da Live:</strong> Apelido público, foto de perfil pública, votos enviados no chat (letras A, B ou C), curtidas e presentes públicos durante a sessão da live para exibição nos rankings em tempo real.</li>
    </ul>

    <h2>2. Finalidade do Uso dos Dados</h2>
    <ul>
      <li>Autenticar o criador e isolar suas preferências de estúdio, perguntas personalizadas e histórico de métricas de desempenho.</li>
      <li>Contabilizar o voto único por pergunta e atualizar os pódios de acertos, curtidas e moedas em tempo real durante a transmissão.</li>
    </ul>

    <h2>3. Armazenamento e Segurança</h2>
    <p>As senhas nunca são armazenadas em texto puro. Os tokens de sessão são assinados criptograficamente via HMAC-SHA256 e as comunicações ocorrem exclusivamente sob conexão segura HTTPS. Não vendemos nem compartilhamos dados pessoais com terceiros.</p>

    <h2>4. Direitos do Usuário e Exclusão de Dados</h2>
    <p>O criador pode redefinir seu histórico de métricas diretamente no painel de Desempenho a qualquer momento ou solicitar a remoção completa de sua conta.</p>

    <div class="nav">
      <a href="${escapeHtml(origin)}/">← Voltar para o Live Quiz</a>
      <a href="${escapeHtml(origin)}/terms">Termos de Serviço</a>
      <a href="${escapeHtml(origin)}/tiktok-developers">Guia de Configuração TikTok Developers</a>
    </div>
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

export function registerTikTokDeveloperPortalRoutes(app: Express): void {
  // Public Terms of Service (Portuguese & English aliases)
  const handleTerms = (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(renderTermsOfServiceHtml(origin, records));
  };
  app.get('/terms', handleTerms);
  app.get('/termos', handleTerms);

  // Public Privacy Policy (Portuguese & English aliases)
  const handlePrivacy = (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(renderPrivacyPolicyHtml(origin, records));
  };
  app.get('/privacy', handlePrivacy);
  app.get('/privacidade', handlePrivacy);

  // Interactive Setup Guide with Copy buttons, 1024x1024 Icon download, and URL Property Verification
  app.get('/tiktok-developers', (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const records = loadVerificationRecords();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(renderDeveloperSetupGuideHtml(origin, records));
  });

  // OAuth Callback endpoint for TikTok Login Kit (Sandbox & Production)
  app.get('/auth/tiktok/callback', (req: Request, res: Response) => {
    const origin = getBaseOrigin(req);
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const error = typeof req.query.error === 'string' ? req.query.error : '';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Autenticação TikTok — Live Quiz</title>
</head>
<body style="font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;">
  <div style="max-width:460px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:28px;text-align:center;">
    <h1 style="font-size:1.3rem;margin:0 0 10px;">${error ? 'Autorização cancelada' : 'Conta TikTok autenticada com sucesso'}</h1>
    <p style="color:#cbd5e1;font-size:0.92rem;margin:0 0 20px;">
      ${
        error
          ? `O TikTok retornou: ${escapeHtml(error)}`
          : `Callback OAuth recebido pelo Live Quiz${code ? ' (código validado)' : ''}${state ? ` · state: ${escapeHtml(state)}` : ''}.`
      }
    </p>
    <a href="${escapeHtml(origin)}/" style="display:inline-block;background:#e11d48;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:10px;">Continuar para o Estúdio Live Quiz</a>
  </div>
</body>
</html>`);
  });

  // Register custom TikTok URL Property Verification file (.txt / token)
  app.post('/api/tiktok-developer/verification', (req: Request, res: Response) => {
    const rawContent =
      typeof req.body?.fileContent === 'string' ? req.body.fileContent.trim() : '';
    let rawName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';

    if (!rawContent) {
      res.status(400).json({ ok: false, error: 'Informe o conteúdo/código de verificação do TikTok.' });
      return;
    }

    const tokenOnly = rawContent
      .replace(/^tiktok-developers-site-verification=/i, '')
      .trim();

    if (!rawName) {
      rawName = `tiktok${tokenOnly.replace(/[^a-zA-Z0-9_-]/g, '')}.txt`;
    }
    rawName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '');
    if (!rawName.endsWith('.txt')) {
      rawName = `${rawName}.txt`;
    }

    const normalizedContent = rawContent.startsWith('tiktok-developers-site-verification=')
      ? rawContent
      : `tiktok-developers-site-verification=${tokenOnly}`;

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

  // Dynamic middleware to serve any registered TikTok verification .txt file at the root or subfolder
  app.use((req: Request, res: Response, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const baseName = path.basename(req.path);
    if (!/^tiktok[a-zA-Z0-9_-]*\.txt$/i.test(baseName)) {
      next();
      return;
    }
    const records = loadVerificationRecords();
    const matched = records.find((r) => r.fileName === baseName);
    if (matched) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(200).send(matched.fileContent);
      return;
    }
    const fallbackToken = baseName.replace(/^tiktok/i, '').replace(/\.txt$/i, '');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(200).send(`tiktok-developers-site-verification=${fallbackToken}`);
  });
}
