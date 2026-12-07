import { supabase } from "@/integrations/supabase/client";

async function requestPayment<T>(path: string, orderNumber: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_number: orderNumber }),
    });
  } catch {
    throw new Error("Sem conexão com a loja. Confira a internet e tente de novo.");
  }
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || "Não foi possível abrir o pagamento agora. Tente novamente.");
  }
  return payload;
}

/** Pede ao servidor o link de pagamento com cartão para um pedido já registrado. */
export async function fetchPaymentUrl(orderNumber: string): Promise<string> {
  const { url } = await requestPayment<{ url?: string }>("/api/pagamento/criar", orderNumber);
  if (!url) throw new Error("Não foi possível abrir o pagamento agora. Tente novamente.");
  return url;
}

export type PixCharge = { qr_code: string; qr_code_base64: string; expires_at: string };

/** Pede ao servidor o QR Code Pix de um pedido já registrado. */
export async function fetchPixCharge(orderNumber: string): Promise<PixCharge> {
  const charge = await requestPayment<Partial<PixCharge>>("/api/pagamento/pix", orderNumber);
  if (!charge.qr_code || !charge.qr_code_base64) {
    throw new Error("Não foi possível gerar o Pix agora. Tente novamente.");
  }
  return charge as PixCharge;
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
