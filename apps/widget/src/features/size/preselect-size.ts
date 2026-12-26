/**
 * Preseleziona la taglia consigliata nel selettore della PAGINA PRODOTTO —
 * dal 2026-09-23 solo quando l'acquirente lo chiede (pulsante nel badge).
 *
 * Nasce dal collaudo del 2026-08-07: la cabina consigliava L mentre sulla
 * pagina restava selezionata XS. Il consiglio si leggeva e poi andava
 * riapplicato a mano — cioè quasi mai.
 *
 * ⚠️ Questo è l'unico punto del widget che **scrive** nel DOM del negozio
 * invece di limitarsi a leggerlo. Da qui le due regole che governano il file:
 *
 *  1. **Nel dubbio non si tocca.** Si agisce solo su un gruppo di opzioni
 *     riconosciuto come «taglia» (per nome, legend o label). Un negozio che
 *     chiama l'opzione in un modo che non riconosciamo resta com'è: preferibile
 *     a selezionare per sbaglio il colore, che è ciò che accadrebbe cercando
 *     ovunque un `value` uguale a "S" o "M".
 *  2. **Mai dentro la cabina.** Qualunque `input`/`select` con un antenato
 *     `data-cabina-*` è roba nostra (catalogo mix&match, form misure) e va
 *     saltato.
 *
 * L'evento è quello che il tema si aspetta: `.click()` sui radio (Shopify Dawn
 * ascolta il click sulla label/input, non un `checked` scritto a mano) e
 * `change` che bolla sui `select`. Scrivere la proprietà senza notificare
 * lascerebbe il tema convinto della variante vecchia — prezzo e "Aggiungi al
 * carrello" resterebbero su quella sbagliata.
 */

/** Come si chiama «taglia» nei temi delle lingue che serviamo, più le grafie
 *  tedesche senza umlaut che i temi usano spesso negli attributi. «Dimensione» è
 *  il nome predefinito di PrestaShop in italiano. */
const SIZE_OPTION_NAME = /(size|taglia|talla|gr(ö|oe|o)sse|taille|maat|dimensione|tamanho|ukuran)/i;

/** Il blocco delle opzioni (colore, taglia) nella scheda prodotto di Wix Stores. */
export const BLOCCO_OPZIONI_WIX = '[data-hook="product-options"]';

/** True se l'elemento vive dentro l'interfaccia del widget e non nel negozio. */
function isInsideWidget(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.startsWith('data-cabina')) return true;
    }
  }
  return false;
}

/**
 * Tutto il testo che, attorno a un controllo, può dire che è la taglia:
 * l'attributo `name`, l'`id`, l'`aria-label`, la `<legend>` del fieldset che lo
 * contiene e la `<label for>` che lo descrive.
 */
function optionContext(el: HTMLInputElement | HTMLSelectElement): string {
  const parts = [el.name, el.id, el.getAttribute('aria-label') ?? ''];
  const legend = el.closest('fieldset')?.querySelector('legend')?.textContent;
  if (legend) parts.push(legend);
  if (el.id) {
    // `CSS.escape` non è garantito su tutti i browser supportati: l'id qui
    // arriva dal tema del merchant e può contenere caratteri che romperebbero
    // il selettore, quindi si confronta l'attributo invece di interpolarlo.
    for (const label of Array.from(document.querySelectorAll('label[for]'))) {
      if (label.getAttribute('for') === el.id) parts.push(label.textContent ?? '');
    }
  }
  return parts.join(' ');
}

/** Confronto fra etichette di taglia: "L" == " l " == "l". */
function sameSize(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Il controllo della pagina che corrisponde a una taglia. */
export interface ControlloTaglia {
  /** Sulla pagina non è scelta NESSUNA taglia (Wix parte così; Shopify mai). */
  nessunaScelta: () => boolean;
  /** La taglia è già quella scelta sulla pagina. */
  scelta: () => boolean;
  /** Seleziona la taglia notificando il tema, come farebbe l'acquirente. */
  applica: () => void;
  /** L'opzione è ancora in pagina: il tema può averle rifatte. */
  presente: () => boolean;
}

/**
 * Cerca nel selettore taglia del negozio l'opzione `size`, **senza toccarla**.
 *
 * 📌 2026-09-23 (Arou, collaudo con Mem): la taglia consigliata non si applica
 * più da sola. Cabina la consiglia, l'acquirente la conferma con un tocco o ne
 * sceglie un'altra; per offrire quel tocco serve sapere prima se sulla pagina
 * esiste un'opzione da selezionare.
 *
 * @returns il controllo, o null se nessun selettore taglia riconoscibile la offre.
 */
export function trovaTaglia(size: string): ControlloTaglia | null {
  if (!size.trim()) return null;

  // ── Radio / pill (Shopify Dawn, WooCommerce con varianti a bottoni) ────────
  const radio = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .filter((el) => !isInsideWidget(el) && SIZE_OPTION_NAME.test(optionContext(el)))
    // Wix Stores: il `value` è un numero interno della scelta ("6"), la taglia sta
    // in `aria-label` ("M") — visto sul sito di prova il 06/12/2026. Solo dentro
    // il blocco opzioni di Wix: altrove `aria-label` può dire tutt'altro.
    .find((el) =>
      sameSize(el.closest(BLOCCO_OPZIONI_WIX) ? el.getAttribute('aria-label') ?? '' : el.value, size),
    );
  if (radio) {
    return {
      nessunaScelta: () =>
        !Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
          (altro) => altro.name === radio.name && altro.checked && !isInsideWidget(altro),
        ),
      scelta: () => radio.checked,
      applica: () => {
        if (!radio.checked) radio.click();
      },
      presente: () => radio.isConnected,
    };
  }

  // ── Select (Dawn in modalità dropdown, PrestaShop, temi classici) ──────────
  const selects = Array.from(document.querySelectorAll<HTMLSelectElement>('select')).filter(
    (el) => !isInsideWidget(el) && SIZE_OPTION_NAME.test(optionContext(el)),
  );

  for (const select of selects) {
    const option = Array.from(select.options).find(
      (o) => sameSize(o.value, size) || sameSize(o.textContent ?? '', size),
    );
    if (!option) continue;
    return {
      // Una tendina ha sempre una voce: non si scavalca.
      nessunaScelta: () => false,
      scelta: () => select.value === option.value,
      applica: () => {
        if (select.value === option.value) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
      presente: () => option.isConnected,
    };
  }

  return null;
}

/**
 * Cerca il selettore taglia del negozio e ci seleziona `size`.
 *
 * @returns true se una selezione è stata applicata (o era già quella giusta),
 *          false se nessun selettore taglia riconoscibile è stato trovato.
 */
export function preselectSizeOnPage(size: string): boolean {
  const controllo = trovaTaglia(size);
  controllo?.applica();
  return controllo != null;
}
