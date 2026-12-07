import { createFileRoute } from "@tanstack/react-router";

const ORDER_NUMBER = /^KYN-[A-F0-9]{8}$/;

/** Gera o QR Code Pix de um pedido. Os valores vêm do banco; a resposta não traz dados pessoais. */
export const Route = createFileRoute("/api/pagamento/pix")({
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
        const failure = "Não foi possível gerar o Pix agora. Tente novamente em instantes.";
        try {
          const { createPixPayment, PaymentError } = await import("@/lib/mercadopago.server");
          try {
            const charge = await createPixPayment(orderNumber);
            return Response.json(charge, { headers: { "Cache-Control": "no-store" } });
          } catch (error) {
            if (error instanceof PaymentError) {
              return Response.json({ error: error.message }, { status: error.status });
            }
            throw error;
          }
        } catch (error) {
          console.error("[MercadoPago] Erro ao gerar Pix:", error);
          return Response.json({ error: failure }, { status: 500 });
        }
      },
    },
  },
});
