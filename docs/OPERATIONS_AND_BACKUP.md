# Level Up Live — Manual de Operações, Deploy, Backup e Recuperação

## 1. Variáveis de Ambiente de Produção (Render)

Configure as seguintes variáveis no painel do serviço **Live-Quiz** no Render (`Environment`):

| Variável | Obrigatória | Descrição |
|---|---|---|
| `NODE_ENV` | Sim | Definir como `production`. |
| `PORT` | Automática (Render) | Porta HTTP do servidor Express (padrão local `3000`). |
| `AUTH_SECRET` | **Sim (Recomendado)** | Chave aleatória forte (mín. 32 bytes hex/base64) para assinatura HMAC de tokens e cookies `tlq_vault`. Se omitida, o servidor gera uma chave efêmera a cada boot (invalida cookies ao reiniciar). |
| `SUPABASE_URL` | Sim (para banco de perguntas) | URL do projeto Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim (apenas backend) | Chave service-role mantida exclusivamente no backend. |
| `VITE_SUPABASE_URL` | Opcional | URL pública para leitura no cliente quando aplicável. |
| `VITE_SUPABASE_ANON_KEY` | Opcional | Chave anônima pública para leitura (`SELECT`). |
| `TIKTOK_CLIENT_KEY` | Quando OAuth TikTok ativo | Client Key do app no TikTok for Developers. |
| `TIKTOK_CLIENT_SECRET` | Quando OAuth TikTok ativo | Client Secret do app no TikTok for Developers (somente backend). |
| `TIKTOK_REDIRECT_URI` | Quando OAuth TikTok ativo | Ex.: `https://leveluplive.com.br/api/auth/tiktok/callback`. |
| `OWNER_BOOTSTRAP_EMAIL` | Opcional | Somente se desejar criar conta inicial em ambiente vazio (nunca commitar em código). |
| `OWNER_BOOTSTRAP_PASSWORD` | Opcional | Senha forte (mín. 10 caracteres) para bootstrap inicial via ambiente. |

## 2. Endpoints de Monitoramento e Health Check

- **Liveness:** `GET /api/health` → retorna `200 OK` com status, `uptimeSeconds`, `memoryMb` e `timestamp`. Configurar no Render como *Health Check Path*.
- **Readiness & Métricas:** `GET /api/health/ready` → retorna `200 OK` (ou `503` se o banco configurado estiver indisponível) com latência média/P95 da API, taxa de erros 5xx, status de prontidão do Supabase e flag booleana de configuração do TikTok OAuth (sem expor segredos).

## 3. Procedimento de Backup e Restauração de Contas

### Criar Backup Verificado (com manifesto SHA-256)
```bash
npx tsx scripts/backup-accounts.ts
```
Gera `backups/accounts-backup-<timestamp>.json` e `backups/accounts-backup-<timestamp>.json.manifest.json`.

### Testar Integridade e Restauração Isolada (sem tocar produção)
```bash
npx tsx scripts/backup-accounts.ts --test-restore
```

### Restaurar Backup (com verificação criptográfica SHA-256 e escrita atômica)
```bash
npx tsx scripts/backup-accounts.ts --restore backups/accounts-backup-<timestamp>.json
```

### Banco Supabase (`quiz_questions`)
- Ativar **Point-in-Time Recovery (PITR)** ou backups diários automáticos no painel do Supabase.
- Aplicar o schema atualizado em `supabase/schema.sql` (incluindo índice `idx_quiz_questions_created_at` e restrição de escrita pública via RLS).

## 4. Procedimento de Deploy e Rollback

1. Garantir que o pipeline CI (`.github/workflows/ci.yml`) passou em `main`.
2. O Render realiza build (`npm install --legacy-peer-deps && npm run build`) e inicia `npm start` (`node`/`tsx server.ts`).
3. Validar pós-deploy:
   - `curl -fsS https://leveluplive.com.br/api/health`
   - `curl -fsS https://leveluplive.com.br/api/health/ready`
   - `curl -fsS https://leveluplive.com.br/robots.txt`
   - `curl -fsS https://leveluplive.com.br/sitemap.xml`
4. **Rollback:** Em caso de regressão em produção, utilizar o botão **Rollback to this deploy** no histórico de deploys do Render para restaurar a revisão anterior imediatamente, ou reverter o commit no GitHub (`git revert <sha> && git push`).
