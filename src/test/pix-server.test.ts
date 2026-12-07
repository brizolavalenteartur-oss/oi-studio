import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const order = {
  id: "uuid-1",
  order_number: "KYN-AAAA1111",
  customer_name: "Maria da Silva",
  customer_email: "maria@example.com",
  customer_phone: "54999999999",
  customer_document: "12345678909",
  total: 39.9,
  shipping_fee: 0,
  payment_status: "pending",
  fulfillment_status: "received",
  mp_payment_id: null as string | null,
  created_at: new Date().toISOString(),
};
const items = [
  { product_id: "p1", product_name: "Bermuda", size_label: "3", color: "", quantity: 1, unit_price: 39.9 },
];
let current = { ...order };
const updates: Record<string, unknown>[] = [];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "store_orders"
            ? { maybeSingle: async () => ({ data: current, error: null }) }
            : Promise.resolve({ data: items, error: null }),
      }),
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          updates.push(values);
          return { error: null };
        },
      }),
    }),
  },
}));

import { createPaymentLink, createPixPayment } from "@/lib/mercadopago.server";

type Call = { method: string; path: string; body: any; headers: Record<string, string> };
let calls: Call[] = [];
let existing: Record<string, unknown> = {};

const pix = (status: string, id = 111) => ({
  id,
  status,
  payment_method_id: "pix",
  external_reference: "KYN-AAAA1111",
  date_of_expiration: "2030-01-01T00:00:00.000+00:00",
  point_of_interaction: { transaction_data: { qr_code: "000201PIX", qr_code_base64: "aW1n" } },
});

beforeEach(() => {
  process.env["MERCADOPAGO_ACCESS_TOKEN"] = "APP_USR-teste";
  current = { ...order };
  updates.length = 0;
  calls = [];
  existing = {};
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace("https://api.mercadopago.com", "");
    calls.push({
      method,
      path,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    });
    if (path === "/checkout/preferences") return Response.json({ id: "pref", init_point: "https://mp/x" });
    if (method === "POST") return Response.json(pix("pending", 222), { status: 201 });
    return Response.json(existing);
  });
});
afterEach(() => vi.unstubAllGlobals());

const posts = () => calls.filter((c) => c.method === "POST");

describe("createPixPayment", () => {
  it("cria o Pix com o valor do banco e guarda o número do pagamento", async () => {
    const charge = await createPixPayment("kyn-aaaa1111");
    expect(charge).toEqual({
      qr_code: "000201PIX",
      qr_code_base64: "aW1n",
      expires_at: "2030-01-01T00:00:00.000+00:00",
    });
    const [post] = posts();
    expect(post?.path).toBe("/v1/payments");
    expect(post?.body.transaction_amount).toBe(39.9);
    expect(post?.body.payment_method_id).toBe("pix");
    expect(post?.body.external_reference).toBe("KYN-AAAA1111");
    expect(post?.headers["X-Idempotency-Key"]).toBe("pix-KYN-AAAA1111-novo");
    expect(updates).toContainEqual(expect.objectContaining({ mp_payment_id: "222" }));
  });

  it("reaproveita o Pix pendente sem criar outro", async () => {
    current.mp_payment_id = "111";
    existing = pix("pending");
    await createPixPayment("KYN-AAAA1111");
    expect(posts()).toHaveLength(0);
  });

  it("gera um novo se o anterior foi cancelado", async () => {
    current.mp_payment_id = "111";
    existing = pix("cancelled");
    await createPixPayment("KYN-AAAA1111");
    expect(posts()[0]?.headers["X-Idempotency-Key"]).toBe("pix-KYN-AAAA1111-111");
  });

  it.each([
    ["paid", "received"],
    ["refunded", "cancelled"],
    ["pending", "cancelled"],
    ["failed", "cancelled"],
  ])("recusa pedido %s/%s", async (payment, fulfillment) => {
    current.payment_status = payment;
    current.fulfillment_status = fulfillment;
    await expect(createPixPayment("KYN-AAAA1111")).rejects.toMatchObject({ status: 409 });
    expect(calls).toHaveLength(0);
  });
});

describe("createPaymentLink (cartão)", () => {
  it("não oferece Pix nem boleto", async () => {
    await createPaymentLink("KYN-AAAA1111");
    expect(posts()[0]?.body.payment_methods.excluded_payment_types).toEqual([
      { id: "ticket" },
      { id: "bank_transfer" },
    ]);
  });

  it("cancela o Pix pendente antes de abrir o cartão", async () => {
    current.mp_payment_id = "111";
    existing = pix("pending");
    await createPaymentLink("KYN-AAAA1111");
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.path).toBe("/v1/payments/111");
    expect(put?.body).toEqual({ status: "cancelled" });
  });

  it("recusa abrir o cartão se o Pix já foi aprovado", async () => {
    current.mp_payment_id = "111";
    existing = pix("approved");
    await expect(createPaymentLink("KYN-AAAA1111")).rejects.toMatchObject({ status: 409 });
    expect(posts()).toHaveLength(0);
  });
});
