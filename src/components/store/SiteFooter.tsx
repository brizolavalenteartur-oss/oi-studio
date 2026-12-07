import { Link } from "@tanstack/react-router";
import { Instagram, Mail, MapPin, MessageCircle, Truck } from "lucide-react";
import { KynKidsLogo } from "@/data/brand";
import { INSTAGRAM_URL } from "@/lib/site";
import { STORE, whatsappUrl } from "@/lib/store-info";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-cta">
        <div>
          <span className="eyebrow">KYN KIDS NO INSTAGRAM</span>
          <strong>Novidades, looks e reposições primeiro por lá.</strong>
        </div>
        <a
          className="button-pill button-pill-yellow"
          href={INSTAGRAM_URL}
          target="_blank"
          rel="noreferrer"
        >
          <Instagram size={17} /> Seguir @kynkidsmoda
        </a>
      </div>
      <div className="footer-main">
        <div className="footer-brand-col">
          <a
            href="/#inicio"
            className="brand-mark footer-brand logo-link"
            aria-label="KYN KIDS - início"
          >
            <KynKidsLogo className="kyn-logo-footer" />
          </a>
          <p>
            Moda infanto-juvenil para acompanhar
            <br />
            cada fase com conforto e personalidade.
          </p>
          <p>
            <Truck size={15} /> Frete grátis para todo o Brasil
          </p>
        </div>
        <div>
          <h4>Loja</h4>
          <a href="/#colecao">Todas as peças</a>
          <a href="/#categorias">Categorias</a>
          <a href="/#sobre">A KYN KIDS</a>
        </div>
        <div>
          <h4>Ajuda</h4>
          <Link to="/trocas">Trocas e devoluções</Link>
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos">Termos de compra</Link>
        </div>
        <div>
          <h4>Contato</h4>
          <a href={whatsappUrl()} target="_blank" rel="noreferrer">
            <MessageCircle size={15} /> {STORE.phone}
          </a>
          <a href={`mailto:${STORE.email}`}>
            <Mail size={15} /> {STORE.email}
          </a>
          <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
            <Instagram size={15} /> @kynkidsmoda
          </a>
          <p>
            <MapPin size={15} /> {STORE.address}, {STORE.city}, CEP {STORE.zip}
          </p>
        </div>
      </div>
      <div className="footer-bottom">
        <span>
          © {new Date().getFullYear()} {STORE.name} · {STORE.legalName} · CNPJ {STORE.cnpj}
        </span>
        <span>Feito para vestir boas memórias.</span>
      </div>
    </footer>
  );
}
