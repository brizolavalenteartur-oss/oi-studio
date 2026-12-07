import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchPaymentUrl = vi.fn();
const assign = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => ({ data: { order_number: "KYN-AAAA1111" }, error: null }) },
}));
vi.mock("@/lib/payment", () => ({
  fetchPaymentUrl: (...args: unknown[]) => fetchPaymentUrl(...args),
  fetchShippingRules: async () => ({ flatFee: 0, freeMin: 0 }),
  shippingFor: () => 0,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import { CheckoutModal } from "@/components/store/CheckoutModal";

const values: [RegExp, string][] = [
  [/Nome completo/, "Maria Teste"],
  [/^E-mail/, "maria@example.com"],
  [/WhatsApp/, "54999998888"],
  [/^CPF/, "12345678909"],
  [/Estado/, "RS"],
  [/Rua/, "Rua A"],
  [/^Número/, "1"],
  [/Bairro/, "Centro"],
  [/Cidade/, "Caxias do Sul"],
];

function payWith(label: string) {
  render(<CheckoutModal items={[]} onClose={() => {}} onSuccess={() => {}} />);
  for (const [name, value] of values) {
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText(/^CEP/), { target: { value: "9501" } });
  fireEvent.click(screen.getByRole("button", { name: label }));
}

describe("CheckoutModal: forma de pagamento", () => {
  beforeEach(() => {
    assign.mockReset();
    fetchPaymentUrl.mockReset().mockResolvedValue("https://mp.test/cartao");
    vi.stubGlobal("location", { ...window.location, assign });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("Pix leva para a página do pedido, sem abrir o Mercado Pago", async () => {
    payWith("Pagar com Pix");
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/pedido/KYN-AAAA1111?pagamento=pix"),
    );
    expect(fetchPaymentUrl).not.toHaveBeenCalled();
  });

  it("cartão abre o Mercado Pago", async () => {
    payWith("Pagar com cartão");
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://mp.test/cartao"));
  });
});
