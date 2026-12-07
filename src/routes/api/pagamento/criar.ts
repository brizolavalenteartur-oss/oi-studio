import { createFileRoute } from "@tanstack/react-router";

const ORDER_NUMBER = /^KYN-[A-F0-9]{8}$/;

/** Cria o link de pagamento do Mercado Pago para um pedido. Os valores vêm do banco, nunca do navegador. */
export const Route = createFileRoute("/api/pagamento/criar")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let orderNumber = "";
        try {
          const body = (await request.json()) as { order_number?: unknown };
          orderNumber =
            typeof body.order_number === "string" ? body.order_number.trim().toUpperCase() : "";
        } catch {
          // corpo inválido: cai na validação abaixo
        }
        if (!ORDER_NUMBER.test(orderNumber)) {
          return Response.json({ error: "Número de pedido inválido." }, { status: 400 });
        }
        try {
          const { createPaymentLink, PaymentError } = await import("@/lib/mercadopago.server");
          try {
            const { url } = await createPaymentLink(orderNumber);
            return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
          } catch (error) {
            if (error instanceof PaymentError) {
              return Response.json({ error: error.message }, { status: error.status });
            }
            throw error;
          }
        } catch (error) {
          console.error("[MercadoPago] Erro ao criar pagamento:", error);
          return Response.json(
            { error: "Não foi possível abrir o pagamento agora. Tente novamente em instantes." },
            { status: 500 },
          );
        }
      },
    },
  },
});
