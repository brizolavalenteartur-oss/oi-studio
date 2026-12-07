// Mantém o banco da loja acordado. Projetos gratuitos do Supabase pausam depois de ~7 dias sem
// nenhuma requisição, e com o banco pausado a vitrine fica sem produtos. A Cloudflare roda isto
// uma vez por dia (cron gratuito) e faz uma leitura mínima da tabela pública de produtos.
// Falhas aparecem nos logs do Worker (wrangler tail kynkids-keepalive).
async function ping(env) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/store_products?select=id&limit=1`, {
    headers: { apikey: env.SUPABASE_KEY },
  });
  return { status: res.status, body: await res.text() };
}

export default {
  async scheduled(_event, env) {
    const r = await ping(env);
    console.log("supabase ping", r.status, r.body.slice(0, 120));
    if (r.status !== 200)
      throw new Error(`Supabase ping falhou: ${r.status} ${r.body.slice(0, 200)}`);
  },
  // Permite testar à mão: abrir o endereço do Worker faz o mesmo ping.
  async fetch(_request, env) {
    const r = await ping(env);
    return new Response(JSON.stringify({ ok: r.status === 200, status: r.status }), {
      status: r.status === 200 ? 200 : 502,
      headers: { "content-type": "application/json" },
    });
  },
};
