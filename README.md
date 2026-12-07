# KYN KIDS — loja online

Loja de moda infanto-juvenil: TanStack Start (React 19) + Vite + Supabase, hospedada na Cloudflare (Workers).

## Rodar localmente

```sh
npm install
cp .env.example .env   # preencha com os dados do seu projeto Supabase
npm run dev            # http://localhost:8080
```

## Banco de dados

As migrations ficam em `supabase/migrations/`. Aplique-as no projeto Supabase da loja (SQL Editor do painel ou `supabase db push`).

Consulte [docs/ATIVAR-CHECKOUT-KYN-KIDS.md](docs/ATIVAR-CHECKOUT-KYN-KIDS.md) para cadastrar a conta administradora. O painel privado fica em `/admin`.

## Deploy

Veja [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md): `npm run deploy` publica o Worker `kynkids`, e o Worker
`kynkids-keepalive` impede o banco gratuito do Supabase de pausar por inatividade.
