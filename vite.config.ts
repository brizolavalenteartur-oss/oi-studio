import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import viteReact from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";

// Hospedagem: Cloudflare Workers. O Nitro gera .output/ com o Worker (server/) e os arquivos
// estáticos (public/), mais um wrangler.json pronto para `wrangler deploy`.
// Enquanto a Vercel ainda estiver ligada ao repositório, o build dela (variável VERCEL) continua
// com a detecção automática do Nitro; fora da Vercel o alvo é sempre a Cloudflare.
const onVercel = Boolean(process.env["VERCEL"]);

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const define = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
  );

  return {
    define,
    server: { host: "::", port: 8080 },
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        // Usa src/server.ts (tratamento de erros de SSR) como entrada do servidor.
        server: { entry: "server" },
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
      }),
      ...(command === "build"
        ? [
            nitro(
              onVercel
                ? {}
                : {
                    preset: "cloudflare-module",
                    cloudflare: {
                      deployConfig: true,
                      nodeCompat: true,
                      wrangler: {
                        name: "kynkids",
                        observability: { enabled: true },
                        // Valores públicos (os mesmos que vão no navegador). Chaves secretas
                        // (service role, Melhor Envio) entram só por `wrangler secret put`.
                        vars: {
                          SUPABASE_URL: env["VITE_SUPABASE_URL"] ?? "",
                          SUPABASE_PUBLISHABLE_KEY: env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "",
                        },
                      },
                    },
                  },
            ),
          ]
        : []),
      viteReact(),
    ],
  };
});
