import { useEffect, useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { shrinkPhoto } from "@/lib/image";

const CATEGORIES = ["Meninas", "Meninos", "Bebês", "Conjuntos"];

type Row = { size: string; color: string; price: string; stock: string };
const emptyRow = (price = ""): Row => ({ size: "", color: "", price, stock: "1" });

type Props = { onCreated: (name: string) => void; onCancel: () => void };

export function AdminNewProduct({ onCreated, onCancel }: Props) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Meninas");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const setRow = (index: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!photo) {
      setError("Escolha a foto do produto.");
      return;
    }
    const variants = rows.map((row) => ({
      size: row.size.trim(),
      color: row.color.trim(),
      price: Number(row.price.replace(",", ".")),
      stock: Number(row.stock),
    }));
    const invalid = variants.find(
      (v) => !v.size || !(v.price > 0) || !Number.isInteger(v.stock) || v.stock < 0,
    );
    if (invalid) {
      setError("Preencha tamanho, preço maior que zero e estoque em todas as linhas.");
      return;
    }

    setSaving(true);
    let path = "";
    try {
      const { blob, extension } = await shrinkPhoto(photo);
      path = `${crypto.randomUUID()}.${extension}`;
      const bucket = supabase.storage.from("produtos");
      const { error: uploadError } = await bucket.upload(path, blob, {
        contentType: blob.type,
        cacheControl: "31536000",
      });
      if (uploadError) throw new Error(`Não consegui enviar a foto: ${uploadError.message}`);

      const { error: createError } = await supabase.rpc("admin_create_product", {
        p_product: {
          name: name.trim(),
          category,
          description: description.trim(),
          image_url: bucket.getPublicUrl(path).data.publicUrl,
        },
        p_variants: variants,
      });
      if (createError) {
        await bucket.remove([path]); // não deixa foto órfã
        throw new Error(createError.message);
      }
      onCreated(name.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível cadastrar o produto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="admin-new-product" onSubmit={submit}>
      <h2>Novo produto</h2>
      <div className="admin-new-grid">
        <label className="admin-photo">
          {preview ? <img src={preview} alt="Prévia da foto" /> : <ImagePlus size={34} />}
          <span>{photo ? "Trocar foto" : "Escolher foto"}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Foto do produto"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </label>
        <div className="admin-new-fields">
          <label>
            Nome
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Categoria
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Descrição (opcional)
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        </div>
      </div>

      <h3>Tamanhos, preço e estoque</h3>
      {rows.map((row, i) => (
        <div className="admin-new-row" key={i}>
          <label>
            Tamanho
            <input value={row.size} onChange={(e) => setRow(i, { size: e.target.value })} />
          </label>
          <label>
            Cor (opcional)
            <input value={row.color} onChange={(e) => setRow(i, { color: e.target.value })} />
          </label>
          <label>
            Preço (R$)
            <input
              inputMode="decimal"
              value={row.price}
              onChange={(e) => setRow(i, { price: e.target.value })}
            />
          </label>
          <label>
            Estoque
            <input
              type="number"
              min={0}
              step={1}
              value={row.stock}
              onChange={(e) => setRow(i, { stock: e.target.value })}
            />
          </label>
          <button
            type="button"
            aria-label="Remover tamanho"
            disabled={rows.length === 1}
            onClick={() => setRows((current) => current.filter((_, index) => index !== i))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="admin-stock-add"
        onClick={() => setRows((current) => [...current, emptyRow(current.at(-1)?.price)])}
      >
        <Plus size={14} /> Outro tamanho/cor
      </button>

      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <div className="admin-new-actions">
        <button type="button" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" className="admin-new-save" disabled={saving}>
          {saving ? "Cadastrando..." : "Cadastrar produto"}
        </button>
      </div>
    </form>
  );
}
