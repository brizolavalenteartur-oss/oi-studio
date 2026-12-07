import { useEffect, useRef } from "react";

export const HERO_POSTER = "/media/hero-poster.webp";
// Servidos por src/routes/videos.$file.ts, que responde pedaços (Range) como o Safari exige.
// Os arquivos em si ficam em public/media/.
const DESKTOP_SRC = "/videos/hero-desktop.mp4"; // 1280×720, sem áudio, ~1,5 MB
const MOBILE_SRC = "/videos/hero-mobile.mp4"; // recorte vertical 648×720, ~0,9 MB
/** Até esta largura a área do Hero é quase quadrada: o recorte vertical economiza banda e enquadra melhor. */
const MOBILE_QUERY = "(max-width: 480px)";

/**
 * Vídeo do Hero: autoplay, loop, mudo, sem controles e com poster.
 *
 * - O React não escreve o atributo `muted` no HTML do servidor, e sem ele o navegador
 *   (sobretudo no iPhone) bloqueia o autoplay. Por isso garantimos `muted` e chamamos
 *   `play()` depois de montar.
 * - Fora da tela o vídeo pausa (economiza CPU e bateria) e volta ao reaparecer.
 * - Quem pediu ao sistema "reduzir movimento" ou "economia de dados" vê só o poster.
 */
export function HeroVideo({ label }: { label: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = Boolean(
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
    );
    if (reduceMotion || saveData) {
      video.pause();
      video.removeAttribute("autoplay");
      return;
    }

    const play = () => {
      void video.play().catch(() => {
        // Autoplay recusado pelo navegador: o poster continua visível.
      });
    };
    play();

    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) play();
        else video.pause();
      },
      { threshold: 0.1 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      className="hero-video"
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      poster={HERO_POSTER}
      aria-label={label}
      disablePictureInPicture
      disableRemotePlayback
    >
      <source src={MOBILE_SRC} type="video/mp4" media={MOBILE_QUERY} />
      <source src={DESKTOP_SRC} type="video/mp4" />
    </video>
  );
}
