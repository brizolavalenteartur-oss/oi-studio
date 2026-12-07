import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const fetchPixCharge = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));
vi.mock("@/lib/payment", () => ({
  fetchPixCharge: (...args: unknown[]) => fetchPixCharge(...args),
  fetchPaymentUrl: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import { OrderStatusCard } from "@/components/store/OrderStatusCard";

const status = (payment_status: string, fulfillment_status = "received") => ({
  data: { order_number: "KYN-AAAA1111", total: 39.9, payment_status, fulfillment_status },
});
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("OrderStatusCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/pedido/KYN-AAAA1111?pagamento=pix");
    rpc.mockReset().mockResolvedValue(status("pending"));
    fetchPixCharge.mockReset().mockResolvedValue({
      qr_code: "000201PIX",
      qr_code_base64: "aW1n",
      expires_at: "",
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("mostra o QR Code e troca sozinha para aprovado", async () => {
    render(<OrderStatusCard numero="KYN-AAAA1111" />);
    await tick();
    expect(screen.getByAltText("QR Code do Pix")).toBeTruthy();
    expect(screen.getByText("Copiar código Pix")).toBeTruthy();
    expect(screen.getByText("Aguardando pagamento")).toBeTruthy();

    rpc.mockResolvedValue(status("paid"));
    await tick(4000);
    expect(screen.getByText("Pagamento aprovado!")).toBeTruthy();
    expect(screen.queryByAltText("QR Code do Pix")).toBeNull();
    expect(fetchPixCharge).toHaveBeenCalledOnce();
  });

  it("consulta na hora quando a cliente volta para a aba", async () => {
    render(<OrderStatusCard numero="KYN-AAAA1111" />);
    await tick();
    rpc.mockResolvedValue(status("paid"));
    document.dispatchEvent(new Event("visibilitychange"));
    await tick();
    expect(screen.getByText("Pagamento aprovado!")).toBeTruthy();
  });

  it.each([
    ["refunded", "cancelled", "Pagamento devolvido"],
    ["pending", "cancelled", "Pedido cancelado"],
  ])("pedido %s/%s não gera QR", async (payment, fulfillment, title) => {
    rpc.mockResolvedValue(status(payment, fulfillment));
    render(<OrderStatusCard numero="KYN-AAAA1111" />);
    await tick();
    expect(screen.getByText(title)).toBeTruthy();
    expect(fetchPixCharge).not.toHaveBeenCalled();
  });

  it("mostra o erro e deixa tentar de novo se o Pix não for gerado", async () => {
    fetchPixCharge.mockRejectedValue(new Error("Não foi possível gerar o Pix agora."));
    render(<OrderStatusCard numero="KYN-AAAA1111" />);
    await tick();
    expect(screen.getByRole("alert").textContent).toContain("gerar o Pix");
    expect(screen.getByText("Pagar com Pix")).toBeTruthy();
    expect(screen.getByText("Pagar com cartão")).toBeTruthy();
  });
});
