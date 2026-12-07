import { createFileRoute } from "@tanstack/react-router";
import { fetchCatalog } from "@/data/products";
import { LegalPage } from "@/components/store/LegalPage";
import { SITE_NAME, absoluteUrl } from "@/lib/site";
import { STORE } from "@/lib/store-info";

export const Route = createFileRoute("/privacidade")({
  loader: () => fetchCatalog(),
  head: () => ({
    meta: [
      { title: `Política de privacidade | ${SITE_NAME}` },
      {
        name: "description",
        content: "Quais dados a loja KYN KIDS coleta, para que usa e quais são os seus direitos.",
      },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/privacidade") }],
  }),
  component: Page,
});

function Page() {
  return (
    <LegalPage products={Route.useLoaderData()} title="Política de privacidade">
      <p>
        A {STORE.name} ({STORE.legalName}, CNPJ {STORE.cnpj}) é a responsável pelos dados pessoais
        coletados neste site, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018).
      </p>
      <h2>Dados que coletamos</h2>
      <p>
        Ao fazer um pedido: nome, e-mail, telefone, CPF, endereço de entrega e os itens comprados.
        Os dados do cartão são digitados direto no Mercado Pago e não passam pela loja.
      </p>
      <h2>Para que usamos</h2>
      <ul>
        <li>Registrar, cobrar, separar e entregar o seu pedido.</li>
        <li>Falar com você sobre o pedido, trocas e devoluções.</li>
        <li>Emitir documentos fiscais e cumprir obrigações legais.</li>
        <li>Evitar fraudes e pedidos falsos.</li>
      </ul>
      <p>Não vendemos os seus dados e não enviamos propaganda sem a sua autorização.</p>
      <h2>Com quem compartilhamos</h2>
      <ul>
        <li>Mercado Pago, para processar o pagamento.</li>
        <li>Correios e transportadoras, para a entrega.</li>
        <li>
          Fornecedores de tecnologia que hospedam o site e o banco de dados (Cloudflare e Supabase).
        </li>
        <li>ViaCEP, que recebe apenas o CEP para preencher o endereço.</li>
        <li>Autoridades, quando a lei exigir.</li>
      </ul>
      <h2>Armazenamento no seu navegador</h2>
      <p>
        Guardamos no seu navegador apenas a sacola de compras (e, para a administração da loja, o
        login). Não usamos cookies de publicidade nem de rastreamento.
      </p>
      <h2>Por quanto tempo guardamos</h2>
      <p>
        Dados de pedidos são mantidos pelo prazo exigido pela legislação fiscal e de defesa do
        consumidor (em regra, 5 anos). Depois disso, são apagados ou anonimizados.
      </p>
      <h2>Seus direitos</h2>
      <p>
        Você pode pedir para saber quais dados temos, corrigir, apagar (quando a lei permitir),
        receber uma cópia ou retirar um consentimento. Escreva para {STORE.email}.
      </p>
    </LegalPage>
  );
}
