# Minhas Contas — versão web (PWA)

Versão para navegador do app Android **Minhas Contas**: controle de contas a pagar, parcelas, gráficos e lembretes, com dados salvos **apenas no seu dispositivo**.

- **App web:** https://jacksonsantin.github.io/contas-app-web/
- **Baixar o APK Android (v1.1.0):** https://github.com/JacksonSantin/contas-app-web/releases/latest/download/ContasApp-release.apk
- O APK também está linkado dentro do próprio site (cabeçalho e aba **Ajustes**).

> O código Android fica no repositório privado `JacksonSantin/contas-app`. Este repositório público existe porque o GitHub Pages no plano gratuito só funciona em repositórios públicos — assim o site fica público e o código Android continua privado. O próprio site é estático (HTML/CSS/JS puros) e pode ser publicado em qualquer hospedagem, como Cloudflare Pages.

## Recursos

- **Início:** resumo do mês (total, pago, pendente, vencido, atrasadas de qualquer mês, total geral em aberto, anel de progresso), navegação entre meses e lista das contas do mês para marcar como paga.
- **Contas:** cadastro/edição/exclusão de contas (única, parcelada ou mensal/recorrente), categorias com ícone, cor, data de vencimento, parcelas geradas automaticamente (respeitando meses mais curtos) e observação.
- **Gráficos:** barras dos últimos 6 meses (pago x pendente), rosca por categoria, resumo do mês e visão geral de todas as contas.
- **Ajustes:** backup/restauração em JSON, lembretes por notificação do navegador, tema claro/escuro/sistema, instalação como PWA e link para baixar o APK.
- **PWA:** instalável na tela inicial, com ícone igual ao do app Android, e funciona offline depois da primeira visita.
- **Privacidade:** tudo é processado e salvo no navegador (`localStorage`); nenhum dado é enviado para servidor.

## Compatibilidade com o APK

O backup JSON usa exatamente o mesmo formato do app Android (`MinhasContas`, versão 1), incluindo os mesmos campos, cores ARGB e datas em epoch day. Dá para exportar no celular e restaurar no site, ou exportar no site e restaurar no celular.

No Android, os dados também ficam apenas no aparelho e os lembretes funcionam com o app fechado. Na web, os lembretes só disparam enquanto o site/PWA estiver aberto.

## Rodar localmente

Não tem build nem dependências: é HTML, CSS e JavaScript puros.

```bash
npm test        # testa as regras de negócio/backup com o Node (node --test)
npm run serve   # serve a pasta site/ em http://localhost:8080
```

## Estrutura

```
site/                      tudo que vai para produção (HTML, CSS, JS, ícones, PWA)
  index.html               página única
  css/styles.css           tema (claro/escuro) e layout responsivo
  js/core.js               regras de negócio, datas, backup JSON (compatível com o Android)
  js/charts.js             gráficos em SVG
  js/icons.js              ícones SVG
  js/app.js                rotas, telas e eventos
  manifest.webmanifest     manifesto PWA
  sw.js                    service worker (cache offline)
  icons/                   ícones do app/PWA (mesmo visual do launcher Android)
  _headers                 cabeçalhos HTTP para Cloudflare Pages
tests/core.test.mjs        testes de lógica, backup e cálculos
wrangler.jsonc             configuração do Cloudflare Pages/Wrangler
.github/workflows/pages.yml  deploy automático no GitHub Pages
```

## Publicação

### GitHub Pages

Cada push em `main` roda os testes e publica a pasta `site/` pelo workflow **Deploy web (GitHub Pages)**.

### Cloudflare Pages

O site também está publicado no Cloudflare Pages em **https://contas-app-web.pages.dev** (projeto `contas-app-web`, deploy direto da pasta `site/`, com os cabeçalhos de `site/_headers`).

O domínio próprio `contas.jackson-santin.dev.br` está adicionado ao projeto; falta apenas o registro DNS `CNAME contas → contas-app-web.pages.dev` (com proxy da Cloudflare ativado) na zona `jackson-santin.dev.br`.

Para publicar uma atualização (com o Wrangler autenticado em `npx wrangler login`):

```bash
npx wrangler pages deploy
```

Para deploy automático a cada push, conecte o repositório em **Workers & Pages → contas-app-web → Settings → Builds & deployments**, sem comando de build e com **Build output directory** = `site`.

O APK fica anexado na release **v1.1.0** deste repositório (link `releases/latest/download/ContasApp-release.apk`).
