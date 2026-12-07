# Hospedagem na Cloudflare

A loja roda como **Cloudflare Worker** chamado `kynkids` (servidor + arquivos estáticos juntos).
O `npm run build` já gera a saída no formato certo (`.output/`, com o `wrangler.json`).

Endereço atual: https://kynkids.pages.dev

Esse endereço é um projeto Pages (`workers/endereco-curto/`) que só repassa os pedidos para o Worker.
Publicar o Worker já atualiza o site; `npm run deploy:endereco` só é preciso se essa pasta mudar
(se o `wrangler` reclamar do `.wrangler/deploy/config.json`, use a dica abaixo, sobre o keepalive).
O endereço antigo, `kynkids.reportdrop.workers.dev`, continua funcionando.

## Publicar

```sh
npm run deploy
```

Isso faz o build e envia o Worker. Precisa estar logado: `npx wrangler login` (uma vez).

> O `wrangler` pode reclamar de um `.wrangler/deploy/config.json` "perdido" ao publicar o
> **keepalive**. Esse arquivo é gerado pelo build da loja e é só um redirecionamento. Se aparecer,
> renomeie a pasta `.wrangler` da raiz, publique o keepalive e devolva o nome.

## Variáveis

| Onde | O quê | Como entra |
|---|---|---|
| Build (`.env`) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Embutidas no navegador e copiadas para o Worker como `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` (ver `vite.config.ts`). São públicas. |
| **Segredos** | `SUPABASE_SERVICE_ROLE_KEY`, `MELHOR_ENVIO_CLIENT_ID`, `MELHOR_ENVIO_CLIENT_SECRET`, `MELHOR_ENVIO_REDIRECT_URI`, `MELHOR_ENVIO_USER_AGENT`, `MELHOR_ENVIO_ENVIRONMENT` | Só pelo terminal, **nunca no repositório**: `npx wrangler secret put NOME --name kynkids` |

Só o botão "Conectar Melhor Envio" usa os segredos. Vitrine, sacola e pedidos funcionam sem eles.

Ao conectar o Melhor Envio, a URL de retorno (`MELHOR_ENVIO_REDIRECT_URI`) precisa ser a do novo
endereço (`https://<endereço>/api/melhor-envio/callback`), nos segredos e no cadastro do app no Melhor Envio.

## Keepalive do banco

O plano gratuito do Supabase **pausa o banco depois de ~7 dias sem nenhuma requisição**, e com o
banco pausado a vitrine fica sem produtos. O Worker `kynkids-keepalive` (pasta `workers/keepalive/`)
roda todo dia às 9h (Brasília) e faz uma leitura mínima da tabela de produtos.

```sh
npm run deploy:keepalive
npx wrangler tail kynkids-keepalive      # ver os logs
```

Abrir https://kynkids-keepalive.reportdrop.workers.dev faz o mesmo ping na hora e responde `{"ok":true}`.

> O keepalive evita a pausa, mas **não** muda o limite de 2 projetos ativos do plano gratuito.
> Para uma loja em operação, o mais seguro é o plano **Pro** do Supabase (sem pausa e sem limite de projetos).

## Domínio próprio

Quando houver um domínio (ex.: `kynkids.com.br`): Cloudflare → Workers & Pages → `kynkids` →
Settings → Domains & Routes → Add → Custom domain. Depois troque `SITE_URL` em `src/lib/site.ts`
(canonical, sitemap e imagens de compartilhamento usam esse valor) e o endereço do `sitemap` em `public/robots.txt`.
