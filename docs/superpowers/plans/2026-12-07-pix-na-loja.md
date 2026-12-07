# Pix dentro da loja — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a cliente paga o Pix na página do pedido e vê a aprovação sem sair da loja.

**Architecture:** nova rota de servidor cria o Pix em `/v1/payments`; a página do pedido mostra o QR e consulta `get_order_status`; o webhook atual confirma. Sem mudança no banco.

**Tech Stack:** TanStack Start, Supabase (service role no servidor), Mercado Pago, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-pix-na-loja-design.md`

## Global Constraints
- Valores vêm sempre do banco, nunca do navegador.
- Service role só em `*.server.ts`, importado dentro de handlers.
- A resposta da rota Pix não traz dados pessoais: só `qr_code`, `qr_code_base64`, `expires_at`.
- Reserva de 2 horas; boleto continua excluído.
- Textos: "Pagar com Pix", "Pagar com cartão", "Copiar código Pix", "Aguardando pagamento", "Pagamento aprovado!", "Pagamento devolvido".

## Review Focus
- Pedir o Pix duas vezes (recarregar a página): mesmo pagamento, nenhum novo.
- Trocar de Pix para cartão com o Pix já aprovado: recusar, sem abrir cobrança.
- Pix cancelado e pedido de novo: gerar um novo, não devolver o cancelado.
- Cliente volta do app do banco no celular: a página consulta na hora.
- Pedido pago, cancelado ou devolvido: nunca gerar QR.

---

### Task 1: Pix no servidor

**Files:** Modify `src/lib/mercadopago.server.ts`; Create `src/routes/api/pagamento/pix.ts`; Test `src/test/pix-server.test.ts`.

**Interfaces — Produces:**
`createPixPayment(orderNumber: string): Promise<PixCharge>` com `PixCharge = { qr_code: string; qr_code_base64: string; expires_at: string }`; `POST /api/pagamento/pix {order_number}` → `PixCharge` ou `{error}`.

- [ ] Testes: cria com `transaction_amount` do banco, `payment_method_id: "pix"` e `X-Idempotency-Key`; reaproveita Pix pendente sem POST; gera novo se o anterior está cancelado; recusa pedido pago/cancelado/devolvido (409); cartão cancela o Pix pendente (PUT `status: "cancelled"`) e recusa se aprovado; a preferência exclui `ticket` e `bank_transfer`.
- [ ] Rodar `npm test` e ver falhar.
- [ ] Implementar. Vencimento: `max(created_at + 120 min, agora + 31 min)`. Chave: `pix-<pedido>-<mp_payment_id anterior | novo>`.
- [ ] `npm test` passa; commit.

### Task 2: Finalização e página do pedido

**Files:** Create `src/components/store/OrderStatusCard.tsx`; Modify `src/routes/pedido.$numero.tsx`, `src/components/store/CheckoutModal.tsx`, `src/lib/payment.ts`, `src/styles.css`; Test `src/test/order-status.test.tsx`.

**Interfaces — Consumes:** a rota da Task 1. **Produces:** `fetchPixCharge(orderNumber): Promise<PixCharge>`; `<OrderStatusCard numero={string} />`.

- [ ] Testes: com `?pagamento=pix` mostra QR e "Copiar código Pix"; quando o status vira `paid` mostra "Pagamento aprovado!"; `refunded` mostra "Pagamento devolvido" e não pede QR; volta à aba (`visibilitychange`) consulta de novo.
- [ ] Rodar e ver falhar; implementar. Finalização: dois botões `submit` (`value="pix"` primeiro, `value="card"`); Pix leva a `/pedido/<n>?pagamento=pix`.
- [ ] `npm test`, `npm run build`; restaurar `src/routeTree.gen.ts` só se a única mudança for formatação (a rota nova precisa ficar); commit.

### Task 3: Verificar e publicar

- [ ] `npx wrangler@4 versions upload --preview-alias pix` e criar um pedido de teste; pedir o Pix na prévia. **Se o Mercado Pago recusar, parar.**
- [ ] Conferir a preferência de cartão na prévia; cancelar o pedido de teste.
- [ ] PR, merge, `npm run deploy`.
- [ ] A dona da conta paga um Pix real, confere a tela e devolve.
