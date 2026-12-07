import type { ReactNode } from "react";
import type { StoreProduct } from "@/data/products";
import { STORE, whatsappUrl } from "@/lib/store-info";
import { ShopLayout } from "./ShopLayout";

type Props = { products: StoreProduct[]; title: string; children: ReactNode };

/** Moldura das páginas de Trocas, Privacidade e Termos. */
export function LegalPage({ products, title, children }: Props) {
  return (
    <ShopLayout products={products}>
      <main className="legal-page section-shell">
        <article>
          <h1>{title}</h1>
          <p className="legal-updated">Atualizado em dezembro de 2026.</p>
          {children}
          <h2>Fale com a gente</h2>
          <p>
            WhatsApp{" "}
            <a href={whatsappUrl()} target="_blank" rel="noreferrer">
              {STORE.phone}
            </a>{" "}
            · E-mail <a href={`mailto:${STORE.email}`}>{STORE.email}</a>
          </p>
          <p>
            {STORE.name} · {STORE.legalName} · CNPJ {STORE.cnpj}
            <br />
            {STORE.address}, {STORE.city}, CEP {STORE.zip}
          </p>
        </article>
      </main>
    </ShopLayout>
  );
}
