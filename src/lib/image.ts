/** Reduz a foto antes de enviar (celulares tiram fotos de vários MB). */
const MAX_SIDE = 1200;
const QUALITY = 0.82;

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));

export async function shrinkPhoto(file: File): Promise<{ blob: Blob; extension: "webp" | "jpg" }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não consegui abrir essa foto. Use um arquivo JPG ou PNG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu preparar a foto.");
  // Fundo branco: PNG transparente não fica preto ao virar JPG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const webp = await toBlob(canvas, "image/webp");
  if (webp?.type === "image/webp") return { blob: webp, extension: "webp" };
  // Navegadores sem WebP devolvem outro formato: usa JPG.
  const jpg = await toBlob(canvas, "image/jpeg");
  if (!jpg) throw new Error("Seu navegador não conseguiu preparar a foto.");
  return { blob: jpg, extension: "jpg" };
}
