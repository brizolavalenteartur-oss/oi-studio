import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Copy, LoaderCircle, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/data/products";
import { fetchPaymentUrl, fetchPixCharge, type PixCharge } from "@/lib/payment";

type OrderStatus = {
  order_number: string;
  total: number;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  fulfillment_status: string;
};

const POLL_MS = 4000;
const POLL_MAX = 2100; // cobre toda a reserva (2 horas) com folga

/** Situação do pedido: QR Code do Pix enquanto não foi pago e a confirmação quando o pagamento cai. */
export function OrderStatusCard({ numero }: { numero: string }) {
  // ?pagamento=pix vem da finalização; ?retorno=... vem do Mercado Pago (cartão).
  const [retorno, setRetorno] = useState<string | undefined>(undefined);
  const [order, setOrder] = useState<OrderStatus | null | undefined>(undefined);
  const [wantsPix, setWantsPix] = useState(false);
  const [pix, setPix] = useState<PixCharge | null>(null);
  const [busy, setBusy] = useState<"pix" | "card" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setRetorno(query.get("retorno") ?? undefined);
    setWantsPix(query.get("pagamento") === "pix");

    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let polls = 0;
    const tick = async () => {
      if (timer) clearTimeout(timer);
      const { data, error: loadError } = await supabase.rpc("get_order_status", {
        p_order_number: numero,
      });
      if (stopped) return;
      const current = (data as OrderStatus | null) ?? null;
      // Falha de rede no meio da espera não apaga o que já está na tela.
      if (!loadError) setOrder(current);
      const waiting = loadError || current?.payment_status === "pending";
      if (timer) clearTimeout(timer);
      if (waiting && polls++ < POLL_MAX) timer = setTimeout(() => void tick(), POLL_MS);
    };
    // No celular o navegador pausa a página enquanto a cliente está no app do banco.
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [numero]);

  const open =
    order?.payment_status === "pending" && order.fulfillment_status !== "cancelled";

  const showPix = useCallback(async () => {
    setBusy("pix");
    setError("");
    try {
      setPix(await fetchPixCharge(numero));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar o Pix.");
    } finally {
      setBusy(null);
    }
  }, [numero]);

  useEffect(() => {
    if (open && wantsPix) void showPix();
  }, [open, wantsPix, showPix]);

  const payByCard = async () => {
    setBusy("card");
    setError("");
    setPix(null); // o servidor cancela o Pix em aberto; o QR antigo não pode mais ser usado
    try {
      window.location.assign(await fetchPaymentUrl(numero));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível abrir o pagamento.");
    }
    // Libera os botões caso a cliente volte do Mercado Pago pelo botão "voltar".
    setBusy(null);
  };

  const copy = async () => {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.qr_code);
      setCopied(true);
    } catch {
      setError("Não consegui copiar. Selecione o código e copie manualmente.");
    }
  };

  if (order === undefined) {
    return (
      <div className="order-card">
        <LoaderCircle className="spin" size={44} />
        <h1>Carregando seu pedido…</h1>
      </div>
    );
  }
  if (order === null) {
    return (
      <div className="order-card">
        <XCircle size={48} />
        <h1>Pedido não encontrado</h1>
        <p>Confira o número do pedido ({numero}) ou fale com a gente pelo Instagram.</p>
        <Link className="button-pill" to="/" hash="colecao">
          Voltar à loja
        </Link>
      </div>
    );
  }

  const summary = (
    <>
      <strong>{order.order_number}</strong> · {formatPrice(Number(order.total))}
    </>
  );

  if (order.payment_status === "paid") {
    return (
      <div className="order-card order-ok" role="status">
        <CheckCircle2 size={56} />
        <h1>Pagamento aprovado!</h1>
        <p>
          Obrigada pela compra. Seu pedido <strong>{order.order_number}</strong> no valor de{" "}
          <strong>{formatPrice(Number(order.total))}</strong> já está com a gente e será separado
          para envio. O frete é por nossa conta.
        </p>
        <Link className="button-pill" to="/" hash="colecao">
          Continuar comprando
        </Link>
      </div>
    );
  }
  if (order.payment_status === "refunded" || !open) {
    const refunded = order.payment_status === "refunded";
    return (
      <div className="order-card">
        <XCircle size={56} />
        <h1>{refunded ? "Pagamento devolvido" : "Pedido cancelado"}</h1>
        <p>
          {refunded ? (
            <>O valor do pedido {summary} foi devolvido pelo Mercado Pago.</>
          ) : (
            <>
              O pedido <strong>{order.order_number}</strong> não foi pago a tempo e as peças
              voltaram para a loja. Se ainda quiser, é só fazer um novo pedido.
            </>
          )}
        </p>
        <Link className="button-pill" to="/" hash="colecao">
          Voltar à loja
        </Link>
      </div>
    );
  }

  return (
    <div className="order-card">
      <Clock size={48} />
      <h1>{retorno === "falha" ? "O pagamento não foi concluído" : "Aguardando pagamento"}</h1>
      <p>Pedido {summary}</p>
      {pix ? (
        <>
          <img
            className="pix-qr"
            src={`data:image/png;base64,${pix.qr_code_base64}`}
            alt="QR Code do Pix"
          />
          <p>
            Abra o app do seu banco e leia o QR Code, ou copie o código e use o “Pix copia e cola”.
          </p>
          <textarea
            className="pix-code"
            readOnly
            rows={3}
            value={pix.qr_code}
            aria-label="Código Pix"
            onFocus={(event) => event.target.select()}
          />
          <button className="button-pill" type="button" onClick={() => void copy()}>
            <Copy size={16} /> {copied ? "Código copiado!" : "Copiar código Pix"}
          </button>
          <p>Esta página avisa sozinha quando o pagamento for aprovado.</p>
        </>
      ) : (
        <>
          <p>Suas peças ficam reservadas por 2 horas.</p>
          <button
            className="button-pill"
            type="button"
            onClick={() => void showPix()}
            disabled={busy !== null}
          >
            {busy === "pix" ? "Gerando Pix..." : "Pagar com Pix"}
          </button>
        </>
      )}
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="pix-switch"
        type="button"
        onClick={() => void payByCard()}
        disabled={busy !== null}
      >
        {busy === "card" ? "Abrindo..." : "Pagar com cartão"}
      </button>
    </div>
  );
}
