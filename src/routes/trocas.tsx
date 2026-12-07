import { createFileRoute } from "@tanstack/react-router";
import { fetchCatalog } from "@/data/products";
import { LegalPage } from "@/components/store/LegalPage";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { STORE } from "@/lib/store-info";

export const Route = createFileRoute("/trocas")({
  loader: () => fetchCatalog(),
  head: () => ({
    meta: [
      { title: `Trocas e devoluções | ${SITE_NAME}` },
      {
        name: "description",
        content: "Como trocar ou devolver uma compra feita na loja online KYN KIDS.",
      },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/trocas") }],
  }),
  component: Page,
});

function Page() {
  return (
    <LegalPage products={Route.useLoaderData()} title="Trocas e devoluções">
      <h2>Desistência da compra (7 dias)</h2>
      <p>
        Você pode desistir da compra em até 7 dias corridos depois de receber o pedido, sem precisar
        explicar o motivo (art. 49 do Código de Defesa do Consumidor). Devolvemos todo o valor pago,
        e o envio da devolução é por nossa conta.
      </p>
      <h2>Troca de tamanho ou modelo ({STORE.exchangeDays} dias)</h2>
      <p>
        Você pode pedir a troca em até {STORE.exchangeDays} dias corridos depois de receber. A peça
        precisa estar sem uso, sem lavagem e com a etiqueta. O envio da peça até nós é por conta de
        quem comprou; o envio da nova peça é por nossa conta. A troca depende de haver estoque. Se
        não houver, você escolhe outra peça ou recebe o dinheiro de volta.
      </p>
      <h2>Peça com defeito (90 dias)</h2>
      <p>
        Se a peça chegar com defeito, avise em até 90 dias. Nós pagamos o envio, analisamos e
        resolvemos em até 30 dias. Se o defeito não for resolvido nesse prazo, você escolhe entre
        outra peça, o dinheiro de volta ou um abatimento no preço.
      </p>
      <h2>Como pedir</h2>
      <p>
        Chame no WhatsApp ou mande um e-mail com o número do pedido (começa com KYN-), o motivo e,
        em caso de defeito, fotos. Responderemos com as instruções de envio. Não envie a peça antes
        de falar com a gente.
      </p>
      <h2>Reembolso</h2>
      <p>
        O reembolso é feito pelo Mercado Pago, na mesma forma de pagamento, depois que a peça chegar
        e for conferida. No Pix o valor costuma cair rápido. No cartão, pode aparecer em até duas
        faturas, conforme o banco.
      </p>
    </LegalPage>
  );
}
