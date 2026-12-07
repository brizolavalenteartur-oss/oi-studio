import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> | null;
let claimed: Row = null;
const updates: Record<string, unknown>[] = [];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => {
        updates.push(values);
        const chain = {
          eq: () => chain,
          is: () => chain,
          select: () => chain,
          maybeSingle: async () => ({ data: claimed, error: null }),
        };
        return chain;
      },
      select: () => ({
        eq: async () => ({
          data:
            table === "store_order_items"
              ? [{ product_name: "Bermuda", size_label: "3", color: "pink", quantity: 2 }]
              : [],
          error: null,
        }),
      }),
    }),
  },
}));

import { notifyPaidOrder } from "@/lib/order-notify.server";

const order = {
  id: "uuid-1",
  order_number: "KYN-AAAA1111",
  total: 79.8,
  city: "Caxias do Sul",
  state: "RS",
  payment_method: "pix",
  fulfillment_status: "received",
  customer_name: "Maria da Silva",
};
const send = vi.fn();

describe("notifyPaidOrder", () => {
  beforeEach(() => {
    process.env["RESEND_API_KEY"] = "re_teste";
    claimed = { ...order };
    updates.length = 0;
    send.mockReset().mockImplementation(async () => Response.json({ id: "email-1" }));
    vi.stubGlobal("fetch", send);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env["RESEND_API_KEY"];
  });

  const body = () => JSON.parse(String((send.mock.calls[0]?.[1] as RequestInit).body));

  it("envia o aviso para o e-mail da loja, sem dados pessoais da cliente", async () => {
    await notifyPaidOrder("KYN-AAAA1111");
    expect(body().to).toEqual(["kynkidsmoda@gmail.com"]);
    expect(body().subject).toContain("KYN-AAAA1111");
    expect(body().text).toContain("2x Bermuda — tam. 3 pink");
    expect(body().text).toContain("/admin");
    expect(body().text).not.toContain("Maria");
  });

  it("não envia de novo quando o pedido já foi avisado", async () => {
    claimed = null;
    await notifyPaidOrder("KYN-AAAA1111");
    expect(send).not.toHaveBeenCalled();
  });

  it("sem a chave cadastrada não faz nada", async () => {
    delete process.env["RESEND_API_KEY"];
    await notifyPaidOrder("KYN-AAAA1111");
    expect(send).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it("libera o pedido para nova tentativa se o envio falhar", async () => {
    send.mockImplementation(async () => new Response("erro", { status: 500 }));
    await expect(notifyPaidOrder("KYN-AAAA1111")).rejects.toThrow("500");
    expect(updates.at(-1)).toEqual({ notified_at: null });
  });

  it("alerta quando o pedido pago está sem estoque", async () => {
    claimed = { ...order, fulfillment_status: "cancelled" };
    await notifyPaidOrder("KYN-AAAA1111");
    expect(body().subject).toContain("ATENÇÃO");
  });
});
