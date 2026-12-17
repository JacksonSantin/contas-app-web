# Minhas Contas — versão web (PWA) + API de sincronização

Versão para navegador do app Android **Minhas Contas**: controle de contas a pagar, parcelas, gráficos e lembretes, com dados salvos no navegador e sincronização opcional na nuvem.

- **App web (domínio próprio):** https://contas.jackson-santin.dev.br/
- **Cloudflare Pages:** https://contas-app-web.pages.dev
- **API de login/sincronização:** https://contas.jackson-santin.dev.br/api
- **Baixar o APK Android (v1.2.1):** https://github.com/JacksonSantin/contas-app-web/releases/latest/download/ContasApp-release.apk
- O APK também está linkado dentro do próprio site (cabeçalho e aba **Ajustes**).

> O código Android fica no repositório privado `JacksonSantin/contas-app`. Este repositório público hospeda o site estático, o APK e o código do backend; o site é publicado pelo **Cloudflare Pages** conectado ao GitHub, no domínio próprio e no `pages.dev`. O site é estático (HTML/CSS/JS puros) e o backend de contas/sincronização é um Cloudflare Worker + D1 (pasta `worker/`).

## Recursos

- **Início:** resumo do mês (total, pago, pendente, vencido, atrasadas de qualquer mês, total geral em aberto, anel de progresso), navegação entre meses e lista das contas do mês para marcar como paga.
- **Contas:** cadastro/edição/exclusão de contas (única, parcelada ou mensal/recorrente), categorias com ícone, cor, data de vencimento, parcelas geradas automaticamente (respeitando meses mais curtos) e observação.
- **Gráficos:** resumo do mês em cartões (pago, pendente, vencido e atrasadas), barras dos últimos 6 meses (pago x pendente com média mensal), rosca por categoria com percentuais, **gastos por conta/estabelecimento no mês** (contas com o mesmo nome são somadas, ex.: todas as compras da "Loja X" aparecem juntas com o total do mês) e visão geral de todas as contas.
- **Ajustes:** conta e sincronização, backup/restauração em JSON, lembretes por notificação do navegador, tema claro/escuro/sistema, instalação como PWA e link para baixar o APK.
- **Conta e sincronização:** crie uma conta ou entre com e-mail e senha no site e no app Android usando **a mesma conta**. O que for cadastrado, editado, excluído ou marcado como pago em um aparelho aparece automaticamente no outro:
  - ao alterar dados no site, envia sozinho (com debounce) para a API;
  - ao abrir/voltar para o site, ao recuperar conexão e a cada ~20 s enquanto a aba está visível, busca alterações feitas no app Android ou em outro navegador;
  - alterações feitas offline ficam pendentes e são mescladas quando a conexão volta;
  - na primeira vinculação (conta nova com dados já cadastrados) os dados locais e os da nuvem são unidos, sem perder nada;
  - em conflitos (mesma conta/revisão alterada em dois lugares) o servidor faz uma mesclagem de 3 vias preservando adições, edições, exclusões e pagamentos dos dois lados.
- **PWA:** instalável na tela inicial, com ícone igual ao do app Android, e funciona offline depois da primeira visita (as telas e os dados locais continuam funcionando sem internet; a sincronização volta sozinha quando a conexão retorna).
- **Privacidade:** sem login, tudo fica somente no seu navegador (`localStorage`) e nada é enviado a servidor. Ao entrar/criar conta, os dados de contas/parcelas são enviados para a API própria em Cloudflare Workers + D1 exclusivamente para sincronizar entre seus aparelhos; a senha é guardada com hash PBKDF2-SHA256 e o acesso usa token Bearer com validade de 180 dias (sessão revogável ao sair).

## Compatibilidade com o APK

O backup JSON e o estado de sincronização usam exatamente o mesmo formato do app Android (`MinhasContas`, versão 1), incluindo os mesmos campos, cores ARGB e datas em epoch day. Dá para exportar no celular e restaurar no site, ou exportar no site e restaurar no celular, além da sincronização automática via conta.

No Android, os dados ficam salvos no aparelho (Room/SQLite) e os lembretes funcionam com o app fechado; a sincronização é opcional e roda enquanto o app está aberto (disparo após alterações e verificação periódica). Na web, os lembretes só disparam enquanto o site/PWA estiver aberto.

## API de sincronização (`worker/`)

Cloudflare Worker `contas-app-api` com banco D1 `contas-app-db`, publicado em `https://contas.jackson-santin.dev.br/api/*` (rota na zona `jackson-santin.dev.br`, sem cookies — autenticação por `Authorization: Bearer <token>`; CORS liberado para o site/app).

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Verificação de saúde (`{ok:true,...}`). |
| `POST` | `/api/auth/register` | Cria conta (`{email, senha, state?}`); retorna `{token, user, revision, state}`; envia os dados locais como estado inicial. |
| `POST` | `/api/auth/login` | Entra (`{email, senha}`); retorna `{token, user}`. |
| `GET` | `/api/auth/me` | Dados da sessão atual. |
| `POST` | `/api/auth/logout` | Revoga o token atual. |
| `GET` | `/api/sync` | Retorna `{revision, state, updatedAt}`. |
| `PUT` | `/api/sync` | Envia snapshot com concorrência otimista (`{revision, state}`); `409` retorna a revisão/estado mais recentes. |
| `POST` | `/api/sync/merge` | Mescla no servidor (`{state, base?}`) e persiste; retorna `{revision, state, updatedAt}`. Na primeira vinculação `base` é `null`; depois é o último snapshot sincronizado. |

- Senhas: PBKDF2-SHA256 com 100.000 iterações e salt aleatório; tokens aleatórios de 32 bytes guardados só como hash SHA-256 na tabela `sessions`.
- Tabelas D1: `users`, `sessions`, `sync_state` (migração em `worker/migrations/0001_init.sql`).
- A lógica pura de mesclagem fica em `site/js/sync-merge.js` e é importada tanto pelo Worker quanto pelos testes (`tests/sync-merge.test.mjs`); o mesmo algoritmo pode ser usado no cliente.

### Publicar/atualizar o Worker

```bash
cd worker
npx wrangler@4 d1 migrations apply contas-app-db --remote   # só quando houver migração nova
npx wrangler@4 deploy
```

O `wrangler.jsonc` do Worker já contém o binding D1 (`DB`, database_id `979b6d68-15fe-420c-bd11-8e1f271ff6b2`) e a rota `contas.jackson-santin.dev.br/api/*`.

## Rodar localmente

Não tem build nem dependências: é HTML, CSS e JavaScript puros.

```bash
npm test        # testa regras de negócio, backup e mesclagem (node --test)
npm run serve   # serve a pasta site/ em http://localhost:8080
```

## Estrutura

```
site/                      tudo que vai para produção (HTML, CSS, JS, ícones, PWA)
  index.html               página única
  css/styles.css           tema (claro/escuro) e layout responsivo
  js/core.js               regras de negócio, datas, backup JSON (compatível com o Android)
  js/sync-merge.js         mesclagem pura (primeira vinculação + 3 vias) usada pela API e testes
  js/charts.js             gráficos em SVG
  js/icons.js              ícones SVG
  js/app.js                rotas, telas, eventos, login e sincronização
  manifest.webmanifest     manifesto PWA
  sw.js                    service worker (cache offline)
  icons/                   ícones do app/PWA (mesmo visual do launcher Android)
  _headers                 cabeçalhos HTTP para Cloudflare Pages
worker/                    API de login/sincronização (Cloudflare Worker + D1)
  src/index.js             rotas de autenticação e sincronização
  migrations/0001_init.sql schema D1
  wrangler.jsonc           binding D1 e rota do domínio próprio
tests/core.test.mjs        testes de lógica, backup e cálculos
tests/sync-merge.test.mjs  testes de mesclagem (primeira vinculação, 3 vias, pagamentos, colisões)
wrangler.jsonc             configuração do Cloudflare Pages/Wrangler
.github/workflows/tests.yml testes automáticos (npm test) a cada push/PR
```

## Publicação

O site é publicado pelo **Cloudflare Pages** (projeto `contas-app-web`, conectado ao repositório do GitHub), em **https://contas-app-web.pages.dev** e no domínio próprio **https://contas.jackson-santin.dev.br/**.

- O GitHub Pages não é mais usado; o workflow de deploy no Pages foi removido. O GitHub Actions roda apenas os testes (`npm test`) em `.github/workflows/tests.yml`.
- O Cloudflare Pages usa a pasta `site/` como saída (sem comando de build) e aplica os cabeçalhos de `site/_headers`; cada push em `main` gera um novo deploy.
- O domínio próprio `contas.jackson-santin.dev.br` está ativo e verificado no Cloudflare (registro DNS proxied apontando para o Pages), e a mesma zona hospeda a rota da API `/api/*` no Worker `contas-app-api`.

Para publicar manualmente uma atualização (com o Wrangler autenticado em `npx wrangler login`):

```bash
npx wrangler@4 pages deploy
```

O APK fica anexado na release **v1.2.1** deste repositório (link estável `releases/latest/download/ContasApp-release.apk`).
