import { createFileRoute } from "@tanstack/react-router";
import { fetchCatalog } from "@/data/products";
import { OrderStatusCard } from "@/components/store/OrderStatusCard";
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

function OrderPage() {
  const products = Route.useLoaderData();
  const { numero } = Route.useParams();
  return (
    <ShopLayout products={products}>
      <main className="order-page section-shell">
        <OrderStatusCard key={numero} numero={numero} />
      </main>
    </ShopLayout>
  );
}
