import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
const remove = vi.fn();
const rpc = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => upload(...args),
        remove: (...args: unknown[]) => remove(...args),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fotos.test/${path}` } }),
      }),
    },
  },
}));
vi.mock("@/lib/image", () => ({
  shrinkPhoto: async () => ({ blob: new Blob(["x"], { type: "image/webp" }), extension: "webp" }),
}));

import { AdminNewProduct } from "@/components/store/AdminNewProduct";

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fill(price: string) {
  const photo = new File(["x"], "foto.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Foto do produto"), { target: { files: [photo] } });
  type("Nome", "Vestido teste");
  type("Tamanho", "4");
  type("Preço (R$)", price);
  type("Estoque", "3");
}

describe("AdminNewProduct", () => {
  beforeEach(() => {
    URL.createObjectURL = () => "blob:preview";
    URL.revokeObjectURL = () => {};
    upload.mockReset().mockResolvedValue({ error: null });
    remove.mockReset().mockResolvedValue({ error: null });
    rpc.mockReset().mockResolvedValue({ error: null });
  });
  afterEach(cleanup);

  it("envia a foto e cria o produto com o preço em vírgula", async () => {
    const onCreated = vi.fn();
    render(<AdminNewProduct onCreated={onCreated} onCancel={() => {}} />);
    fill("59,90");
    fireEvent.click(screen.getByText("Cadastrar produto"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("Vestido teste"));
    expect(upload).toHaveBeenCalledOnce();
    const [name, args] = rpc.mock.calls[0] as [string, { p_variants: unknown }];
    expect(name).toBe("admin_create_product");
    expect(args.p_variants).toEqual([{ size: "4", color: "", price: 59.9, stock: 3 }]);
  });

  it("não envia nada quando o preço é zero", async () => {
    render(<AdminNewProduct onCreated={() => {}} onCancel={() => {}} />);
    fill("0");
    fireEvent.click(screen.getByText("Cadastrar produto"));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("apaga a foto se o banco recusar o produto", async () => {
    rpc.mockResolvedValue({ error: { message: "Categoria inválida" } });
    render(<AdminNewProduct onCreated={() => {}} onCancel={() => {}} />);
    fill("10");
    fireEvent.click(screen.getByText("Cadastrar produto"));

    await waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect((await screen.findByRole("alert")).textContent).toContain("Categoria inválida");
  });
});
