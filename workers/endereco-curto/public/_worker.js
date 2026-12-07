// kynkids.pages.dev: só repassa cada pedido para o Worker da loja (que continua sendo publicado à parte).
export default {
  fetch: (request, env) => env.STORE.fetch(request),
};
