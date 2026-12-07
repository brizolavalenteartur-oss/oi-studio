import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SITE_URL } from "@/lib/site";
import { STORE } from "@/lib/store-info";

type PaidOrder = {
  id: string;
  order_number: string;
  total: number;
  city: string;
  state: string;
  payment_method: string;
  fulfillment_status: string;
};

type Item = { product_name: string; size_label: string; color: string; quantity: number };

/**
 * Avisa a loja por e-mail (Resend) que um pedido foi pago. Envia uma vez só por pedido.
 * Sem RESEND_API_KEY não faz nada. Os dados pessoais da cliente ficam só no painel.
 */
export async function notifyPaidOrder(orderNumber: string): Promise<void> {
  const key = process.env["RESEND_API_KEY"]?.trim();
  if (!key) return;

  // Marca antes de enviar: dois avisos do Mercado Pago ao mesmo tempo não geram dois e-mails.
  const { data, error } = await supabaseAdmin
    .from("store_orders")
    .update({ notified_at: new Date().toISOString() })
    .eq("order_number", orderNumber)
    .eq("payment_status", "paid")
    .is("notified_at", null)
    .select("id, order_number, total, city, state, payment_method, fulfillment_status")
    .maybeSingle();
  if (error) throw new Error(`Aviso de pedido: ${error.message}`);
  if (!data) return;
  const order = data as unknown as PaidOrder;

  try {
    const { data: items, error: itemsError } = await supabaseAdmin
      .from("store_order_items")
      .select("product_name, size_label, color, quantity")
      .eq("order_id", order.id);
    if (itemsError) throw new Error(itemsError.message);

    const noStock = order.fulfillment_status === "cancelled";
    const total = Number(order.total).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
    const lines = ((items ?? []) as unknown as Item[]).map(
      (i) =>
        `- ${i.quantity}x ${i.product_name} — tam. ${i.size_label}${i.color ? ` ${i.color}` : ""}`,
    );

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "KYN KIDS <onboarding@resend.dev>",
        to: [process.env["ORDER_NOTIFY_EMAIL"]?.trim() || STORE.email],
        subject: noStock
          ? `ATENÇÃO: pedido ${order.order_number} pago sem estoque`
          : `Pedido novo pago: ${order.order_number} — ${total}`,
        text: [
          noStock
            ? "Este pedido foi pago depois de cancelado e não há mais estoque. Fale com a cliente ou devolva o dinheiro."
            : "Chegou um pedido pago na loja.",
          "",
          `Pedido: ${order.order_number}`,
          `Total: ${total} (${order.payment_method === "pix" ? "Pix" : "cartão"})`,
          `Destino: ${order.city}/${order.state}`,
          "",
          ...lines,
          "",
          `Endereço e contato da cliente no painel: ${SITE_URL}/admin`,
        ].join("\n"),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Resend respondeu ${response.status}: ${await response.text()}`);
    }
  } catch (cause) {
    // Desmarca para o próximo aviso do Mercado Pago tentar de novo.
    await supabaseAdmin
      .from("store_orders")
      .update({ notified_at: null })
      .eq("order_number", orderNumber)
      .select("id")
      .maybeSingle();
    throw cause;
  }
}
