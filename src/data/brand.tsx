import type { ImgHTMLAttributes } from "react";

/** Logo oficial da KYN KIDS (arquivo enviado pela loja, 150×150, fundo amarelo). */
export const KYN_KIDS_LOGO_SRC = "/images/kyn-kids-logo.png";

export function KynKidsLogo(props: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src={KYN_KIDS_LOGO_SRC}
      alt="KYN KIDS"
      width={150}
      height={150}
      decoding="async"
      {...props}
    />
  );
}
