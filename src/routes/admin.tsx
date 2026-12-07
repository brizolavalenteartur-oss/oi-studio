import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/data/products";
import { AdminStock } from "@/components/store/AdminStock";
import { KynKidsLogo } from "@/data/brand";
import { LogOut, RefreshCw, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin")({ component: AdminPage });

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_document: string | null;
  zip_code: string;
  address_line: string;
  address_number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  delivery_method: string;
  payment_method: string;
  subtotal: number;
  total: number;
  payment_status: string;
  shipping_fee: number;
  mp_payment_id: string | null;
  mp_payment_type: string | null;
  mp_status: string | null;
  paid_at: string | null;
  fulfillment_status: string;
  shipping_status: string;
  created_at: string;
  store_order_items: {
    product_name: string;
    size_label: string;
    color: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
};

const PAYMENT_STATUS: Record<string, string> = {
  pending: "Aguardando pagamento",
  paid: "Pago",
  failed: "Não pago (cancelado)",
  refunded: "Reembolsado",
};

function paymentMethodLabel(order: Pick<Order, "payment_method" | "mp_payment_type">) {
  if (order.payment_method === "pix") return "Pix";
  if (order.payment_method === "credit") return "Cartão de crédito";
  if (order.payment_method === "debit") return "Cartão de débito";
  if (order.mp_payment_type === "account_money") return "Saldo Mercado Pago";
  return "Mercado Pago (forma a definir)";
}

function AdminPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sessionEmail, setSessionEmail] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [connectingShipping, setConnectingShipping] = useState(false);
  const [shippingMessage, setShippingMessage] = useState("");
  const [tab, setTab] = useState<"orders" | "stock">("orders");
  const [orderSearch, setOrderSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("open");

  const visibleOrders = useMemo(() => {
    const term = orderSearch.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return orders.filter((order) => {
      if (statusFilter === "open" && ["delivered", "cancelled"].includes(order.fulfillment_status))
        return false;
      if (
        statusFilter !== "open" &&
        statusFilter !== "all" &&
        order.fulfillment_status !== statusFilter
      )
        return false;
      if (!term) return true;
      const text =
        `${order.order_number} ${order.customer_name} ${order.customer_email} ${order.city}`.toLowerCase();
      const numbers =
        `${order.customer_phone} ${order.customer_document ?? ""} ${order.zip_code}`.replace(
          /\D/g,
          "",
        );
      return text.includes(term) || (digits.length >= 3 && numbers.includes(digits));
    });
  }, [orders, orderSearch, statusFilter]);

  const loadOrders = async () => {
    setLoading(true);
    setError("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setSessionEmail("");
        setReady(true);
        return;
      }
      const { data: adminRow, error: adminError } = await supabase
        .from("store_admins")
        .select("email")
        .eq("user_id", userData.user.id)
        .maybeSingle();
      if (adminError || !adminRow)
        throw new Error(
          "Este usuário não tem permissão de administrador. Cadastre-o em store_admins no Supabase.",
        );
      setSessionEmail(userData.user.email ?? adminRow.email);
      const { data, error: ordersError } = await supabase
        .from("store_orders")
        .select("*, store_order_items(*)")
        .order("created_at", { ascending: false });
      if (ordersError) throw ordersError;
      setOrders((data ?? []) as Order[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar os pedidos.");
    } finally {
      setLoading(false);
      setReady(true);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("melhor_envio");
    if (result === "connected")
      setShippingMessage(
        "Conta do Melhor Envio conectada. Os tokens foram recebidos e salvos no servidor.",
      );
    if (result === "error")
      setShippingMessage(
        "Não foi possível conectar. Confira as configurações do servidor e tente novamente.",
      );
    if (result) window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) {
      setError("E-mail ou senha inválidos.");
      setLoading(false);
      return;
    }
    await loadOrders();
  };
  const connectMelhorEnvio = async () => {
    setConnectingShipping(true);
    setShippingMessage("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Sua sessão expirou. Entre novamente no painel.");
      const response = await fetch("/api/melhor-envio/authorize", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = (await response.json().catch(() => ({}))) as {
        authorizationUrl?: string;
        error?: string;
      };
      if (!response.ok || !payload.authorizationUrl) {
        throw new Error(payload.error || "Não foi possível iniciar a conexão.");
      }
      window.location.assign(payload.authorizationUrl);
    } catch (cause) {
      setShippingMessage(cause instanceof Error ? cause.message : "Falha ao iniciar a conexão.");
      setConnectingShipping(false);
    }
  };
  const signOut = async () => {
    await supabase.auth.signOut();
    setSessionEmail("");
    setOrders([]);
  };
  const updateStatus = async (id: string, status: string) => {
    if (
      status === "cancelled" &&
      !window.confirm("Cancelar este pedido? As peças voltam para o estoque.")
    )
      return;
    const { error: updateError } = await supabase
      .from("store_orders")
      .update({ fulfillment_status: status })
      .eq("id", id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await loadOrders();
  };

  return (
    <main className="admin-page">
      <header className="admin-header">
        <Link to="/" className="admin-brand">
          <KynKidsLogo className="admin-logo" alt="" />
          KYN KIDS <span>· ADMINISTRAÇÃO</span>
        </Link>
        {sessionEmail && (
          <button onClick={signOut}>
            <LogOut size={16} /> Sair
          </button>
        )}
      </header>
      {!sessionEmail ? (
        <form className="admin-login" onSubmit={signIn}>
          <ShieldCheck size={34} />
          <h1>Painel da loja</h1>
          <p>Acesso restrito à administração da KYN KIDS.</p>
          <label>
            E-mail
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="admin-error">{error}</p>}
          <button className="button-primary" disabled={loading}>
            {loading ? "Entrando..." : "Entrar no painel"}
          </button>
          <Link to="/">Voltar à loja</Link>
        </form>
      ) : (
        <section className="admin-content">
          <div className="admin-title">
            <div>
              <span className="eyebrow">ÁREA RESTRITA · {sessionEmail}</span>
              <h1>{tab === "orders" ? "Pedidos recebidos" : "Estoque e preços"}</h1>
              <p>
                {tab === "orders"
                  ? "Endereços, itens, pagamento e andamento de cada compra."
                  : "Quantidade por tamanho e cor. Cada pedido baixa o estoque; cancelar devolve."}
              </p>
            </div>
            <div className="admin-title-actions">
              <button onClick={() => void connectMelhorEnvio()} disabled={connectingShipping}>
                {connectingShipping ? "Conectando..." : "Conectar Melhor Envio"}
              </button>
              <button onClick={() => void loadOrders()}>
                <RefreshCw size={16} /> Atualizar
              </button>
            </div>
          </div>
          <div className="admin-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === "orders"}
              className={tab === "orders" ? "active" : ""}
              onClick={() => setTab("orders")}
            >
              Pedidos
            </button>
            <button
              role="tab"
              aria-selected={tab === "stock"}
              className={tab === "stock" ? "active" : ""}
              onClick={() => setTab("stock")}
            >
              Estoque
            </button>
          </div>
          {shippingMessage && (
            <p className="admin-shipping-message" role="status">
              {shippingMessage}
            </p>
          )}
          {tab === "stock" ? (
            <AdminStock />
          ) : (
            <>
              {error && <p className="admin-error">{error}</p>}
              <div className="admin-stock-tools">
                <input
                  type="search"
                  placeholder="Buscar por pedido, nome, e-mail, telefone ou CPF..."
                  aria-label="Buscar pedidos"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                />
                <label>
                  Mostrar{" "}
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="open">Em aberto</option>
                    <option value="all">Todos</option>
                    <option value="received">Recebidos</option>
                    <option value="preparing">Separando</option>
                    <option value="shipped">Enviados</option>
                    <option value="delivered">Entregues</option>
                    <option value="cancelled">Cancelados</option>
                  </select>
                </label>
                <span className="filter-count">
                  {visibleOrders.length} de {orders.length} pedido(s)
                </span>
              </div>
              {loading ? (
                <p>Carregando pedidos...</p>
              ) : orders.length === 0 ? (
                <div className="admin-empty">Nenhum pedido recebido ainda.</div>
              ) : visibleOrders.length === 0 ? (
                <div className="admin-empty">Nenhum pedido com esses filtros.</div>
              ) : (
                <div className="admin-orders">
                  {visibleOrders.map((order) => (
                    <article className="admin-order" key={order.id}>
                      <header>
                        <div>
                          <strong>{order.order_number}</strong>
                          <small>{new Date(order.created_at).toLocaleString("pt-BR")}</small>
                        </div>
                        <b>{formatPrice(Number(order.total))}</b>
                      </header>
                      <div className="admin-order-grid">
                        <div>
                          <h3>Cliente</h3>
                          <p>{order.customer_name}</p>
                          <p>{order.customer_email}</p>
                          <p>
                            {order.customer_phone}{" "}
                            {order.customer_phone.replace(/\D/g, "").length >= 10 && (
                              <a
                                href={`https://wa.me/55${order.customer_phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá! Aqui é da KYN KIDS, sobre o seu pedido ${order.order_number}.`)}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                (WhatsApp)
                              </a>
                            )}
                          </p>
                          {order.customer_document && (
                            <p>
                              CPF{" "}
                              {order.customer_document.replace(
                                /^(\d{3})(\d{3})(\d{3})(\d{2})$/,
                                "$1.$2.$3-$4",
                              )}
                            </p>
                          )}
                        </div>
                        <div>
                          <h3>Entrega</h3>
                          <p>
                            {order.address_line}, {order.address_number} {order.complement ?? ""}
                          </p>
                          <p>
                            {order.neighborhood} · {order.city}/{order.state}
                          </p>
                          <p>CEP {order.zip_code}</p>
                          <p>
                            {order.delivery_method === "malinha"
                              ? "Malinha grátis"
                              : Number(order.shipping_fee) > 0
                                ? `Envio · frete ${formatPrice(Number(order.shipping_fee))}`
                                : "Envio · frete grátis"}
                          </p>
                        </div>
                        <div>
                          <h3>Pagamento</h3>
                          <p>
                            <span className={`admin-pay-badge ${order.payment_status}`}>
                              {PAYMENT_STATUS[order.payment_status] ?? order.payment_status}
                            </span>
                          </p>
                          <p>{paymentMethodLabel(order)}</p>
                          {order.paid_at && (
                            <p>Pago em {new Date(order.paid_at).toLocaleString("pt-BR")}</p>
                          )}
                          {order.mp_status === "amount_mismatch" && (
                            <p className="admin-error">
                              O valor pago no Mercado Pago não confere com o pedido. Confira o
                              pagamento {order.mp_payment_id} antes de enviar.
                            </p>
                          )}
                          {order.payment_status === "paid" &&
                            order.fulfillment_status === "cancelled" && (
                              <p className="admin-error">
                                Pago, mas o pedido está cancelado (sem estoque para reabrir).
                                Reembolse no Mercado Pago ou reabra o pedido.
                              </p>
                            )}
                          {order.mp_payment_id && (
                            <small>Mercado Pago #{order.mp_payment_id}</small>
                          )}
                          <p>Subtotal: {formatPrice(Number(order.subtotal))}</p>
                        </div>
                      </div>
                      <div className="admin-items">
                        <h3>Produtos</h3>
                        {order.store_order_items?.map((item, i) => (
                          <p key={i}>
                            {item.quantity}× {item.product_name} · tam. {item.size_label}
                            {item.color ? ` ${item.color}` : ""} —{" "}
                            {formatPrice(Number(item.line_total))}
                          </p>
                        ))}
                      </div>
                      <footer>
                        <label>
                          Andamento do pedido
                          <select
                            value={order.fulfillment_status}
                            onChange={(e) => void updateStatus(order.id, e.target.value)}
                          >
                            <option value="received">Recebido</option>
                            <option value="preparing">Separando produtos</option>
                            <option value="shipped">Enviado</option>
                            <option value="delivered">Entregue</option>
                            <option value="cancelled">Cancelado</option>
                          </select>
                        </label>
                        <span>
                          Etiqueta de envio:{" "}
                          {order.shipping_status === "quote_pending"
                            ? "a gerar"
                            : order.shipping_status}
                        </span>
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}
