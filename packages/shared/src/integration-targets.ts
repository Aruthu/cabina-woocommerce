/**
 * Dove il widget cerca il pulsante e dove cerca l'immagine del capo.
 *
 * ⚠️ **Questi due elenchi stanno qui perché sono documentati.** Vivevano in
 * `apps/widget/src/widget.ts` e `apps/widget/src/utils/product-image.ts`, e
 * finché ci sono rimasti la pagina `/en/docs` avrebbe dovuto **ricopiarli**.
 * Una copia non sa quando l'originale cambia: il 19/08 lo stesso repo ha speso
 * una PR intera a rettificare una riga di documentazione che era vera quando fu
 * scritta e falsa il giorno dopo, e nessun test l'aveva vista.
 *
 * 🔑 Importati, invece, i due documenti non possono invecchiare in silenzio:
 * togliere un selettore lo toglie anche dalla tabella che lo promette.
 *
 * I commenti che spiegano *perché* un selettore c'è restano qui, non nella
 * documentazione: la pagina pubblica dice a un negoziante cosa fare, non
 * perché il 26/07 WooCommerce ci abbia colto in fallo.
 *
 * ⚠️ **La piattaforma sta accanto al selettore, non si deduce dal suo testo**
 * (rilievo Kilo del 19/08). Prima la guida la indovinava da una `piattaformaDi`
 * che, per qualunque selettore non riconosciuto, rispondeva `'Shopify'`: un
 * selettore PrestaShop chiamato `.foo` sarebbe finito nella tabella pubblica
 * etichettato Shopify, **senza che niente si rompesse**. Qui invece il tipo
 * pretende il campo: aggiungere una riga senza dire di chi è non compila.
 */

/**
 * Punti d'aggancio del pulsante, **dal più specifico al più generico**: va
 * SUBITO DOPO il blocco d'acquisto, dove l'acquirente sta già decidendo.
 *
 * ⚠️ 2026-07-29 — prima esisteva solo `[data-cabina-target]`, che **nessun tema
 * contiene**: in pratica si finiva sempre sul fallback `document.body`, cioè una
 * striscia in fondo alla pagina, sotto la piega, dove nessuno la cerca. Il
 * pulsante c'era e sembrava "sparito". Stessa classe di problema dei selettori
 * immagine prodotto (26/07): un fallback tecnicamente valido che nel mondo reale
 * è la strada presa sempre.
 */
export const BUTTON_ANCHOR_ROWS = [
  // Shopify — form del carrello e blocco pulsanti dei temi moderni
  { selector: '.product-form__buttons', platform: 'Shopify' },
  { selector: 'form[action*="/cart/add"] .product-form__submit', platform: 'Shopify' },
  { selector: 'form[action*="/cart/add"]', platform: 'Shopify' },
  { selector: 'form.cart', platform: 'WooCommerce' },
  { selector: '.single_add_to_cart_button', platform: 'WooCommerce' },
  { selector: '.product-add-to-cart', platform: 'PrestaShop' },
  { selector: '#add-to-cart-or-refresh', platform: 'PrestaShop' },
  // Wix Stores — la fila «Aggiungi al carrello / Compra ora» (19/11/2026). Serve quando il Site Plugin
  // `cabina-prova` non è nello slot (slot occupato da un'altra app di try-on): prima il pulsante finiva
  // sotto il footer. Visto uguale su tre negozi (pulsante `add-to-cart` o `buy-now-button` dentro).
  { selector: '[data-hook="buy-now-button-container-first-row"]', platform: 'Wix' },
  // Wix — la pagina prodotto nuova (Studio, 08/12/2026, helienaymoda.com): niente data-hook, niente
  // slot per il Site Plugin, id generati. Restano il contenitore `data-semantic-classname="button"` e
  // l'aria-label tradotto di «Aggiungi al carrello»: una parola per lingua del widget (+ pl, Mała Czarna).
  // Misurato: 1 sola corrispondenza sulla pagina prodotto, 0 in home; il pulsante cade tra «Adicionar»
  // e «Comprar» nella loro griglia, senza sovrapporsi. Il `:has()` non supportato si salta (trovaAncora).
  // Rilievi Kilo (#525): fuori da header/footer, perché l'icona carrello («Carrinho com 0 itens») può
  // avere lo stesso contenitore; `button` discendente, non figlio diretto, per un involucro in più.
  // ⚠️ Niente `#PAGES_CONTAINER`: sui siti Studio non esiste (misurato su helienaymoda.com).
  {
    selector:
      '[data-semantic-classname="button"]:not(header *, footer *):has(button:is([aria-label*="cart" i],[aria-label*="carrello" i],[aria-label*="carrinho" i],[aria-label*="carrito" i],[aria-label*="panier" i],[aria-label*="warenkorb" i],[aria-label*="keranjang" i],[aria-label*="koszyk" i]))',
    platform: 'Wix',
  },
] as const;

/** Solo i selettori, nell'ordine: e' cio' che serve a `injectButton`. */
export const BUTTON_ANCHORS: readonly string[] = BUTTON_ANCHOR_ROWS.map((r) => r.selector);

/**
 * Attributo con cui il merchant sceglie **lui** dove va il pulsante. Vince su
 * `BUTTON_ANCHORS`, e il pulsante finisce DENTRO l'elemento, non accanto.
 */
export const BUTTON_TARGET_ATTR = 'data-cabina-target';

/**
 * Parametro con cui una pagina *diversa* chiede di aprire la cabina appena si
 * arriva, senza far premere il pulsante una seconda volta.
 *
 * Nasce dal badge "Prova" sulle card di collezione (tema Cabina, 2026-08-20).
 * Il badge non può aprire la cabina dov'è: in una griglia non c'è un riquadro
 * `[data-cabina-stage]` in cui montarla, e il capo verrebbe preso dall'`og:image`
 * della collezione — cioè un capo qualsiasi. Porta quindi alla pagina prodotto,
 * dove entrambe le cose sono a posto, e questo parametro dice «l'acquirente ha
 * gia' chiesto la prova, non chiederglielo di nuovo».
 *
 * ⚠️ Va consumato all'arrivo (`history.replaceState`): l'apertura conta una
 * sessione e la prova spende crediti del merchant, quindi un URL che se lo
 * tiene riaprirebbe la cabina a ogni ricarica — e condiviso o messo nei
 * preferiti, la aprirebbe a chiunque.
 */
export const AUTO_OPEN_PARAM = 'cabina';
export const AUTO_OPEN_VALUE = 'prova';

/**
 * Fallback per l'immagine del capo, quando né `og:image` né `twitter:image`
 * sono presenti: il primo `<img>` dentro un contenitore prodotto noto.
 *
 * ⚠️ 2026-07-26 — fino ad allora questa lista conteneva **solo selettori
 * Shopify**, e su WooCommerce nessuno dei dieci matchava. Siccome WooCommerce
 * non emette `og:image` senza un plugin SEO, l'estrazione tornava `null` e il
 * pulsante "Prova in Cabina" non faceva nulla, **in silenzio**: il try-on era
 * irraggiungibile su qualsiasi negozio WooCommerce senza Yoast o simili.
 *
 * I selettori WooCommerce stanno PRIMA perché sono i più specifici. Nota:
 * `.woocommerce-product-gallery img` (generico) NON va usato — cattura l'icona
 * lente d'ingrandimento di WordPress (`s.w.org/.../1f50d.svg`).
 */
export const PRODUCT_IMAGE_ROWS = [
  // Wix Stores (06/09/2026): il data-hook della foto principale della PDP. Serve
  // anche allo stage automatico della prova (vedi tryon-overlay `creaStageSullaFoto`).
  { selector: '[data-hook="ProductImageDataHook.ProductImage"]', platform: 'Wix' },
  { selector: '.woocommerce-product-gallery__image img', platform: 'WooCommerce' },
  { selector: 'img.wp-post-image', platform: 'WooCommerce' },
  { selector: '.wp-block-woocommerce-product-image img', platform: 'WooCommerce' },
  { selector: '.product__image img', platform: 'Shopify' },
  { selector: '.product-image img', platform: 'Shopify' },
  { selector: '.product-photo img', platform: 'Shopify' },
  { selector: '.product-single__photo img', platform: 'Shopify' },
  { selector: '[data-product-image] img', platform: 'Shopify' },
  { selector: '.product-featured-image img', platform: 'Shopify' },
  { selector: '.product-gallery img', platform: 'Shopify' },
  { selector: '.product-img img', platform: 'Shopify' },
  { selector: '.product__media img', platform: 'Shopify' },
  { selector: '.main-product-image img', platform: 'Shopify' },
] as const;

/** Solo i selettori, nell'ordine: e' cio' che serve a `extractProductImageUrl`. */
export const PRODUCT_IMAGE_SELECTORS: readonly string[] = PRODUCT_IMAGE_ROWS.map((r) => r.selector);

/**
 * Il pulsante «aggiungi al carrello» **della pagina**, quello vero del tema.
 *
 * 🔑 **Perché cerchiamo il loro pulsante invece di chiamare l'API del
 * carrello.** Dopo la prova l'acquirente ha appena visto il capo addosso, ed è
 * il momento in cui compra: ma per metterlo nel carrello ci sono quattro API
 * diverse (`/cart/add.js`, `?add-to-cart=`, PrestaShop, Wix), ognuna con la sua
 * versione, i suoi token e i suoi cambiamenti. Azionare il pulsante che è già
 * nella pagina costa una riga e:
 *
 * - **rispetta la taglia e la variante** che l'acquirente ha già scelto, senza
 *   che noi si debba leggere lo stato del selettore del tema;
 * - fa scattare **quello che il tema fa di suo** — il drawer del carrello, le
 *   validazioni, gli upsell — invece di scavalcarlo;
 * - funziona anche sui temi su misura, che nessun elenco di API coprirebbe.
 *
 * ⚠️ **Se non lo troviamo, il nostro pulsante non compare.** Un «aggiungi al
 * carrello» che non aggiunge niente è peggio della sua assenza: l'acquirente
 * crede di aver comprato. Vale anche per un pulsante nativo `disabled`, che di
 * solito significa taglia non scelta o variante esaurita.
 *
 * 📌 Wix c'è dal 06/12/2026: `button[data-hook="add-to-cart"]` è il pulsante
 * della scheda di Wix Stores, visto sul sito di prova (un solo nodo nella
 * pagina; `.click()` da script aggiunge il capo e apre il carrello di Wix).
 * ⚠️ Senza colore o taglia scelti il pulsante di Wix NON è `disabled`: il clic
 * non aggiunge niente e Wix scrive «Select Size» accanto alle opzioni. La
 * regola `disabled` qui NON copre Wix, e si è scelto così (Arou, 06/12/2026):
 * il nostro pulsante compare sempre; al clic, se sulla pagina non è scelta
 * nessuna taglia, scegliamo noi quella consigliata (`primaDelClic` in
 * `add-to-cart.ts`), e ciò che ancora manca — il colore — lo scrive Wix
 * accanto alle opzioni, a cabina chiusa.
 *
 * ⚠️ **Sono selettori generici, e da soli non bastano.** Una scheda prodotto
 * ne contiene spesso più d'uno: i prodotti correlati con l'acquisto rapido
 * hanno anche loro un `form[action*="/cart/add"]`, e il primo nell'ordine del
 * DOM può essere quello di **un altro capo** — che finirebbe nel carrello al
 * posto di quello provato. Per questo `trovaPulsanteAcquisto` cerca prima
 * dentro il blocco d'acquisto a cui il widget è già agganciato, e solo in
 * mancanza di quello guarda l'intera pagina (rilievo Kilo del 04/09).
 *
 * 📌 `.add-to-cart` nudo è stato tolto per la stessa ragione: su PrestaShop
 * resta `[data-button-action="add-to-cart"]`, che è del pulsante vero e non di
 * una classe che chiunque può riusare in una card.
 */
export const ADD_TO_CART_ROWS = [
  { selector: 'form[action*="/cart/add"] [type="submit"]', platform: 'Shopify' },
  { selector: '.product-form__submit', platform: 'Shopify' },
  { selector: '.single_add_to_cart_button', platform: 'WooCommerce' },
  { selector: '[data-button-action="add-to-cart"]', platform: 'PrestaShop' },
  { selector: 'button[data-hook="add-to-cart"]', platform: 'Wix' },
] as const;

/** Solo i selettori, nell'ordine: è ciò che serve a `trovaPulsanteAcquisto`. */
export const ADD_TO_CART_SELECTORS: readonly string[] = ADD_TO_CART_ROWS.map((r) => r.selector);
