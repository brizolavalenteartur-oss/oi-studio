import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice, variantLabel } from "@/data/products";
import type { CartLine } from "@/lib/cart";
import { isValidCpf, lookupCep, maskCep, maskCpf, maskPhone, onlyDigits } from "@/lib/br";
import {
  fetchPaymentUrl,
  fetchShippingRules,
  shippingFor,
  type ShippingRules,
} from "@/lib/payment";
import { ArrowLeft, CheckCircle2, LoaderCircle, X } from "lucide-react";

type Props = {
  items: CartLine[];
  onClose: () => void;
  onSuccess: () => void;
  /** Chamado quando o banco recusa o pedido por falta de estoque, para recarregar o catálogo. */
  onStockError?: () => void;
};

type CustomerForm = {
  name: string;
  email: string;
  phone: string;
  cpf: string;
  zip_code: string;
  address_line: string;
  address_number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
};

const initialCustomer: CustomerForm = {
  name: "",
  email: "",
  phone: "",
  cpf: "",
  zip_code: "",
  address_line: "",
  address_number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
};

type CepStatus = "idle" | "loading" | "found" | "not-found";

export function CheckoutModal({ items, onClose, onSuccess, onStockError }: Props) {
  const [customer, setCustomer] = useState<CustomerForm>(initialCustomer);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  /** "opening" enquanto vamos ao Mercado Pago; "failed" se o link de pagamento não abriu. */
  const [payState, setPayState] = useState<"idle" | "opening" | "failed">("idle");
  const [payError, setPayError] = useState("");
  const [shippingRules, setShippingRules] = useState<ShippingRules>({ flatFee: 0, freeMin: 0 });
  const subtotal = items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0);
  const shipping = shippingFor(subtotal, shippingRules);
  const total = subtotal + shipping;

  useEffect(() => {
    void fetchShippingRules().then(setShippingRules);
  }, []);

  /** Abre o pagamento com cartão no Mercado Pago. O pedido já está registrado e as peças reservadas. */
  const openPayment = async (number: string) => {
    setPayState("opening");
    setPayError("");
    try {
      window.location.assign(await fetchPaymentUrl(number));
    } catch (cause) {
      setPayError(cause instanceof Error ? cause.message : "Não foi possível abrir o pagamento.");
      setPayState("failed");
    }
  };

  const [cepStatus, setCepStatus] = useState<CepStatus>("idle");
  const numberRef = useRef<HTMLInputElement>(null);
  // Botão clicado. Enter no formulário "clica" o primeiro botão: Pix.
  const methodRef = useRef<"pix" | "card">("pix");
  const cpfInvalid =
    customer.cpf.length > 0 && onlyDigits(customer.cpf).length === 11 && !isValidCpf(customer.cpf);

  const update = (field: keyof CustomerForm, value: string) => {
    setCustomer((current) => ({ ...current, [field]: value }));
  };

  // Ao completar o CEP, busca rua, bairro, cidade e UF no ViaCEP.
  const cepDigits = onlyDigits(customer.zip_code);
  useEffect(() => {
    if (cepDigits.length !== 8) {
      setCepStatus("idle");
      return;
    }
    const controller = new AbortController();
    setCepStatus("loading");
    void lookupCep(cepDigits, controller.signal).then((address) => {
      if (controller.signal.aborted) return;
      if (!address) {
        setCepStatus("not-found");
        return;
      }
      setCustomer((current) => ({
        ...current,
        address_line: address.street || current.address_line,
        neighborhood: address.neighborhood || current.neighborhood,
        city: address.city,
        state: address.state,
      }));
      setCepStatus("found");
      numberRef.current?.focus();
    });
    return () => controller.abort();
  }, [cepDigits]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const method = methodRef.current;
    setError("");
    if (!isValidCpf(customer.cpf)) {
      setError("Confira o CPF: os números não conferem.");
      return;
    }
    if (onlyDigits(customer.phone).length < 10) {
      setError("Informe o telefone com DDD.");
      return;
    }
    setLoading(true);
    try {
      const { data, error: submitError } = await supabase.rpc("submit_store_order", {
        p_customer: customer,
        p_items: items.map((item) => ({
          product_id: item.product.id,
          variant_index: item.variant.index,
          quantity: item.quantity,
        })),
        p_payment_method: "mercadopago",
        p_delivery_method: "shipping",
      });
      if (submitError) throw submitError;
      const result = data as { order_number?: string } | null;
      if (!result?.order_number)
        throw new Error("O pedido foi enviado, mas não recebemos o número de confirmação.");
      setOrderNumber(result.order_number);
      onSuccess();
      if (method === "pix") {
        window.location.assign(`/pedido/${result.order_number}?pagamento=pix`);
      } else {
        await openPayment(result.order_number);
      }
    } catch (cause) {
      console.error("KYN KIDS checkout:", cause);
      const message =
        cause && typeof cause === "object" && "message" in cause ? String(cause.message) : "";
      if (/estoque insuficiente|indisponível/i.test(message)) {
        setError(
          `${message}. Atualizamos a sacola com o estoque atual — ajuste os itens e tente de novo.`,
        );
        onStockError?.();
      } else {
        setError(message || "Não foi possível enviar o pedido. Tente novamente.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="checkout-backdrop" role="presentation" onClick={onClose}>
      <section
        className="checkout-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="checkout-heading">
          <div>
            <span className="eyebrow">KYN KIDS · FINALIZAÇÃO</span>
            <h2 id="checkout-title">{orderNumber ? "Pagamento" : "Seus dados e entrega"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <X size={21} />
          </button>
        </header>
        {orderNumber ? (
          <div className="checkout-success">
            {payState === "failed" ? (
              <>
                <CheckCircle2 size={48} />
                <h3>Pedido registrado</h3>
                <p>
                  Seu número de pedido é <strong>{orderNumber}</strong>. Suas peças estão reservadas
                  por 2 horas, mas o pagamento ainda não foi aberto.
                </p>
                <p className="checkout-error" role="alert">
                  {payError}
                </p>
                <button
                  className="button-primary full-button"
                  type="button"
                  onClick={() => void openPayment(orderNumber)}
                >
                  Tentar abrir o pagamento de novo
                </button>
                <Link
                  className="checkout-back"
                  to="/pedido/$numero"
                  params={{ numero: orderNumber }}
                  onClick={onClose}
                >
                  Ver meu pedido
                </Link>
              </>
            ) : (
              <>
                <LoaderCircle className="spin" size={48} />
                <h3>Abrindo o pagamento…</h3>
                <p>
                  Pedido <strong>{orderNumber}</strong>. Só um instante.
                </p>
              </>
            )}
          </div>
        ) : (
          <form className="checkout-form" onSubmit={submit}>
            <div className="checkout-section-title">
              <span>01</span>
              <h3>Quem está comprando?</h3>
            </div>
            <div className="checkout-fields">
              <label>
                Nome completo
                <input
                  required
                  autoComplete="name"
                  value={customer.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </label>
              <label>
                E-mail
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={customer.email}
                  onChange={(e) => update("email", e.target.value)}
                />
              </label>
              <label>
                WhatsApp / telefone
                <input
                  required
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  placeholder="(54) 99999-9999"
                  value={customer.phone}
                  onChange={(e) => update("phone", maskPhone(e.target.value))}
                />
              </label>
              <label>
                CPF
                <input
                  required
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  aria-invalid={cpfInvalid}
                  aria-describedby="cpf-help"
                  value={customer.cpf}
                  onChange={(e) => update("cpf", maskCpf(e.target.value))}
                />
                <small id="cpf-help" className={cpfInvalid ? "field-hint error" : "field-hint"}>
                  {cpfInvalid
                    ? "CPF inválido — confira os números."
                    : "Necessário para a etiqueta de envio e a nota fiscal."}
                </small>
              </label>
            </div>
            <div className="checkout-section-title">
              <span>02</span>
              <h3>Endereço de entrega</h3>
            </div>
            <div className="checkout-fields checkout-address">
              <label>
                CEP
                <input
                  required
                  autoComplete="postal-code"
                  inputMode="numeric"
                  maxLength={9}
                  placeholder="00000-000"
                  aria-describedby="cep-help"
                  value={customer.zip_code}
                  onChange={(e) => update("zip_code", maskCep(e.target.value))}
                />
                <small
                  id="cep-help"
                  className={cepStatus === "not-found" ? "field-hint error" : "field-hint"}
                  aria-live="polite"
                >
                  {cepStatus === "loading" && "Buscando endereço..."}
                  {cepStatus === "found" && "Endereço preenchido. Confira e informe o número."}
                  {cepStatus === "not-found" &&
                    "CEP não encontrado — preencha o endereço manualmente."}
                  {cepStatus === "idle" && (
                    <a
                      href="https://buscacepinter.correios.com.br/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Não sei meu CEP
                    </a>
                  )}
                </small>
              </label>
              <label>
                Estado (UF)
                <input
                  required
                  maxLength={2}
                  autoComplete="address-level1"
                  value={customer.state}
                  onChange={(e) =>
                    update("state", e.target.value.replace(/[^a-z]/gi, "").toUpperCase())
                  }
                />
              </label>
              <label className="field-wide">
                Rua / avenida
                <input
                  required
                  autoComplete="street-address"
                  value={customer.address_line}
                  onChange={(e) => update("address_line", e.target.value)}
                />
              </label>
              <label>
                Número
                <input
                  required
                  ref={numberRef}
                  value={customer.address_number}
                  onChange={(e) => update("address_number", e.target.value)}
                />
              </label>
              <label>
                Complemento
                <input
                  value={customer.complement}
                  onChange={(e) => update("complement", e.target.value)}
                />
              </label>
              <label>
                Bairro
                <input
                  required
                  autoComplete="address-level3"
                  value={customer.neighborhood}
                  onChange={(e) => update("neighborhood", e.target.value)}
                />
              </label>
              <label>
                Cidade
                <input
                  required
                  autoComplete="address-level2"
                  value={customer.city}
                  onChange={(e) => update("city", e.target.value)}
                />
              </label>
            </div>
            <div className="checkout-section-title">
              <span>03</span>
              <h3>Pagamento e entrega</h3>
            </div>
            <p className="checkout-pay-note">
              No <b>Pix</b>, o QR Code aparece aqui na loja. No <b>cartão</b>, você paga no ambiente
              seguro do Mercado Pago, e os dados do cartão não passam pela loja.
            </p>
            <ul className="checkout-summary">
              {items.map((item) => (
                <li key={`${item.product.id}-${item.variant.index}`}>
                  <span>
                    {item.quantity}× {item.product.name} · tam. {variantLabel(item.variant)}
                  </span>
                  <b>{formatPrice(item.variant.price * item.quantity)}</b>
                </li>
              ))}
            </ul>
            <div className="checkout-line">
              <span>Subtotal dos produtos</span>
              <span>{formatPrice(subtotal)}</span>
            </div>
            <div className="checkout-line">
              <span>Frete</span>
              <span className={shipping === 0 ? "free-shipping" : undefined}>
                {shipping === 0 ? "Grátis" : formatPrice(shipping)}
              </span>
            </div>
            <div className="checkout-total">
              <span>Total</span>
              <strong>{formatPrice(total)}</strong>
            </div>
            <p className="checkout-disclaimer">
              Ao continuar, suas peças ficam reservadas por 2 horas. Se o pagamento não for
              concluído nesse prazo, o pedido é cancelado e as peças voltam para a loja.
            </p>
            <p className="checkout-terms">
              Ao continuar, você concorda com os{" "}
              <a href="/termos" target="_blank" rel="noreferrer">
                Termos de compra
              </a>{" "}
              e a{" "}
              <a href="/privacidade" target="_blank" rel="noreferrer">
                Política de privacidade
              </a>
              .
            </p>
            {error && (
              <p className="checkout-error" role="alert">
                {error}
              </p>
            )}
            <div className="checkout-actions">
              <button type="button" className="checkout-back" onClick={onClose}>
                <ArrowLeft size={16} /> Voltar à sacola
              </button>
              <div className="checkout-pay-buttons">
                <button
                  type="submit"
                  className="button-primary"
                  disabled={loading}
                  onClick={() => (methodRef.current = "pix")}
                >
                  {loading ? (
                    <>
                      <LoaderCircle className="spin" size={17} /> Registrando...
                    </>
                  ) : (
                    <>Pagar com Pix</>
                  )}
                </button>
                <button
                  type="submit"
                  className="button-primary"
                  disabled={loading}
                  onClick={() => (methodRef.current = "card")}
                >
                  Pagar com cartão
                </button>
              </div>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
