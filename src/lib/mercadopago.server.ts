import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SITE_URL } from "@/lib/site";

const API = "https://api.mercadopago.com";
/** Tempo que o link de pagamento vale. Pedidos não pagos são cancelados pouco depois (cancel_unpaid_orders). */
const PREFERENCE_TTL_MINUTES = 120;

function accessToken(): string {
  // O Mercado Pago exige o prefixo "APP_USR-" em maiúsculas; colagens no terminal às vezes o trazem em minúsculas.
  const token = process.env["MERCADOPAGO_ACCESS_TOKEN"]?.trim().replace(/^app_usr-/i, "APP_USR-");
  if (!token) throw new Error("Configuração ausente no servidor: MERCADOPAGO_ACCESS_TOKEN");
  return token;
}

async function mpFetch<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken()}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => ({}))) as T;
  return { status: response.status, data };
}

type OrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_document: string | null;
  total: number;
  shipping_fee: number;
  payment_status: string;
  fulfillment_status: string;
  mp_payment_id: string | null;
  created_at: string;
};

type ItemRow = {
  product_id: string;
  product_name: string;
  size_label: string;
  color: string;
  quantity: number;
  unit_price: number;
};

export class PaymentError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Lê o pedido e garante que ele ainda pode ser pago. */
async function loadPayableOrder(orderNumber: string): Promise<OrderRow> {
  const number = orderNumber.trim().toUpperCase();
  const { data: order, error } = await supabaseAdmin
    .from("store_orders")
    .select(
      "id, order_number, customer_name, customer_email, customer_phone, customer_document, total, shipping_fee, payment_status, fulfillment_status, mp_payment_id, created_at",
    )
    .eq("order_number", number)
    .maybeSingle();
  if (error) throw new PaymentError("Não foi possível consultar o pedido.", 500);
  if (!order) throw new PaymentError("Pedido não encontrado.", 404);
  const o = order as unknown as OrderRow;
  if (o.payment_status === "paid") throw new PaymentError("Este pedido já foi pago.", 409);
  if (o.fulfillment_status === "cancelled" || o.payment_status !== "pending") {
    throw new PaymentError("Este pedido foi cancelado. Faça um novo pedido.", 409);
  }
  return o;
}

export type PixCharge = { qr_code: string; qr_code_base64: string; expires_at: string };

type PixPayment = MpPayment & {
  payment_method_id?: string;
  date_of_expiration?: string;
  point_of_interaction?: {
    transaction_data?: { qr_code?: string; qr_code_base64?: string };
  };
};

/** Pagamento Pix já criado para este pedido, se houver. */
async function currentPix(o: OrderRow): Promise<PixPayment | null> {
  if (!o.mp_payment_id) return null;
  const payment = (await fetchPayment(o.mp_payment_id)) as PixPayment | null;
  if (payment?.payment_method_id !== "pix" || payment.external_reference !== o.order_number) {
    return null;
  }
  if (payment.status === "approved") {
    throw new PaymentError("Este pedido já foi pago.", 409);
  }
  return payment;
}

function toCharge(payment: PixPayment): PixCharge | null {
  const data = payment.point_of_interaction?.transaction_data;
  if (!data?.qr_code || !data.qr_code_base64) return null;
  return {
    qr_code: data.qr_code,
    qr_code_base64: data.qr_code_base64,
    expires_at: payment.date_of_expiration ?? "",
  };
}

function payerNames(fullName: string): [string, string | undefined] {
  const parts = fullName.trim().split(/\s+/);
  return [parts[0] ?? fullName, parts.slice(1).join(" ") || undefined];
}

/** Cria (ou devolve) a cobrança Pix de um pedido, para mostrar o QR Code dentro da loja. */
export async function createPixPayment(orderNumber: string): Promise<PixCharge> {
  const o = await loadPayableOrder(orderNumber);

  const previous = await currentPix(o);
  const reused = previous?.status === "pending" ? toCharge(previous) : null;
  if (reused) return reused;

  const [firstName, lastName] = payerNames(o.customer_name);
  const document = (o.customer_document ?? "").replace(/\D/g, "");
  // Vence junto com a reserva. O Mercado Pago exige pelo menos 30 minutos de validade.
  const expires = new Date(
    Math.max(
      Date.parse(o.created_at) + PREFERENCE_TTL_MINUTES * 60_000,
      Date.now() + 31 * 60_000,
    ),
  );

  const { status, data } = await mpFetch<PixPayment>("/v1/payments", {
    method: "POST",
    // A mesma chave devolve o mesmo pagamento; muda só depois que um Pix anterior foi descartado.
    headers: { "X-Idempotency-Key": `pix-${o.order_number}-${o.mp_payment_id ?? "novo"}` },
    body: JSON.stringify({
      transaction_amount: Number(o.total),
      payment_method_id: "pix",
      description: `Pedido ${o.order_number} — KYN KIDS`,
      external_reference: o.order_number,
      notification_url: `${SITE_URL}/api/mercadopago/webhook`,
      date_of_expiration: expires.toISOString().replace("Z", "+00:00"),
      payer: {
        email: o.customer_email,
        first_name: firstName,
        last_name: lastName,
        ...(document.length === 11
          ? { identification: { type: "CPF", number: document } }
          : {}),
      },
    }),
  });

  const charge = status < 300 && data.id ? toCharge(data) : null;
  if (!charge) {
    console.error("[MercadoPago] Falha ao criar Pix:", status, JSON.stringify(data).slice(0, 600));
    throw new PaymentError(
      "Não foi possível gerar o Pix agora. Tente novamente em instantes.",
      502,
    );
  }

  await supabaseAdmin
    .from("store_orders")
    .update({ mp_payment_id: String(data.id), mp_status: "pending", mp_payment_type: "bank_transfer" })
    .eq("id", o.id);
  return charge;
}

/** Cria o link de pagamento com cartão (Checkout Pro) para um pedido que ainda não foi pago. */
export async function createPaymentLink(orderNumber: string): Promise<{ url: string }> {
  const o = await loadPayableOrder(orderNumber);

  // Cancela um Pix em aberto, para a cliente não pagar duas vezes.
  const pix = await currentPix(o);
  if (pix?.status === "pending") {
    const { status } = await mpFetch(`/v1/payments/${o.mp_payment_id}`, {
      method: "PUT",
      body: JSON.stringify({ status: "cancelled" }),
    });
    if (status >= 300) {
      throw new PaymentError(
        "Não foi possível trocar a forma de pagamento agora. Tente novamente em instantes.",
        502,
      );
    }
  }

  const { data: items, error: itemsError } = await supabaseAdmin
    .from("store_order_items")
    .select("product_id, product_name, size_label, color, quantity, unit_price")
    .eq("order_id", o.id);
  if (itemsError || !items?.length)
    throw new PaymentError("Não foi possível ler os itens do pedido.", 500);

  const [firstName, lastName] = payerNames(o.customer_name);
  const document = (o.customer_document ?? "").replace(/\D/g, "");
  const expires = new Date(Date.now() + PREFERENCE_TTL_MINUTES * 60_000);

  const body = {
    // Os valores vêm SEMPRE do banco, nunca do navegador.
    items: (items as unknown as ItemRow[]).map((item) => ({
      id: item.product_id,
      title:
        `${item.product_name} — tam. ${item.size_label}${item.color ? ` ${item.color}` : ""}`.slice(
          0,
          250,
        ),
      quantity: item.quantity,
      unit_price: Number(item.unit_price),
      currency_id: "BRL",
    })),
    ...(Number(o.shipping_fee) > 0
      ? { shipments: { cost: Number(o.shipping_fee), mode: "not_specified" } }
      : {}),
    payer: {
      name: firstName,
      surname: lastName,
      email: o.customer_email,
      ...(document.length === 11 ? { identification: { type: "CPF", number: document } } : {}),
    },
    external_reference: o.order_number,
    notification_url: `${SITE_URL}/api/mercadopago/webhook`,
    back_urls: {
      success: `${SITE_URL}/pedido/${o.order_number}?retorno=sucesso`,
      pending: `${SITE_URL}/pedido/${o.order_number}?retorno=pendente`,
      failure: `${SITE_URL}/pedido/${o.order_number}?retorno=falha`,
    },
    auto_return: "approved",
    statement_descriptor: "KYNKIDS",
    // Boleto demora dias e seguraria o estoque; o Pix é pago dentro da própria loja.
    payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "bank_transfer" }] },
    expires: true,
    expiration_date_to: expires.toISOString().replace("Z", "+00:00"),
  };

  const { status, data } = await mpFetch<{
    id?: string;
    init_point?: string;
    message?: string;
    cause?: unknown;
  }>("/checkout/preferences", { method: "POST", body: JSON.stringify(body) });

  if (status >= 300 || !data.id) {
    console.error(
      "[MercadoPago] Falha ao criar preferência:",
      status,
      JSON.stringify(data).slice(0, 600),
    );
    throw new PaymentError(
      "Não foi possível abrir o pagamento agora. Tente novamente em instantes.",
      502,
    );
  }

  await supabaseAdmin.from("store_orders").update({ mp_preference_id: data.id }).eq("id", o.id);

  // Teste e produção usam o mesmo init_point: no teste o cliente entra com a conta compradora de teste.
  const url = data.init_point;
  if (!url) throw new PaymentError("O Mercado Pago não devolveu o endereço de pagamento.", 502);
  return { url };
}

export type MpPayment = {
  id?: number;
  status?: string;
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  payment_type_id?: string;
};

/** Consulta o pagamento direto no Mercado Pago (fonte confiável: usa o seu token). */
export async function fetchPayment(paymentId: string): Promise<MpPayment | null> {
  const { status, data } = await mpFetch<MpPayment>(
    `/v1/payments/${encodeURIComponent(paymentId)}`,
  );
  if (status === 404) return null;
  if (status >= 300)
    throw new Error(`Mercado Pago respondeu ${status} ao consultar o pagamento ${paymentId}`);
  return data;
}

/**
 * Valida a assinatura do aviso (cabeçalho x-signature) quando MERCADOPAGO_WEBHOOK_SECRET existe.
 * Manifesto: "id:<data.id minúsculo>;request-id:<x-request-id>;ts:<ts>;" com HMAC-SHA256 em hexadecimal.
 */
export async function verifyWebhookSignature(
  request: Request,
  dataId: string | null,
): Promise<boolean> {
  const secret = process.env["MERCADOPAGO_WEBHOOK_SECRET"];
  if (!secret) return true; // sem segredo cadastrado: a confiança vem da consulta à API
  const header = request.headers.get("x-signature") ?? "";
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")];
    }),
  ) as Record<string, string | undefined>;
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;
  const requestId = request.headers.get("x-request-id");
  const manifest =
    (dataId ? `id:${dataId.toLowerCase()};` : "") +
    (requestId ? `request-id:${requestId};` : "") +
    `ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const expected = [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  if (expected.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}
