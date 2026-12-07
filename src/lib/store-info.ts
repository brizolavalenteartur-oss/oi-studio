/** Dados oficiais da loja. Usados no rodapé, nas páginas legais e no botão de WhatsApp. */
export const STORE = {
  name: "KYN KIDS",
  /** Nome empresarial, como está no Cartão CNPJ. */
  legalName: "54.118.556 TATIANA ZANOTTO BRIZOLA",
  cnpj: "54.118.556/0001-06",
  address: "Rua Hermes João Webber, 65 — Sanvitto",
  city: "Caxias do Sul/RS",
  zip: "95012-350",
  email: "kynkidsmoda@gmail.com",
  phone: "(54) 99142-6016",
  whatsapp: "5554991426016",
  /** Dias úteis para postar o pedido depois do pagamento confirmado. */
  postingDays: 3,
  /** Prazo (dias corridos) para troca de tamanho ou modelo. */
  exchangeDays: 30,
} as const;

export const whatsappUrl = (message = "Olá! Vim pelo site da KYN KIDS.") =>
  `https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(message)}`;
