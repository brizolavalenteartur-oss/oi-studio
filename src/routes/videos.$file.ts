import { createFileRoute } from "@tanstack/react-router";

/**
 * Vídeos do Hero com suporte a "Range" (206 Partial Content).
 *
 * Os arquivos estáticos dos Workers da Cloudflare sempre respondem 200 com o arquivo inteiro,
 * mesmo quando o navegador pede só um pedaço, e o Safari (iPhone/Mac) não toca MP4 assim.
 * Por isso /videos/<nome> passa por aqui: lemos o arquivo de /media/<nome> (estático) e
 * devolvemos só os bytes pedidos. Só os nomes desta lista são aceitos.
 */
const ALLOWED = new Set(["hero-desktop.mp4", "hero-mobile.mp4"]);
const CACHE = "public, max-age=86400";

type AssetsBinding = { fetch: (request: Request) => Promise<Response> };

async function loadFile(request: Request, file: string): Promise<Response> {
  const url = new URL(`/media/${file}`, request.url);
  // Na Cloudflare o Nitro expõe o binding de arquivos estáticos em globalThis.__env__.
  const assets = (globalThis as { __env__?: { ASSETS?: AssetsBinding } }).__env__?.ASSETS;
  return assets ? assets.fetch(new Request(url)) : fetch(url);
}

/** Lê "bytes=início-fim" (um único intervalo). Devolve null se não houver ou for inválido. */
function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (match[1] === "") {
    // Sufixo: os últimos N bytes.
    const suffix = Number(match[2]);
    if (suffix === 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return "invalid";
  return { start, end };
}

async function serve(request: Request, file: string, headOnly: boolean): Promise<Response> {
  if (!ALLOWED.has(file)) return new Response("Not found", { status: 404 });

  const upstream = await loadFile(request, file);
  if (!upstream.ok) return new Response("Not found", { status: 404 });
  const body = await upstream.arrayBuffer();
  const size = body.byteLength;

  const baseHeaders = {
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": CACHE,
  };

  const range = parseRange(request.headers.get("range"), size);
  if (range === "invalid") {
    return new Response(null, {
      status: 416,
      headers: { ...baseHeaders, "content-range": `bytes */${size}` },
    });
  }
  if (range) {
    const chunk = body.slice(range.start, range.end + 1);
    return new Response(headOnly ? null : chunk, {
      status: 206,
      headers: {
        ...baseHeaders,
        "content-range": `bytes ${range.start}-${range.end}/${size}`,
        "content-length": String(chunk.byteLength),
      },
    });
  }
  return new Response(headOnly ? null : body, {
    status: 200,
    headers: { ...baseHeaders, "content-length": String(size) },
  });
}

export const Route = createFileRoute("/videos/$file")({
  server: {
    handlers: {
      GET: ({ request, params }) => serve(request, params.file, false),
      HEAD: ({ request, params }) => serve(request, params.file, true),
    },
  },
});
