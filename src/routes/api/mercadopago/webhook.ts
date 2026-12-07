import { createFileRoute } from "@tanstack/react-router";

/**
 * Aviso (webhook) do Mercado Pago. Nunca confiamos no corpo da mensagem: pegamos só o número do
 * pagamento e consultamos o próprio Mercado Pago com o token da loja. O banco ainda confere se o valor
 * pago é exatamente o total do pedido antes de marcar como pago.
 *
 * Responder 200 para o que não for pagamento (ou pagamento de teste inexistente) evita reenvios.
 */
export const Route = createFileRoute("/api/mercadopago/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        let type = url.searchParams.get("type") ?? url.searchParams.get("topic");
        let dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id");
        if (!type || !dataId) {
          const body = (await request.json().catch(() => null)) as {
            type?: string;
            topic?: string;
            data?: { id?: string | number };
          } | null;
          type ??= body?.type ?? body?.topic ?? null;
          dataId ??= body?.data?.id != null ? String(body.data.id) : null;
        }

        try {
          const { verifyWebhookSignature, fetchPayment } = await import("@/lib/mercadopago.server");
          if (!(await verifyWebhookSignature(request, url.searchParams.get("data.id") ?? dataId))) {
            console.error("[MercadoPago] Assinatura do aviso inválida");
            return new Response("invalid signature", { status: 401 });
          }
          if (type !== "payment" || !dataId) return new Response("ignored", { status: 200 });

          const payment = await fetchPayment(dataId);
          if (!payment) return new Response("payment not found", { status: 200 });
          const orderNumber = payment.external_reference;
          if (!orderNumber) return new Response("no reference", { status: 200 });

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin.rpc("apply_payment_update", {
            p_order_number: orderNumber,
            p_payment_id: String(payment.id ?? dataId),
            p_status: payment.status ?? "unknown",
            p_payment_type: payment.payment_type_id ?? "",
            p_amount: payment.transaction_amount ?? 0,
          });
          if (error) throw new Error(`apply_payment_update: ${error.message}`);
          console.log(
            "[MercadoPago] aviso aplicado",
            orderNumber,
            payment.status,
            JSON.stringify(data),
          );
          // Se o e-mail falhar, o 500 faz o Mercado Pago reenviar o aviso e tentamos de novo.
          if (payment.status === "approved") {
            const { notifyPaidOrder } = await import("@/lib/order-notify.server");
            await notifyPaidOrder(orderNumber);
          }
          return new Response("ok", { status: 200 });
        } catch (error) {
          // 500 faz o Mercado Pago tentar de novo mais tarde (a cada 15 min).
          console.error("[MercadoPago] Erro ao processar aviso:", error);
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
