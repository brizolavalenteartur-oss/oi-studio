import { supabase } from "@/integrations/supabase/client";

/** Pede ao servidor o link de pagamento do Mercado Pago para um pedido já registrado. */
export async function fetchPaymentUrl(orderNumber: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/pagamento/criar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_number: orderNumber }),
    });
  } catch {
    throw new Error("Sem conexão com a loja. Confira a internet e tente de novo.");
  }
  const payload = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error || "Não foi possível abrir o pagamento agora. Tente novamente.");
  }
  return payload.url;
}

export type ShippingRules = { flatFee: number; freeMin: number };

/** Mesmas regras usadas pelo banco ao registrar o pedido (tabela store_settings). */
export async function fetchShippingRules(): Promise<ShippingRules> {
  const { data } = await supabase
    .from("store_settings")
    .select("key, value")
    .in("key", ["shipping_flat_fee", "free_shipping_min"]);
  const get = (key: string) => Number(data?.find((row) => row.key === key)?.value ?? 0);
  return { flatFee: get("shipping_flat_fee"), freeMin: get("free_shipping_min") };
}

export const shippingFor = (subtotal: number, rules: ShippingRules) =>
  subtotal >= rules.freeMin ? 0 : rules.flatFee;
