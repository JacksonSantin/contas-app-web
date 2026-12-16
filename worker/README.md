# API do Minhas Contas (Cloudflare Worker + D1)

Backend de autenticação e sincronização entre o site/PWA e o app Android.

- Worker: `contas-app-api`
- Banco D1: `contas-app-db` (`database_id: 979b6d68-15fe-420c-bd11-8e1f271ff6b2`)
- Rota: `https://contas.jackson-santin.dev.br/api/*`
- Autenticação: `Authorization: Bearer <token>` (sem cookies)
- CORS: liberado (`*`) para o site (GitHub Pages, Cloudflare Pages e domínio próprio) e o app Android

## Rotas

- `GET /api/health` → `{ ok: true, app: "MinhasContas", servico: "sync", versao: 1 }`
- `POST /api/auth/register` `{ email, senha, state? }` → `201 { token, user: { email }, revision: 0, state }`
- `POST /api/auth/login` `{ email, senha }` → `200 { token, user: { email } }`
- `GET /api/auth/me` → `200 { user: { email } }`
- `POST /api/auth/logout` → `200 { ok: true }` (revoga o token atual)
- `GET /api/sync` → `200 { revision, state, updatedAt }`
- `PUT /api/sync` `{ revision, state }` → `200 { revision, state, updatedAt }` ou `409 { error, revision, state, updatedAt }`
- `POST /api/sync/merge` `{ state, base? }` → `200 { revision, state, updatedAt }`

`state` usa o mesmo JSON de backup do app (`{ app: "MinhasContas", versao: 1, contas: [...], parcelas: [...] }`).
`base` é o último snapshot sincronizado conhecido pelo cliente (`null`/ausente na primeira vinculação).
A mesclagem fica em `../../site/js/sync-merge.js` e é compartilhada com os testes do site.

## Banco (D1)

Migração em `migrations/0001_init.sql`:

- `users (id, email UNIQUE, senha_hash, senha_salt, criado_em)`
- `sessions (token_hash PRIMARY KEY, user_id, criado_em, expira_em)` — validade de 180 dias
- `sync_state (user_id PRIMARY KEY, revision, state_json, updated_at)`

Senhas usam PBKDF2-SHA256 (100.000 iterações, salt de 16 bytes); tokens usam 32 bytes aleatórios e são guardados só como hash SHA-256.

## Desenvolvimento / deploy

```bash
npx wrangler@4 d1 migrations apply contas-app-db --remote
npx wrangler@4 deploy
```

## Testes

Os testes de mesclagem ficam na raiz do repositório:

```bash
npm test
```

Testes de fumaça da API publicada podem ser feitos com `curl`/Node contra `https://contas.jackson-santin.dev.br/api/health`.
