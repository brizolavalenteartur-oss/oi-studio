import { createFileRoute, Link } from "@tanstack/react-router";
import { fetchCatalog } from "@/data/products";
import { LegalPage } from "@/components/store/LegalPage";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { STORE } from "@/lib/store-info";

export const Route = createFileRoute("/termos")({
  loader: () => fetchCatalog(),
  head: () => ({
    meta: [
      { title: `Termos de compra | ${SITE_NAME}` },
      {
        name: "description",
        content: "Condições de compra, pagamento e entrega da loja online KYN KIDS.",
      },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/termos") }],
  }),
  component: Page,
});

function Page() {
  return (
    <LegalPage products={Route.useLoaderData()} title="Termos de compra">
      <p>
        Esta loja, {STORE.name}, é operada por {STORE.legalName}, CNPJ {STORE.cnpj}. Ao comprar,
        você concorda com as condições abaixo. Menores de 18 anos precisam do acompanhamento de um
        responsável.
      </p>
      <h2>Produtos e preços</h2>
      <p>
        Os preços estão em reais e valem no momento do pedido. As fotos são ilustrativas e as cores
        podem variar um pouco conforme a tela. Se houver um erro evidente de preço ou de estoque,
        avisamos e devolvemos o valor pago.
      </p>
      <h2>Pagamento e reserva</h2>
      <p>
        O pagamento é feito no Mercado Pago, por Pix ou cartão. Ao enviar o pedido, as peças ficam
        reservadas por 2 horas. Sem pagamento, o pedido é cancelado e as peças voltam para a loja.
      </p>
      <h2>Entrega</h2>
      <p>
        O frete é grátis para todo o Brasil. Postamos o pedido em até {STORE.postingDays} dias úteis
        depois da confirmação do pagamento. O prazo até a sua casa depende da transportadora e da
        região. Confira o endereço antes de enviar o pedido.
      </p>
      <h2>Trocas, devoluções e privacidade</h2>
      <p>
        Veja <Link to="/trocas">Trocas e devoluções</Link> e a{" "}
        <Link to="/privacidade">Política de privacidade</Link>.
      </p>
      <h2>Lei aplicável</h2>
      <p>
        Vale a lei brasileira. Fica eleito o foro do domicílio do consumidor para resolver qualquer
        questão.
      </p>
    </LegalPage>
  );
}
