/**
 * Effetto specchio (16/12/2026, scelta A di Arou): durante la prova si vede la foto scattata, con sopra la
 * taglia consigliata; quando il risultato è pronto sfuma sopra la foto nello stesso riquadro, poi si apre
 * il risultato come prima. La taglia arriva prima dell'immagine: «la tabella misure è il prodotto».
 */

/** Quanto dura la dissolvenza della foto nel risultato. */
export const DISSOLVENZA_MS = 900;
/** Oltre questo il risultato non si aspetta: si apre comunque, senza effetto. */
const ATTESA_MAX_MS = 5000;

export interface Specchio {
  el: HTMLElement;
  mostraTaglia(testo: string): void;
  /** Il risultato sfuma sopra la foto. Risolve a dissolvenza finita, o subito se l'immagine non arriva. */
  trasforma(url: string): Promise<void>;
}

export function creaSpecchio(foto: string, testoAttesa: string, colore: string): Specchio {
  stile();
  const el = document.createElement('div');
  el.setAttribute('data-cabina-rendering', '');
  el.setAttribute('data-cabina-specchio', '');
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;text-align:center;';

  const taglia = document.createElement('p');
  taglia.setAttribute('data-cabina-specchio-taglia', '');
  taglia.setAttribute('aria-live', 'polite');
  taglia.style.cssText = 'margin:0;font-size:16px;font-weight:700;color:#1a1a1a;min-height:1.4em;';

  const riquadro = document.createElement('div');
  riquadro.style.cssText = 'position:relative;overflow:hidden;border-radius:8px;height:min(400px,55vh);aspect-ratio:4/5;background:#f3f4f6;';
  const img = document.createElement('img');
  img.src = foto;
  img.alt = '';
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;';
  // Il riflesso che attraversa la foto mentre si aspetta.
  const riflesso = document.createElement('div');
  riflesso.setAttribute('data-cabina-specchio-riflesso', '');
  riflesso.style.cssText =
    'position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,0.45) 50%,transparent 70%);background-size:250% 100%;animation:cabina-specchio 2.2s ease-in-out infinite;';
  riquadro.append(img, riflesso);

  const attesa = document.createElement('p');
  attesa.style.cssText = 'display:flex;align-items:center;gap:8px;margin:0;font-size:14px;color:#333;';
  const punto = document.createElement('span');
  punto.setAttribute('data-cabina-specchio-punto', '');
  punto.style.cssText = `width:16px;height:16px;border:2px solid #e0e0e0;border-top-color:${colore};border-radius:50%;animation:cabina-spin 0.8s linear infinite;`;
  attesa.append(punto, testoAttesa);

  el.append(taglia, riquadro, attesa);

  return {
    el,
    mostraTaglia(testo) {
      taglia.textContent = testo;
    },
    async trasforma(url) {
      const risultato = new Image();
      risultato.alt = '';
      risultato.style.cssText = `position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity ${DISSOLVENZA_MS}ms ease-in-out;`;
      const caricata = await new Promise<boolean>((ok) => {
        const t = setTimeout(() => ok(false), ATTESA_MAX_MS);
        risultato.onload = () => (clearTimeout(t), ok(true));
        risultato.onerror = () => (clearTimeout(t), ok(false));
        risultato.src = url;
      });
      if (!caricata || !el.isConnected) return;
      riflesso.remove();
      attesa.remove();
      riquadro.appendChild(risultato);
      const senzaMoto = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (senzaMoto) risultato.style.transition = 'none';
      // Un fotogramma con opacity 0, poi la transizione.
      void risultato.offsetWidth;
      risultato.style.opacity = '1';
      if (!senzaMoto) await new Promise((ok) => setTimeout(ok, DISSOLVENZA_MS + 100));
    },
  };
}

function stile(): void {
  if (document.getElementById('cabina-specchio-styles')) return;
  const s = document.createElement('style');
  s.id = 'cabina-specchio-styles';
  s.textContent =
    '@keyframes cabina-specchio{from{background-position:150% 0}to{background-position:-100% 0}}' +
    '@keyframes cabina-spin{to{transform:rotate(360deg)}}' +
    '@media (prefers-reduced-motion: reduce){[data-cabina-specchio-riflesso],[data-cabina-specchio-punto]{animation:none!important}}';
  document.head.appendChild(s);
}
