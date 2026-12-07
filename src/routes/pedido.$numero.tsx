import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, LoaderCircle, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchCatalog, formatPrice } from "@/data/products";
import { fetchPaymentUrl } from "@/lib/payment";
import { ShopLayout } from "@/components/store/ShopLayout";
import { SITE_NAME } from "@/lib/site";

export const Route = createFileRoute("/pedido/$numero")({
  loader: () => fetchCatalog(),
  head: ({ params }) => ({
    meta: [
      { title: `Pedido ${params.numero} | ${SITE_NAME}` },
      // Página pessoal do cliente: não deve aparecer no Google.
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: OrderPage,
});

type OrderStatus = {
  order_number: string;
  total: number;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  fulfillment_status: string;
};

const POLL_MS = 4000;
const POLL_MAX = 45; // ~3 minutos esperando o aviso do Mercado Pago

function OrderPage() {
  const products = Route.useLoaderData();
  return (
    <ShopLayout products={products}>
      <OrderContent />
    </ShopLayout>
  );
}

function OrderContent() {
  const { numero } = Route.useParams();
  // O Mercado Pago volta para cá com ?retorno=sucesso | pendente | falha.
  const [retorno, setRetorno] = useState<string | undefined>(undefined);
  const [order, setOrder] = useState<OrderStatus | null | undefined>(undefined);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const polls = useRef(0);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc("get_order_status", { p_order_number: numero });
    setOrder((data as OrderStatus | null) ?? null);
    return (data as OrderStatus | null) ?? null;
  }, [numero]);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("retorno") ?? undefined;
    setRetorno(value);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      const current = await load();
      if (stopped) return;
      // O aviso do Mercado Pago pode chegar alguns segundos depois do cliente voltar.
      const waiting = current?.payment_status === "pending" && value !== "falha";
      if (waiting && polls.current++ < POLL_MAX) timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const pay = async () => {
    setPaying(true);
    setError("");
    try {
      window.location.assign(await fetchPaymentUrl(numero));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível abrir o pagamento.");
      setPaying(false);
    }
  };

  const cancelled =
    order && (order.fulfillment_status === "cancelled" || order.payment_status === "failed");
  const paid = order?.payment_status === "paid" || order?.payment_status === "refunded";

  return (
    <main className="order-page section-shell">
      {order === undefined ? (
        <div className="order-card">
          <LoaderCircle className="spin" size={44} />
          <h1>Carregando seu pedido…</h1>
        </div>
      ) : order === null ? (
        <div className="order-card">
          <XCircle size={48} />
          <h1>Pedido não encontrado</h1>
          <p>Confira o número do pedido ({numero}) ou fale com a gente pelo Instagram.</p>
          <Link className="button-pill" to="/" hash="colecao">
            Voltar à loja
          </Link>
        </div>
      ) : paid ? (
        <div className="order-card order-ok">
          <CheckCircle2 size={56} />
          <h1>Pagamento confirmado!</h1>
          <p>
            Obrigada pela compra. Seu pedido <strong>{order.order_number}</strong> no valor de{" "}
            <strong>{formatPrice(Number(order.total))}</strong> já está com a gente e será separado
            para envio. O frete é por nossa conta.
          </p>
          <Link className="button-pill" to="/" hash="colecao">
            Continuar comprando
          </Link>
        </div>
      ) : cancelled ? (
        <div className="order-card">
          <XCircle size={56} />
          <h1>Pedido cancelado</h1>
          <p>
            O pedido <strong>{order.order_number}</strong> não foi pago a tempo e as peças voltaram
            para a loja. Se ainda quiser, é só fazer um novo pedido.
          </p>
          <Link className="button-pill" to="/" hash="colecao">
            Voltar à loja
          </Link>
        </div>
      ) : (
        <div className="order-card">
          <Clock size={56} />
          <h1>
            {retorno === "falha" ? "O pagamento não foi concluído" : "Aguardando o pagamento"}
          </h1>
          <p>
            Pedido <strong>{order.order_number}</strong> · {formatPrice(Number(order.total))}.{" "}
            {retorno === "falha"
              ? "Você pode tentar de novo com outro cartão ou pelo Pix."
              : "Assim que o Mercado Pago confirmar, esta página atualiza sozinha. Suas peças ficam reservadas por 2 horas."}
          </p>
          {error && (
            <p className="checkout-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button-pill"
            type="button"
            onClick={() => void pay()}
            disabled={paying}
          >
            {paying ? "Abrindo..." : "Pagar agora"}
          </button>
        </div>
      )}
    </main>
  );
}
