import { fetchWidgetConfig, notifySessionStart, notifySessionComplete, estimateMeasuresFromPhoto, analyzeGarmentFromUrl, fetchCatalog, aspettandoAlPiu, tryonGenerative, sendConsentEvent, convertHeicPhoto, type CatalogData, type TryonIdentity } from './api/widget-api';
import { creaSpecchio } from './features/tryon/specchio';
import type { SelectedGarment } from './state/types';
import type { FashnGarmentCategory } from '@cabina/shared';
import { resolveLanguage, loadLocale, getLocaleString, getLocaleStringOr, getLocaleStringDefault } from './i18n/i18n';
import { widgetReducer, createInitialContext, resetSessionContext } from './state/machine';
import { isBrowserSupported, getBrowserUpdateLink } from './utils/browser';
import { caricaImmaginiVarianti, extractProductImageUrl, resetFotoScartate, rifiutaFotoCapo, scartaFotoCapo } from './utils/product-image';
import { createPhotoCapture } from './features/photo/PhotoCapture';
import { downscalePhotoDataUrl, MEASURE_MAX_EDGE_PX } from './features/photo/photo-utils';
import { createMeasuresForm } from './features/avatar/measures-form';
import { clearMeasurements } from './features/avatar/measurements-storage';
import {
  loadPhotoConsent,
  savePhotoConsent,
  clearPhotoConsent,
  shouldAttemptGenerative,
  CURRENT_PHOTO_CONSENT_VERSION,
} from './features/photo-consent/photo-consent-storage';
import { createFotoScelta, dimenticaModellaScelta, segnaModellaScelta, createModelGallery, createMoreModelsScreen, createAudienceChoiceScreen, resolveModelThumbs, setModelError, fetchModelAsDataUrl } from './features/model-gallery/model-gallery';
import { KIDS_MODELS, KIDS_AGE_BANDS, KIDS_GENDER_LABEL_KEYS, type PresetModel } from './features/model-gallery/presets';
import { createGarmentSelect, resolvePageGarmentParams, type PageGarmentParams } from './features/garment-select/garment-select';
import { showTryOnOverlay, removeTryOnOverlay, updateSizeBadge, setShowSizeScore } from './features/tryon/tryon-overlay';
import { recommendFromTables, stimaPiedeDaAltezza, perChiIlCapo, perQuestoProdotto } from './features/size/size-recommendation';
import { fetchSizeTables, type SizeTableResult } from './api/widget-api';
import {
  segnaProvaNelForm,
  rimettiAttribuzione,
  attribuzioneDaRimettere,
  __resetAttribuzioneForTesting,
} from './features/reveal-result/attribuzione-ordine';
import { registraProvaWix } from './features/reveal-result/attribuzione-wix';
import type { WidgetPublicConfig, Measures, SizeRecommendation } from '@cabina/shared';
import { BUTTON_ANCHORS, BUTTON_TARGET_ATTR, AUTO_OPEN_PARAM, AUTO_OPEN_VALUE } from '@cabina/shared';
import type { GarmentAnalysis, GarmentCategory } from './state/types';

/** `getLocaleString` restituisce la chiave stessa quando manca (locale in
 *  cache più vecchio del bundle — lezione della 12.6): qui vale `undefined`. */
function senzaChiave(valore: string): string | undefined {
  return valore.startsWith('form.') ? undefined : valore;
}

// Misure europee medie usate come default quando le stime non sono disponibili (AC7).
const DEFAULT_MEASURES: Measures = {
  heightCm: 168,
  bustCm: 90,
  waistCm: 75,
  hipsCm: 96,
  weightKg: 65,
};
import type { WidgetContext } from './state/types';

let initStarted = false; // Guard: impedisce doppio snippet → doppio pulsante + doppia sessione

/**
 * Story 12.2 — feature-flag del percorso "modella predefinita".
 * Spento il 2026-07-13 perché i preset erano SVG placeholder e il motore
 * generativo FASHN pretende una fotografia vera; **riacceso il 2026-07-26**,
 * quando `src/models/` ha ricevuto le 4 foto raster delle corporature
 * (slim/regular/curvy/plus). Spegnerlo di nuovo (→ false) è il rimedio
 * immediato se il percorso modella desse problemi in produzione: il percorso
 * foto è indipendente e resta invariato.
 * Tipizzato `boolean` (non letterale) di proposito: evita che TS marchi il
 * blocco come dead-code e per non tree-shakare la galleria dal bundle. */
const MODEL_GALLERY_ENABLED: boolean = true;

/** Guard re-entrancy: impedisce che due selezioni modella concorrenti (doppio
 *  click sulla galleria, nessun feedback durante la fetch) lancino due volte il
 *  rendering generativo → doppia chiamata FASHN a pagamento. */
let modelSelectionInFlight = false;

/**
 * Categorie su cui il widget avvisa l'acquirente che il try-on potrebbe non
 * riuscire (sopra 0,7 di confidenza, durante il rendering).
 *
 * ⚠️ 2026-08-19 — si chiamava `NON_CLOTHING` e conteneva anche `footwear`, e il
 * nome era metà del difetto: «non è un capo» non vuol dire «non funziona». La
 * frase descriveva un limite di **FASHN**, sostituito il 16/08. Le otto prove del
 * 17/08 (tabella in `docs/wiki/qualita-generativa.md`) dicono l'opposto: un
 * décolleté sostituisce le sneaker della modella lasciando i vestiti intatti, in
 * 3,8s. Novita classifica le scarpe a 0,99, quindi l'avviso compariva su
 * praticamente ogni scarpa e scoraggiava un percorso che funziona.
 *
 * `accessory` resta perché **nessuna prova l'ha mai toccato**, non perché sappiamo
 * che vada male. Il giorno in cui qualcuno prova una borsa, questa lista si
 * rivaluta — e il test che la copre dice solo cosa contiene, mai se sia vero.
 *
 * 📌 `readonly GarmentCategory[]`, non `string[]` (rilievo Kilo del 19/08): con
 * `string[]` un refuso — `'accesory'` — compilava e faceva sparire l'avviso in
 * silenzio, che è il modo in cui questo prodotto si rompe più spesso. E siccome
 * la lista è esportata per il test, senza `readonly` chiunque potrebbe farci un
 * `push('footwear')` e rimettere il difetto da un altro file.
 */
export const CATEGORIE_CON_AVVISO: readonly GarmentCategory[] = ['accessory'];

/** Imposta il logo del merchant — solo per Vitest. Non chiamare in produzione. */
export function __setLogoUrlForTesting(url: string | null): void {
  currentLogoUrl = url;
}

/** Reset stato inizializzazione — solo per Vitest. Non chiamare in produzione. */
export function __resetWidgetForTesting(): void {
  initStarted = false;
  currentLogoUrl = null;
  currentSessionId = null;
  sessionCompleteSent = false;
  sessionStarted = false;
  dimenticaModellaScelta();
  widgetContext = createInitialContext(); // lo stato del reducer non deve trapelare tra i test
  osservatoreBottone?.disconnect();
  osservatoreBottone = null;
  bottoneIniettato = null;
  pressione = null;
  if (timerReinserimento) clearTimeout(timerReinserimento);
  timerReinserimento = null;
  garmentAnalysis = null;
  garmentAnalysisDone = Promise.resolve();
  garmentAnalysisPending = false;
  analisiCapoDaAvviare = null;
  chiaviAnalisi = null;
  widgetModal = null; // una modale di un test precedente terrebbe il suo onClose
  modalEscHandler = null;
  paginaAnalizzata = null;
  fotoAnalizzata = null;
  sizeTables = undefined;
  sizeTablesDone = Promise.resolve();
  rispostaPerChi = undefined;
  __resetAttribuzioneForTesting();
}
let currentApiKey: string | null = null;
// Story 7.4 (ri-cablata 2026-07-15): id della widget_session creata da
// notifySessionStart. Serve al completamento fire-and-forget quando
// l'acquirente raggiunge il risultato.
let currentSessionId: string | null = null;
// Guard once-per-sessione: 'tryon' può essere ri-entrato (BACK → nuovo render);
// la conversione conta una volta sola (il server è comunque idempotente).
let sessionCompleteSent = false;
// Story 5.2 (rivisto 2026-07-15): la sessione si conta al PRIMO OPEN del widget,
// non al load della pagina — una visita senza aprire la cabina non consuma il
// piano; chiudere e riaprire nella stessa visita resta UNA sessione.
let sessionStarted = false;
let widgetContext: WidgetContext = createInitialContext();

/**
 * 2026-08-22 — chi c'è nella foto e quale consenso ha dato, per `tryonGenerative`.
 * La route ne fa dipendere il giudice vision sul risultato (vedi `TryonIdentity`).
 * Si legge dallo stato e dal dispositivo nel momento della chiamata, non da una
 * costante: è ciò che l'acquirente ha davvero autorizzato, non ciò che il bundle
 * sa essere corrente.
 */
function identitaTryon(apiKey: string): TryonIdentity {
  return {
    photoSource: widgetContext.identityMode === 'preset_model' ? 'preset' : 'upload',
    consentVersion: loadPhotoConsent(apiKey)?.version,
  };
}
let widgetModal: HTMLElement | null = null;
/** Listener Escape della modale: vive su document, va staccato con la modale. */
let modalEscHandler: ((e: KeyboardEvent) => void) | null = null;
let garmentAnalysis: GarmentAnalysis | null = null; // Analisi capo in background (AC8)
// Si risolve quando l'analisi di cui sopra è finita, comunque sia andata: serve
// al bottone "Prova in Cabina", che deve attenderla invece di ripiegare su
// `'auto'` quando il click arriva prima della risposta. Già risolta = nessuna
// analisi in corso (widget non inizializzato, o pagina senza immagine prodotto).
let garmentAnalysisDone: Promise<void> = Promise.resolve();
let garmentAnalysisPending = false;
// 2026-10-24 — l'analisi parte al primo click sul pulsante, non al caricamento:
// è una chiamata a pagamento al modello di visione, e partiva a ogni visita della
// pagina prodotto (valetta.fr: decine al giorno, sei aperture). Qui chiave e URL
// dell'API fino a quel click; `null` = già partita o niente da analizzare.
let analisiCapoDaAvviare: { apiKey: string; baseUrl: string } | null = null;
// 20/11/2026 — Wix cambia prodotto senza ricaricare la pagina: l'analisi vale per
// il percorso in cui è partita. Al click su un percorso diverso si rifà, e un
// risultato in ritardo della pagina vecchia non sovrascrive quello nuovo.
let chiaviAnalisi: { apiKey: string; baseUrl: string } | null = null;
let paginaAnalizzata: string | null = null;
// La foto su cui si è chiusa l'ultima analisi: se quella della pagina cambia (altro colore), si rifà.
let fotoAnalizzata: string | null = null;
let giroAnalisi = 0;
// Le tabelle taglie del merchant, chieste all'avvio come l'analisi del capo
// (12/10/2026): lo step `photo` deve sapere PRIMA di disegnarsi se il capo è da
// bambino, perché in quel caso non mostra il caricamento foto. `undefined` =
// non ancora arrivate; `null` = la chiamata è fallita (il capo passa per adulto).
let sizeTables: SizeTableResult[] | null | undefined;
let sizeTablesDone: Promise<void> = Promise.resolve();
// La risposta a «chi lo indosserà?» sul capo ambiguo (vedi `perChiIlCapo`).
// Vale finché la cabina resta aperta: a ogni apertura si richiede, perché lo
// stesso telefono può passare da un genitore a un figlio.
let rispostaPerChi: 'adult' | 'kids' | undefined;
/** Ingresso corrente nello step "Cosa provi" (vedi il case 'garment_select'). */
let garmentSelectEntryId = 0;
// Story 12.4 (Task 5.3): resultId dell'ultima generazione try-on, tracciato
// come variabile modulo (NON nel reducer, stesso trattamento di garmentAnalysis).
// Usato per collegare la segnalazione qualità (AC3) alla generazione giusta.
let lastTryonResultId: string | null = null;
// Story 12.4 (Task 5.3): catalogo merchant per select-style (AC2). Fetchato
// una volta all'arrivo in 'tryon' (non ad ogni render) e passato all'overlay.
let lastCatalog: CatalogData | null = null;
let currentLogoUrl: string | null = null; // Logo del merchant (branding), mostrato nel modal
// Story 12.5 (Task 2.5): colore brand del merchant, filato nei moduli step UI
// sulle sole azioni primarie (AC3). Default = fallback di sanitizeColor.
let currentPrimaryColor = '#1a1a1a';
/** «Completa il look» acceso dal merchant (config pubblica, 18/09/2026). */
let outfitAttivo = false;

function sanitizeColor(value: string, fallback = '#1a1a1a'): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/** Accetta solo URL https valide (il logo è iniettato come <img src>). */
function sanitizeLogoUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

// ── Tooltip per browser non supportato ────────────────────────────────────

function showUnsupportedTooltip(button: HTMLElement): void {
  // Già in vista: un clic passa di qui due volte (`alClick` e il pulsante).
  if (document.querySelector('[data-cabina-tooltip]')) return;

  const tooltip = document.createElement('div');
  tooltip.setAttribute('data-cabina-tooltip', '');
  tooltip.style.cssText = [
    'position:absolute',
    'bottom:calc(100% + 8px)',
    'left:50%',
    'transform:translateX(-50%)',
    'background:#1a1a1a',
    'color:#fff',
    'padding:10px 14px',
    'border-radius:6px',
    'font-size:13px',
    'max-width:280px',
    'text-align:center',
    'z-index:2147483647',
    'box-shadow:0 2px 12px rgba(0,0,0,0.2)',
    'white-space:normal',
    'pointer-events:auto',
  ].join(';');

  // Messaggio
  const message = document.createElement('p');
  message.textContent = getLocaleString('browser.unsupported_message');
  message.style.cssText = 'margin:0 0 8px;line-height:1.4;';

  // Link aggiornamento
  const link = document.createElement('a');
  link.textContent = getLocaleString('browser.update_link_text');
  link.href = getBrowserUpdateLink();
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.cssText = [
    'color:#6eb5ff',
    'text-decoration:underline',
    'cursor:pointer',
    'font-size:12px',
  ].join(';');

  tooltip.appendChild(message);
  tooltip.appendChild(link);

  // Posizionamento relativo al pulsante
  const parent = button.parentElement;
  if (parent) {
    // Contenitore per posizionamento relativo
    const wrapper = document.createElement('span');
    wrapper.style.cssText = 'position:relative;display:inline-block;';
    button.parentNode?.insertBefore(wrapper, button);
    wrapper.appendChild(button);
    wrapper.appendChild(tooltip);
  }

  // Auto-rimozione dopo 8 secondi
  setTimeout(() => {
    const el = document.querySelector('[data-cabina-tooltip]');
    if (el) el.remove();
  }, 8000);
}

// ── Widget Modal ──────────────────────────────────────────────────────────

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 640;
}

function ensureWidgetModal(onClose?: () => void): HTMLElement {
  if (widgetModal) return widgetModal;

  const mobile = isMobileViewport();

  const overlay = document.createElement('div');
  overlay.setAttribute('data-cabina-modal', '');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    // Se la pagina sborda a destra, Chrome Android allarga lo spazio dei fixed
    // oltre lo schermo e il pannello esce tagliato (OPPO, 28/11/2026):
    // max-width:100vw lo tiene largo quanto lo schermo.
    'max-width:100vw',
    // 2026-08-07 (Arou): alleggerito anche il fondale della cabina, non solo
    // quello del risultato — la pagina del negozio deve restare riconoscibile
    // sotto. Qui si può scendere più dell'overlay risultato perché il contenuto
    // è una scheda opaca, che si stacca da sé.
    mobile ? 'background:rgba(0,0,0,0.3)' : 'background:rgba(0,0,0,0.4)',
    'display:flex',
    mobile ? 'align-items:flex-end' : 'align-items:center',
    'justify-content:center',
    'z-index:2147483646',
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
  ].join(';');

  // Chiusura da tastiera e click sullo sfondo. Prima esistevano SOLO nell'overlay
  // del risultato (tryon-overlay.ts): su desktop la modale principale non aveva
  // alcun modo di essere chiusa — l'acquirente restava intrappolato e doveva
  // ricaricare la pagina del negozio (keyboard trap, WCAG 2.1.2).
  // Il listener sta su document perché la modale non ha il focus all'apertura;
  // removeWidgetModal() lo stacca, altrimenti sopravvive alla modale e un Esc
  // successivo invocherebbe un onClose ormai scaduto.
  modalEscHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose?.();
  };
  document.addEventListener('keydown', modalEscHandler);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) onClose?.(); // solo lo sfondo, non il contenuto
  });

  const container = document.createElement('div');
  container.setAttribute('data-cabina-modal-content', '');

  if (mobile) {
    container.style.cssText = [
      'background:#fff',
      'border-radius:16px 16px 0 0',
      'padding:0 24px 32px',
      'width:100%',
      'max-height:90vh',
      'overflow-y:auto',
      '-webkit-overflow-scrolling:touch',
      'position:relative',
      'animation:cabina-slide-up 0.25s ease-out',
    ].join(';');

    // Drag handle decorativo (AC1)
    const handle = document.createElement('div');
    handle.setAttribute('data-cabina-sheet-handle', '');
    handle.style.cssText = [
      'width:40px',
      'height:4px',
      'background:#e0e0e0',
      'border-radius:2px',
      'margin:12px auto 16px',
    ].join(';');
    container.appendChild(handle);

    // Swipe-down per chiudere (AC2)
    let touchStartY = 0;
    container.addEventListener('touchstart', (e: TouchEvent) => {
      touchStartY = e.touches[0]!.clientY;
    }, { passive: true });
    container.addEventListener('touchend', (e: TouchEvent) => {
      const deltaY = e.changedTouches[0]!.clientY - touchStartY;
      if (deltaY > 80 && container.scrollTop === 0) {
        onClose?.();
      }
    }, { passive: true });

    // Inietta animazione slide-up
    if (!document.getElementById('cabina-sheet-styles')) {
      const style = document.createElement('style');
      style.id = 'cabina-sheet-styles';
      style.textContent = `
        @keyframes cabina-slide-up {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `;
      document.head.appendChild(style);
    }
  } else {
    container.style.cssText = [
      'background:#fff',
      'border-radius:8px',
      'padding:24px',
      'max-width:400px',
      'width:90%',
      // Senza tetto, su finestre basse (~890 px) il primo passaggio supera
      // l'altezza: centrato, sborda sopra e sotto, e la parte alta resta
      // irraggiungibile perché l'overlay fixed non scorre. Come su mobile.
      'max-height:90vh',
      'overflow-y:auto',
      'box-shadow:0 4px 24px rgba(0,0,0,0.15)',
      'position:relative',
    ].join(';');
  }

  // Il logo del merchant NON si mette qui: ogni schermata fa
  // `content.innerHTML = ''` subito dopo e lo cancellerebbe (fino al
  // 07/11/2026 è andata così: nessun cliente l'ha mai visto). Lo rimette
  // `restoreDragHandle`, insieme alla maniglia, ad ogni svuotamento.

  overlay.appendChild(container);
  document.body.appendChild(overlay);
  widgetModal = overlay;
  return overlay;
}

function removeWidgetModal(): void {
  if (modalEscHandler) {
    document.removeEventListener('keydown', modalEscHandler);
    modalEscHandler = null;
  }
  if (widgetModal) {
    widgetModal.remove();
    widgetModal = null;
  }
}

/**
 * Rimette in cima al contenuto appena svuotato ciò che ogni schermata deve
 * avere: la maniglia del pannello (solo telefono) e il logo del merchant
 * (se configurato). Va chiamata subito dopo ogni `content.innerHTML = ''`.
 */
export function restoreDragHandle(content: Element): void {
  const mobile = isMobileViewport();
  const logo = sanitizeLogoUrl(currentLogoUrl);
  if (logo) {
    const logoImg = document.createElement('img');
    logoImg.setAttribute('data-cabina-logo', '');
    logoImg.src = logo;
    logoImg.alt = '';
    logoImg.style.cssText = [
      'display:block',
      'max-height:36px',
      'max-width:160px',
      'width:auto',
      'object-fit:contain',
      mobile ? 'margin:0 auto 16px' : 'margin:0 0 16px',
    ].join(';');
    content.insertBefore(logoImg, content.firstChild);
  }
  if (!mobile) return;
  const handle = document.createElement('div');
  handle.setAttribute('data-cabina-sheet-handle', '');
  handle.style.cssText = 'width:40px;height:4px;background:#e0e0e0;border-radius:2px;margin:12px auto 16px';
  content.insertBefore(handle, content.firstChild);
}

/**
 * Banner d'errore di rendering, mostrato dallo step raggiunto da un
 * `RENDER_ERROR` — dal 2026-07-31 (Proposta a) è sempre il `form`, per entrambi
 * i percorsi (foto e modella preset).
 *
 * ⚠️ 2026-07-30 — esisteva solo nel `case 'form'`: chi arrivava dalla galleria
 * modelle veniva riportato allo step "Chi sei" SENZA una parola, e il try-on
 * sembrava semplicemente "non funzionare più". È così che si presenta all'utente
 * una quota generativa esaurita. Nessun ramo che riporta indietro l'acquirente
 * deve essere muto.
 */
export function renderRenderErrorBanner(content: Element, error: string | null): void {
  if (!error) return;
  const banner = document.createElement('p');
  banner.setAttribute('data-cabina-error', '');
  // ⚠️ 2026-08-02 — finché c'era l'overlay 2D a coprire ogni fallimento, un
  // messaggio unico bastava: l'acquirente vedeva comunque un'immagine. Ora il
  // fallimento è l'unica cosa che vede, e i tre casi non si equivalgono —
  // la quota è finita (riprovare è inutile), il consenso è negato (c'è una via
  // d'uscita), il servizio non risponde (riprovare ha senso).
  const chiavi: Record<string, string> = {
    quota: 'rendering.quota_exceeded',
    content: 'rendering.content_not_allowed',
    person: 'rendering.no_person',
    consent: 'rendering.consent_required',
    technical: 'rendering.unavailable',
  };
  const chiave = chiavi[error] ?? 'rendering.unavailable';
  const isQuota = error === 'quota';
  banner.style.cssText = isQuota
    // La quota esaurita non è un errore dell'acquirente: tono neutro, non rosso.
    ? 'color:#92400e;font-size:13px;margin:0 0 12px;padding:8px 12px;background:#fffbeb;border-radius:4px;'
    : 'color:#dc2626;font-size:13px;margin:0 0 12px;padding:8px 12px;background:#fef2f2;border-radius:4px;';
  banner.setAttribute('role', 'alert');
  banner.textContent = getLocaleString(chiave);
  content.appendChild(banner);
}

/**
 * Story 12.5 (Task 2.1): bottone "← Indietro" condiviso da `form` e
 * `garment_select` (pattern `restoreDragHandle` — helper di rendering
 * riusato, non un componente separato). Inserito subito dopo il logo del
 * merchant o il drag handle mobile (se presenti), altrimenti come primo
 * figlio del contenuto.
 * Il click ferma la propagazione: un tap sul bottone non deve attivare
 * lo swipe-down-to-close del modal mobile (Task 3.2).
 */
export function renderBackButton(content: Element, onBack: () => void): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-cabina-back-button', '');
  button.textContent = `← ${getLocaleString('common.back')}`;
  button.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'background:none',
    'border:none',
    'color:#6b7280',
    'font-size:13px',
    'cursor:pointer',
    'padding:4px 0',
    'margin:0 0 12px',
    'font-family:inherit',
  ].join(';');
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    onBack();
  });
  // Story 12.5 (fix code review): lo swipe-down-to-close mobile ascolta
  // touchstart/touchend sul container — un click stopPropagation NON lo ferma.
  // Fermiamo la propagazione dei touch originati sul bottone così un drag verso
  // il basso partito dal "←" non bolla al container e non chiude il modal.
  button.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  button.addEventListener('touchend', (e) => e.stopPropagation(), { passive: true });

  const sopra = content.querySelector('[data-cabina-logo]') ?? content.querySelector('[data-cabina-sheet-handle]');
  if (sopra) {
    sopra.insertAdjacentElement('afterend', button);
  } else {
    content.insertBefore(button, content.firstChild);
  }
}

// ── State-Driven Rendering ────────────────────────────────────────────────

/**
 * La taglia consigliata dalle misure date, per l'attesa (effetto specchio) e per il risultato.
 * `null` = nessuna misura data o nessuna taglia; `undefined` = tabelle non arrivate, non si tocca niente.
 */
function calcolaTaglia(apiKey: string, baseUrl: string): Promise<SizeRecommendation | null | undefined> {
  // D2-fix: non calcolare la raccomandazione se l'utente non ha fornito alcuna misura.
  // DEFAULT_MEASURES sono placeholder per il rendering, non misure reali dell'utente.
  const m = widgetContext.measures;
  const hasMeasures = m != null && (m.heightCm != null || m.bustCm != null || m.waistCm != null || m.hipsCm != null);
  if (!hasMeasures) return Promise.resolve(null);
  // ⚠️ 16/10/2026 — SOLO le misure date (a mano, dalla foto, da altezza e
  // peso): prima le mancanti si completavano con DEFAULT_MEASURES, e chi
  // scriveva solo l'altezza riceveva la taglia di un corpo inventato. Le
  // misure chiave del capo le pretende `recommendFromTables`.
  const measuresForCalc: Partial<Measures> = { ...m };
  // Il piede (scarpe, 05/09/2026): se l'acquirente non l'ha scritto, si
  // stima dall'altezza — solo da un'altezza data — e il consiglio lo sa,
  // così pesa come una stima.
  const footEstimated = measuresForCalc.footCm == null && measuresForCalc.heightCm != null;
  if (footEstimated) measuresForCalc.footCm = stimaPiedeDaAltezza(measuresForCalc.heightCm!);
  // Le tabelle sono già arrivate all'avvio (12/10/2026): si richiedono
  // solo se quella chiamata era fallita (rilievo di Kilo sulla #317).
  return (sizeTables
    ? Promise.resolve(sizeTables)
    : fetchSizeTables(apiKey, baseUrl).then((t) => {
        const r = t && perQuestoProdotto(t, window.location.href);
        // Si tengono: l'attesa e il risultato chiamano entrambi, una richiesta basta (Kilo #539).
        if (r) sizeTables = r;
        return r;
      })
  ).then((tables) => {
    if (!tables || tables.length === 0) return undefined;
    // La tabella del capo, non la prima: su un pantalone «40», non «M».
    const scelta = recommendFromTables(measuresForCalc, tables, {
      measureSource: widgetContext.measureSource ?? undefined,
      garment: garmentAnalysis,
      footEstimated,
      fit: widgetContext.fit ?? undefined,
      perChi: rispostaPerChi,
    });
    console.log(
      `[widget] size-table=${scelta?.table.name ?? '-'} category=${garmentAnalysis?.category ?? 'unknown'} candidate=${scelta?.candidates ?? 0}`,
    );
    return scelta?.recommendation ?? null;
  });
}

function renderState(button: HTMLElement): void {
  switch (widgetContext.state) {
    case 'idle':
      // Nessuna UI attiva
      removeWidgetModal();
      break;

    case 'photo': {
      // Serve qui dal 2026-08-17: il consenso si dà e si registra su QUESTA
      // schermata, e la chiave è ciò che lo lega al negozio.
      const apiKey = currentApiKey;
      if (!apiKey) return;

      const overlay = ensureWidgetModal(() => {
        widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
        renderState(button);
      });
      const content = overlay.querySelector('[data-cabina-modal-content]');
      if (!content) return;

      content.innerHTML = '';
      restoreDragHandle(content);

      // Capo da bambino? (12/10/2026) Si decide dalle tabelle taglie, e se il
      // merchant ne ha di adulti e di bambini anche dalla categoria del capo.
      // Un click più veloce delle due risposte non deve mostrare il caricamento
      // foto a un minore: si aspetta, e si ridisegna lo step quando arrivano.
      const mista = sizeTables !== undefined
        && sizeTables !== null
        && sizeTables.some((t) => t.audience === 'kids')
        && sizeTables.some((t) => t.audience !== 'kids');
      if (sizeTables === undefined || (mista && garmentAnalysisPending)) {
        const attesa = document.createElement('p');
        attesa.textContent = getLocaleString('garment_select.loading');
        attesa.style.cssText = 'text-align:center;color:#6b7280;font-size:14px;padding:24px 0;';
        content.appendChild(attesa);
        void Promise.all([sizeTablesDone, garmentAnalysisDone]).then(() => {
          if (widgetContext.state === 'photo') renderState(button);
        });
        break;
      }
      const perChi = perChiIlCapo(sizeTables ?? [], garmentAnalysis?.category);
      if (perChi === 'ask' && rispostaPerChi === undefined) {
        // Testi nuovi: l'inglese di ripiego copre la finestra in cui il bundle
        // è già quello nuovo e il locale in cache no.
        content.appendChild(createAudienceChoiceScreen(
          {
            title: getLocaleStringDefault('audience.title', 'Who will wear this?'),
            note: getLocaleStringDefault('audience.note', 'Under 16, the try-on uses a model: no photo is asked for.'),
            adult: getLocaleStringDefault('audience.adult', 'An adult (16 or over)'),
            kids: getLocaleStringDefault('audience.kids', 'A child or teen (under 16)'),
          },
          (scelta) => {
            rispostaPerChi = scelta;
            if (widgetContext.state === 'photo') renderState(button);
          },
        ));
        break;
      }
      if (perChi === 'kids' || (perChi === 'ask' && rispostaPerChi === 'kids')) {
        content.appendChild(createMoreModelsScreen(
          {
            title: getLocaleString('model_gallery.more_title'),
            subtitle: getLocaleString('model_gallery.more_subtitle'),
          },
          (model) => void selezionaModella(model, overlay, button),
          { models: KIDS_MODELS, bands: KIDS_AGE_BANDS, genderKeys: KIDS_GENDER_LABEL_KEYS },
        ));
        resolveModelThumbs(content, widgetContext.baseUrl ?? '');
        break;
      }

      const photoUI = createPhotoCapture(
        {
          title: getLocaleString('photo.title'),
          postureHint: getLocaleString('photo.posture_hint'),
          uploadButton: getLocaleString('photo.upload_button'),
          timerButton: getLocaleStringDefault('photo.timer_button', 'Take a photo with the self-timer'),
          timerHint: getLocaleStringDefault('photo.timer_hint', 'Prop your phone upright and step back until you see your whole body: the photo is taken automatically.'),
          webcamButton: getLocaleStringDefault('photo.webcam_button', 'Take a photo with your webcam'),
          webcamHint: getLocaleStringDefault('photo.webcam_hint', 'Step back until you see your whole body: the photo is taken automatically.'),
          webcamError: getLocaleStringDefault('photo.webcam_error', 'Camera unavailable: allow access in your browser or upload a photo.'),
          fileTooLarge: getLocaleString('photo.file_too_large'),
          unsupportedFormat: getLocaleString('photo.unsupported_format'),
          heicNotSupported: getLocaleStringOr('photo.heic_not_supported', 'photo.unsupported_format'),
          qualityOptimal: getLocaleString('photo.quality_optimal'),
          qualitySufficient: getLocaleString('photo.quality_sufficient'),
          qualityLow: getLocaleString('photo.quality_low'),
          consentText: getLocaleString('photo.consent_text'),
          consentPrivacyLabel: getLocaleString('photo.consent_privacy_label'),
          consentTermsLabel: getLocaleString('photo.consent_terms_label'),
          consentRequired: getLocaleString('photo.consent_required'),
          loading: getLocaleStringDefault('photo.loading', 'Loading your photo…'),
        },
        {
          // HEIC di Samsung/iPhone che il browser non apre: lo converte il server (24/11/2026).
          convertHeic: (dataUrl: string) => convertHeicPhoto(apiKey, dataUrl, widgetContext.baseUrl ?? ''),
          onPhotoReady: (dataUrl: string) => {
            segnaModellaScelta(content, null);
            widgetContext = widgetReducer(widgetContext, { type: 'PHOTO_UPLOADED', dataUrl });
            renderState(button);
          },
          // La spunta È il consenso: si registra come lo registrava il gate che
          // questa sostituisce — `localStorage` per leggerlo dentro la stessa visita
          // (`identitaTryon`, `shouldAttemptGenerative`), `consent_events` per averne
          // traccia lato nostro. ⚠️ 22/08: NON serve più a ripresentare la casella
          // già spuntata — nasce vuota ogni volta, la spunta la dà l'acquirente.
          // ⚠️ `sendConsentEvent` resta fire-and-forget (AD-4): non deve
          // congelare l'interfaccia. Quindi il consenso è dato anche se la sua
          // PROVA non arriva — è scritto nel piano, non è una svista.
          onConsentChange: (given: boolean) => {
            if (given) {
              savePhotoConsent(apiKey, true);
              sendConsentEvent(apiKey, widgetContext.baseUrl ?? '', {
                consentVersion: CURRENT_PHOTO_CONSENT_VERSION,
                eventType: 'given',
              });
            } else {
              // Togliere la spunta È la revoca (Art. 7(3): ritirare dev'essere
              // facile quanto dare). Prima stava dietro «Dimentica il consenso»
              // in un banner che non esiste più.
              clearPhotoConsent(apiKey);
              sendConsentEvent(apiKey, widgetContext.baseUrl ?? '', {
                consentVersion: CURRENT_PHOTO_CONSENT_VERSION,
                eventType: 'revoked',
              });
            }
          },
          onClose: () => {
            widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
            renderState(button);
          },
        },
      );

      content.appendChild(photoUI);

      // ── Story 12.2: secondo percorso "oppure scegli una modella" (AC1/AC2/AC3).
      // Il PhotoCapture sopra resta il percorso PRIMARIO e INVARIATO (foto
      // personale → form → rendering con gate GDPR). Sotto appare la galleria
      // di modelle predefinite hostate da Cabina: nessuna foto personale,
      // nessun gate foto. Dal 2026-07-31 (Proposta a) anche questo percorso
      // passa dal `form` misure (auto-stima dalla foto modella) prima del
      // rendering — così il consiglio taglia è disponibile anche "senza foto".
      // MODEL_GALLERY_ENABLED resta come kill switch (dal 2026-07-26 ON, con
      // asset raster reali — prima OFF per i placeholder SVG, code review 12.2).
      if (MODEL_GALLERY_ENABLED) {
        const orLabel = document.createElement('p');
        orLabel.textContent = getLocaleString('model_gallery.or_label');
        orLabel.style.cssText = 'text-align:center;color:#000;font-size:12px;font-weight:700;margin:16px 0 8px;text-transform:uppercase;letter-spacing:0.05em;';
        content.appendChild(orLabel);

        // Una sola funzione per le tre schermate della galleria (vedi `selezionaModella`).
        const onModelSelected = (model: PresetModel): void => void selezionaModella(model, overlay, button);

        const gallery = createModelGallery(
          {
            title: getLocaleString('model_gallery.title'),
            subtitle: getLocaleString('model_gallery.subtitle'),
          },
          {
            onModelSelected,
            // Seconda schermata DENTRO la cabina (2026-09-18): lo stato resta
            // `photo`, cambia solo il contenuto del modale. «← Indietro» ridisegna
            // lo step `photo` com'era — nessun evento nuovo nel reducer.
            onShowMore: () => {
              content.innerHTML = '';
              restoreDragHandle(content);
              renderBackButton(content, () => renderState(button));
              content.appendChild(createMoreModelsScreen(
                {
                  title: getLocaleString('model_gallery.more_title'),
                  subtitle: getLocaleString('model_gallery.more_subtitle'),
                },
                onModelSelected,
              ));
              resolveModelThumbs(content, widgetContext.baseUrl ?? '');
              content.scrollTop = 0;
            },
          },
        );
        content.appendChild(gallery);

        // Risolve i src delle miniature rispetto al baseUrl del widget (CDN Cabina).
        // Le anteprime caricano l'asset statico direttamente (nessuna conversione).
        resolveModelThumbs(content, widgetContext.baseUrl ?? '');
      }

      break;
    }

    case 'form': {
      const apiKey = currentApiKey;
      if (!apiKey) return;

      const overlay = ensureWidgetModal(() => {
        widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
        renderState(button);
      });
      const content = overlay.querySelector('[data-cabina-modal-content]');
      if (!content) return;

      content.innerHTML = '';
      restoreDragHandle(content);
      renderBackButton(content, () => {
        widgetContext = widgetReducer(widgetContext, { type: 'BACK' });
        renderState(button);
      });

      // Mostra errore di rendering localizzato (AC6: testo nella lingua rilevata)
      renderRenderErrorBanner(content, widgetContext.error);

      // ⚠️ 2026-08-17 — le misure non si salvano più sul dispositivo: la casella
      // «Ricorda le mie misure» è stata tolta (meno passaggi, e una cosa in meno
      // che resta addosso a chi passa di qui). Le stima l'AI dalla foto a ogni
      // prova, quindi non c'era granché da ricordare.
      const prefillMeasures = widgetContext.measures;

      if (widgetContext.photoData) content.appendChild(createFotoScelta(widgetContext.photoData));

      const form = createMeasuresForm(
        {
          title: getLocaleString('form.title'),
          height: getLocaleString('form.height'),
          weight: getLocaleString('form.weight'),
          bust: getLocaleString('form.bust'),
          waist: getLocaleString('form.waist'),
          hips: getLocaleString('form.hips'),
          // Quel click ora avvia la prova (30 crediti), non solo un cambio
          // schermata: l'etichetta lo dice. Fallback sulla chiave vecchia
          // finché il locale nuovo non è propagato (bundle e JSON hanno cache
          // indipendenti — lezione della 12.6).
          confirm: getLocaleStringOr('form.confirm_and_try', 'form.confirm'),
          cancel: getLocaleString('form.cancel'),
          autoDetected: getLocaleString('form.auto_detected'),
          detectionFailed: getLocaleString('form.detection_failed'),
          // Fallback sulla chiave vecchia finché il locale nuovo non è propagato
          // (bundle e JSON hanno cache indipendenti — lezione della 12.6).
          detectionUnavailable: getLocaleStringOr('form.detection_unavailable', 'form.detection_failed'),
          detecting: getLocaleString('form.detecting'),
          detectingAI: getLocaleString('form.detecting_ai'),
          aiDetected: getLocaleString('form.ai_detected'),
          invalidHeight: getLocaleString('form.invalid_height'),
          invalidWeight: getLocaleString('form.invalid_weight'),
          invalidBust: getLocaleString('form.invalid_bust'),
          invalidWaist: getLocaleString('form.invalid_waist'),
          invalidHips: getLocaleString('form.invalid_hips'),
          heightCalibrationHint: getLocaleString('form.height_calibration_hint'),
          // Il piede (scarpe, 05/09/2026). Senza fallback su un'altra chiave:
          // «Altezza» al posto di «Piede» sarebbe peggio del testo inglese
          // che il form usa quando il locale non ha ancora la chiave.
          foot: senzaChiave(getLocaleString('form.foot')),
          invalidFoot: senzaChiave(getLocaleString('form.invalid_foot')),
          // Vestibilità (18/09/2026): stessi fallback del piede.
          fit: senzaChiave(getLocaleString('form.fit')),
          fitFitted: senzaChiave(getLocaleString('form.fit_fitted')),
          fitRegular: senzaChiave(getLocaleString('form.fit_regular')),
          fitRelaxed: senzaChiave(getLocaleString('form.fit_relaxed')),
          fitHint: senzaChiave(getLocaleString('form.fit_hint')),
          fitRequired: senzaChiave(getLocaleString('form.fit_required')),
          // Riga sotto il peso (15/11/2026): stessi fallback del piede.
          weightUnused: senzaChiave(getLocaleString('form.weight_unused')),
          weightCheckUnit: senzaChiave(getLocaleString('form.weight_check_unit')),
        },
        {
          onConfirm: async (measures, measureSource, fit) => {
            // 2026-08-03: da qui si va dritti in cabina, saltando "Cosa provi" —
            // il capo è quello della pagina su cui l'acquirente si trova già.
            // Senza immagine estraibile (tema che non espone og:image) i capi
            // restano indefiniti e il reducer riporta allo step, che lì è
            // l'unica strada.
            const url = extractProductImageUrl();
            let garments: SelectedGarment[] | undefined;
            if (url) {
              // ⚠️ Si ATTENDE la categoria, come fa il bottone di "Cosa provi":
              // partire con 'auto' fa scegliere a FASHN, e su un corsetto+gonna
              // restituiva un'immagine quasi identica alla foto di partenza
              // (accertato il 02/08). Il bottone resta spento nel frattempo.
              // 2026-08-09 — anche senza categoria certa la rimozione dei
              // vestiti la si chiede comunque (default nel resolver).
              let params: PageGarmentParams = { category: 'auto', removeExisting: true };
              // Il colore può essere cambiato a cabina aperta, anche con un'analisi ancora
              // in volo (rilievo Kilo #519): si aspetta quella, poi si riguarda la foto.
              await garmentAnalysisDone;
              avviaAnalisiCapo();
              try {
                params = await garmentAnalysisDone.then(() => resolvePageGarmentParams(garmentAnalysis));
              } catch {
                // Analisi fallita: resta il default sopra.
              }
              // Riletta dopo l'analisi: una foto col capo piegato è stata scartata (vedi avviaAnalisiCapo).
              const foto = extractProductImageUrl();
              if (foto) garments = [{ imageUrl: foto, category: params.category, removeExisting: params.removeExisting, garmentPhotoType: 'auto' }];
            }
            // L'attesa sopra dura secondi, e nel frattempo si può chiudere o
            // tornare indietro: senza questo, una generazione da 30 crediti
            // partirebbe da uno step che l'acquirente ha già lasciato.
            if (widgetContext.state !== 'form') return;
            widgetContext = widgetReducer(widgetContext, { type: 'MEASURES_CONFIRMED', measures, measureSource, fit, garments });
            renderState(button);
          },
          onCancel: () => {
            widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
            renderState(button);
          },
          // ⚠️ Alla stima misure la foto va a 1024px, non ai 2048 del try-on.
          // A 1600 la vision impiega ~5,3s contro i ~7s di budget del primo
          // provider: ogni tanto sforava e rispondeva un SECONDO modello, con
          // misure sue — ed è da lì che veniva «la stima balla fra una prova e
          // l'altra». A 1024 la latenza si dimezza e le stime sono identiche.
          // Vedi `MEASURE_MAX_EDGE_PX`.
          onRequestAiEstimate: async (photoDataUrl: string) =>
            estimateMeasuresFromPhoto(
              apiKey,
              await downscalePhotoDataUrl(photoDataUrl, MEASURE_MAX_EDGE_PX),
              widgetContext.baseUrl ?? '',
            ),
        },
        widgetContext.photoData,
        prefillMeasures,
        currentPrimaryColor,
        // Il campo «lunghezza piede» compare solo per le scarpe: alle altre
        // categorie non serve, e un campo in più è un motivo in più per non
        // compilare. Se l'analisi non è ancora arrivata il campo non c'è, e
        // il consiglio usa la stima dall'altezza.
        garmentAnalysis?.category === 'footwear',
      );

      content.appendChild(form);
      break;
    }

    case 'garment_select': {
      // Story 12.3: step "Cosa provi". Mostra l'azione default "Prova in Cabina"
      // (AC1) + catalogo mix&match (AC2/AC3, silent-failure → solo default).
      const apiKey = currentApiKey;
      const baseUrl = widgetContext.baseUrl ?? '';

      const overlay = ensureWidgetModal(() => {
        widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
        renderState(button);
      });
      const content = overlay.querySelector('[data-cabina-modal-content]');
      if (!content) return;
      content.innerHTML = '';
      restoreDragHandle(content);
      renderBackButton(content, () => {
        widgetContext = widgetReducer(widgetContext, { type: 'BACK' });
        renderState(button);
      });

      const garmentSelectStrings = {
        title: getLocaleString('garment_select.title'),
        defaultAction: getLocaleString('garment_select.default_action'),
        browseLabel: getLocaleString('garment_select.browse_label'),
        addToMix: getLocaleString('garment_select.add_to_mix'),
        remove: getLocaleString('garment_select.remove'),
        apply: getLocaleString('garment_select.apply'),
        mixLimitReached: getLocaleString('garment_select.mix_limit_reached'),
        loading: getLocaleString('garment_select.loading'),
        error: getLocaleString('garment_select.error'),
      };
      // ⚠️ La conferma del capo ora può arrivare in ritardo (il bottone attende
      // la categoria), e nel frattempo l'acquirente può tornare indietro,
      // chiudere, o rientrare qui da capo. Un handler rimasto appeso al
      // passaggio precedente farebbe partire da solo un rendering che nessuno
      // ha chiesto — una generazione a pagamento (30 crediti). Questo id
      // identifica l'ingresso corrente nello step: i callback nati in un
      // ingresso precedente vengono scartati. Il rimonto per il catalogo in
      // ritardo riusa lo STESSO oggetto callbacks, quindi non invalida nulla.
      const entryId = ++garmentSelectEntryId;
      const garmentSelectCallbacks = {
        onGarmentsConfirmed: (garments: SelectedGarment[]) => {
          if (entryId !== garmentSelectEntryId || widgetContext.state !== 'garment_select') return;
          widgetContext = widgetReducer(widgetContext, { type: 'GARMENTS_CONFIRMED', garments });
          renderState(button);
        },
        getProductImageUrl: () => extractProductImageUrl(),
        // Risolta al click, attendendo l'analisi se è ancora in volo: montare
        // questo step non garantisce che sia arrivata, e un click veloce
        // partiva con 'auto' (FASHN indovinava il capo, spesso male).
        getProductGarmentParams: () => garmentAnalysisDone.then(() => resolvePageGarmentParams(garmentAnalysis)),
      };

      // AC1 (fix regressione code review 12.3): l'azione default "Prova in
      // Cabina" è montata SUBITO, senza attendere il fetch del catalogo — il
      // catalogo è un progressive enhancement, non un prerequisito per il click
      // in un'azione che AC1 richiede sempre disponibile.
      content.appendChild(createGarmentSelect(null, garmentSelectStrings, garmentSelectCallbacks, currentPrimaryColor, widgetContext.selectedGarments));

      // Hint di caricamento non bloccante mentre il catalogo arriva (rimosso
      // in ogni esito, successo o silent-failure — non è un indicatore di
      // errore: un catalogo assente è uno stato normale, non da segnalare).
      const loadingHint = document.createElement('p');
      loadingHint.setAttribute('data-cabina-catalog-loading', '');
      loadingHint.textContent = garmentSelectStrings.loading;
      loadingHint.style.cssText = 'margin:8px 0 0;font-size:12px;color:#9ca3af;';
      content.appendChild(loadingHint);

      // Story 12.5 (fix code review): riusa il catalogo già in cache (`lastCatalog`,
      // popolato al primo fetch e condiviso con 'tryon') invece di rifare la fetch a
      // ogni ingresso — comune ora che BACK da 'tryon' rientra qui. Cache-miss (null,
      // es. silent-failure precedente o primo ingresso) → fetch come prima.
      const catalogPromise = lastCatalog
        ? Promise.resolve(lastCatalog)
        : (apiKey ? fetchCatalog(apiKey, baseUrl) : Promise.resolve(null));

      catalogPromise.then((catalog) => {
        // Fix (code review 12.4, P1-P2): il catalogo va cachato per il riuso
        // in 'tryon' (select-style, AC2) indipendentemente dal ciclo di vita
        // di QUESTA UI — la cache non dipende dal modale ancora aperto.
        lastCatalog = catalog;
        // Guard di ciclo di vita: se il modale è stato chiuso durante la fetch, esci.
        if (!content.isConnected) return;
        if (widgetContext.state !== 'garment_select') return;
        loadingHint.remove();
        if (!catalog) return; // silent-failure: il default resta l'unica opzione

        content.innerHTML = '';
        // Story 12.5: il catalogo arrivato in ritardo ripulisce content —
        // drag handle e back-button (montati nel render iniziale) vanno
        // ricreati, non solo il contenuto garment-select (regressione Task 3.1).
        restoreDragHandle(content);
        renderBackButton(content, () => {
          widgetContext = widgetReducer(widgetContext, { type: 'BACK' });
          renderState(button);
        });
        content.appendChild(createGarmentSelect(catalog, garmentSelectStrings, garmentSelectCallbacks, currentPrimaryColor, widgetContext.selectedGarments));
      });

      break;
    }

    case 'rendering': {
      // Avvia il Cloud Rendering — chiamata asincrona
      const apiKey = currentApiKey;
      const baseUrl = widgetContext.baseUrl ?? '';
      const photoData = widgetContext.photoData;

      // Misure parziali o assenti completate con DEFAULT_MEASURES (AC7).
      // Il cloud rendering riceve sempre tutti i campi richiesti.
      const measures: Measures = { ...DEFAULT_MEASURES, ...(widgetContext.measures ?? {}) };

      if (!apiKey || !photoData) {
        widgetContext = widgetReducer(widgetContext, { type: 'RENDER_ERROR', error: 'Missing data' });
        renderState(button);
        return;
      }

      // Invariante GDPR (CAP-1), FAIL-CLOSED: la foto dell'acquirente va al
      // generativo SOLO con consenso valido; **solo** la modella preset
      // (immagine Cabina, nessuna foto personale) ne fa a meno. Qualsiasi altro
      // valore di `identityMode` — `'user_photo'` e anche `null` — richiede il
      // consenso. Check sincrono su localStorage, predicato puro testato a parte.
      //
      // ⚠️ 2026-08-17 — qui prima si poteva APRIRE una schermata di consenso
      // (`showGate`). Non più: la spunta si dà sulla schermata foto, prima che la
      // foto lasci il dispositivo. Il predicato resta perché l'invariante resta:
      // se un domani un percorso portasse qui una foto senza consenso, non deve
      // partire — deve ripiegare sull'overlay 2D, in silenzio ma per scelta.
      const attemptGenerative = shouldAttemptGenerative(
        widgetContext.identityMode,
        loadPhotoConsent(apiKey),
      );

      // Mostra UI di loading
      const overlay = ensureWidgetModal(() => {
        widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
        renderState(button);
      });
      const content = overlay.querySelector('[data-cabina-modal-content]');
      if (!content) return;
      content.innerHTML = '';
      restoreDragHandle(content);

      // Effetto specchio (16/12/2026, scelta A): la foto scattata nel riquadro, la taglia sopra appena si conosce,
      // e alla fine il risultato che sfuma sopra la foto (features/tryon/specchio.ts).
      const specchio = creaSpecchio(photoData, getLocaleString('rendering.loading'), currentPrimaryColor);
      // Avviso categoria (AC9)
      if (
        garmentAnalysis &&
        CATEGORIE_CON_AVVISO.includes(garmentAnalysis.category) &&
        garmentAnalysis.confidence > 0.7
      ) {
        const note = document.createElement('p');
        note.setAttribute('data-cabina-garment-note', '');
        note.textContent = getLocaleString('garment.not_clothing_note');
        note.style.cssText = 'color:#6b7280;font-size:12px;margin:0;';
        specchio.el.appendChild(note);
      }

      content.appendChild(specchio.el);
      if (apiKey) {
        void calcolaTaglia(apiKey, baseUrl).then((r) => {
          if (r && content.isConnected) specchio.mostraTaglia(`${getLocaleString('size.recommended')}: ${r.size}`);
        });
      }

      // Story 12.3: capi selezionati nello step 'garment_select'. Fallback
      // difensivo: se null (non dovrebbe accadere dato il reducer), ricostruisce
      // un array a 1 elemento dal productImageUrl come oggi — evita un crash.
      const productImageUrl = extractProductImageUrl();
      if (!productImageUrl) {
        widgetContext = widgetReducer(widgetContext, {
          type: 'RENDER_ERROR',
          error: 'Product image not found',
        });
        renderState(button);
        return;
      }
      const selectedGarments = widgetContext.selectedGarments ?? [
        { imageUrl: productImageUrl, category: 'auto' as const },
      ];

      // ⚠️ 2026-08-02 — **il try-on È il generativo, punto.**
      //
      // Fino a oggi qui c'era una cascata a tre livelli: generativo → capo
      // ancorato alla posa nel browser → overlay Cloud. Un'immagine usciva
      // sempre, e proprio per questo il guasto non si vedeva mai. Ma l'overlay
      // 2D incollava il PNG del capo sopra la foto — su una figura intera
      // finiva sulla faccia — e gli angoli 1-3 mostravano una silhouette
      // disegnata al posto della persona. Decisione di Arou dopo averli visti:
      // fuori dal prodotto, non è roba da mostrare a un acquirente.
      //
      // Conseguenza da tenere a mente: **senza fallback, un fallimento è
      // visibile**. Per questo l'esito porta con sé la causa — «hai finito i
      // crediti» e «il servizio non risponde» richiedono due messaggi diversi.
      if (!attemptGenerative) {
        // Consenso foto negato: senza, la foto non può lasciare il dispositivo.
        // Non è un guasto, ed è l'unico caso con una via d'uscita immediata:
        // la modella Cabina non richiede alcun consenso.
        widgetContext = widgetReducer(widgetContext, { type: 'RENDER_ERROR', error: 'consent' });
        renderState(button);
        return;
      }

      // Il catalogo si scaricava solo nel passo «Cosa provi», che la pagina prodotto
      // salta dal 03/08: alla prima prova la fila «Sfoglia altri capi» non compariva
      // mai (visto su cabina.io/it/demo il 06/12). `fetchCatalog` non rigetta mai.
      const catalogoPronto = lastCatalog
        ? Promise.resolve()
        : fetchCatalog(apiKey, baseUrl).then((c) => { lastCatalog = c; });

      // shortcut: un catalogo che arriva oltre un secondo dopo la prova non entra nel
      // risultato già disegnato (la fila compare alla prova dopo); se capita davvero,
      // aggiungere la fila al suo arrivo.
      aspettandoAlPiu(
        tryonGenerative(apiKey, baseUrl, photoData!, selectedGarments, window.location.href, identitaTryon(apiKey)),
        catalogoPronto,
      )
        .then((esito) => {
          // Guardia anti-race DOM: se il modale è stato smontato durante l'await, esci.
          if (!content.isConnected) return;
          if (!esito.ok) {
            widgetContext = widgetReducer(widgetContext, { type: 'RENDER_ERROR', error: esito.reason });
            renderState(button);
            return;
          }
          // Story 12.4: resultId collega la segnalazione qualità alla generazione.
          lastTryonResultId = esito.resultId;
          return specchio.trasforma(esito.url).then(() => {
            // Chiuso durante la dissolvenza: la prova c'è, ma non si riapre da sola.
            if (!content.isConnected) return;
            widgetContext = widgetReducer(widgetContext, {
              type: 'RENDER_SUCCESS',
              results: [esito.url],
            });
            renderState(button);
          });
        })
        .catch(() => {
          widgetContext = widgetReducer(widgetContext, { type: 'RENDER_ERROR', error: 'technical' });
          renderState(button);
        });
      break;
    }

    case 'tryon': {
      // Mostra l'overlay con le immagini composite per tutti gli angoli
      const renderResult = widgetContext.renderResult;
      if (!renderResult || renderResult.length === 0) {
        widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
        renderState(button);
        return;
      }

      // Chiudi il modale (se ancora aperto) prima di mostrare l'overlay full-screen
      removeWidgetModal();

      // Story 7.4 (ri-cablata): l'acquirente ha raggiunto il risultato → segna la
      // sessione come completata (conversione). Fire-and-forget, una sola volta.
      if (!sessionCompleteSent && currentApiKey && currentSessionId) {
        sessionCompleteSent = true;
        notifySessionComplete(currentApiKey, widgetContext.baseUrl ?? '', currentSessionId);
      }
      // Story 14.1: da qui in poi il capo che finisce nel carrello porta l'id
      // della prova (`properties[_cabina]`), da qualunque pulsante. Idempotente:
      // a ogni ritorno sul risultato riscrive lo stesso valore. Con
      // `currentSessionId` ancora nullo (avvio della sessione non arrivato) non
      // c'è niente da attribuire, e l'ordine resterà «senza prova».
      // Solo se fra i capi provati c'è QUELLO DELLA PAGINA (review Opus 07/10):
      // una prova fatta con un capo del catalogo o un outfit senza il capo
      // della scheda non deve segnare «con prova» l'ordine di questa scheda.
      const capoDellaPagina =
        !widgetContext.selectedGarments ||
        widgetContext.selectedGarments.some((g) => g.imageUrl === extractProductImageUrl());
      if (capoDellaPagina) {
        segnaProvaNelForm(currentSessionId);
        // Story 14.2: su Wix non c'è un form; lo script Wix di Cabina legge da qui.
        registraProvaWix(currentSessionId, location.pathname);
      }

      // Story 12.4 (fix code review, P1-P2): apiKey/baseUrl servono SIA al calcolo
      // taglia esistente SIA al nuovo apiContext dello slider (swap capo + report) —
      // risolti una sola volta, prima di entrambi gli usi.
      const apiKeyForCalc = currentApiKey;
      const baseUrlForCalc = widgetContext.baseUrl ?? '';

      showTryOnOverlay(
        renderResult,
        () => {
          widgetContext = widgetReducer(widgetContext, { type: 'CLOSE' });
          renderState(button);
        },
        (angleIndex: number) => {
          // Sincronizza l'angolo corrente con la state machine
          widgetContext = widgetReducer(widgetContext, { type: 'ANGLE_CHANGED', angle: angleIndex });
        },
        widgetContext.recommendedSize,
        widgetContext.photoData,
        lastCatalog,
        lastTryonResultId,
        apiKeyForCalc ? { apiKey: apiKeyForCalc, baseUrl: baseUrlForCalc, identity: identitaTryon(apiKeyForCalc) } : undefined,
        () => {
          // Story 12.5 (fix code review): smonta l'overlay full-screen prima di
          // tornare a 'garment_select'. Senza questo, l'overlay resta montato dietro
          // il nuovo modal (leak DOM) e il suo listener Escape su document resta vivo
          // → premere Esc invocherebbe il vecchio onClose = CLOSE, azzerando la sessione.
          removeTryOnOverlay();
          widgetContext = widgetReducer(widgetContext, { type: 'BACK' });
          renderState(button);
        },
        // «Completa il look»: solo se acceso, e partendo dal capo della prima
        // prova — il capo della pagina resta sempre il primo.
        outfitAttivo && widgetContext.selectedGarments?.[0]
          ? { capoPagina: widgetContext.selectedGarments[0], categoriaPagina: garmentAnalysis?.category ?? null }
          : undefined,
      );

      // Fetch size tables e calcola raccomandazione in background (Story 4.2)
      if (apiKeyForCalc) {
        void calcolaTaglia(apiKeyForCalc, baseUrlForCalc).then((r) => {
          if (r === undefined) return;
          widgetContext = { ...widgetContext, recommendedSize: r };
          updateSizeBadge(r);
        });
      }
      break;
    }

    case 'closed':
      removeWidgetModal();
      removeTryOnOverlay();
      // Preserva baseUrl attraverso il reset (l'apiKey sopravvive già via
      // currentApiKey). Vedi resetSessionContext per il perché.
      widgetContext = resetSessionContext(widgetContext);
      dimenticaModellaScelta();
      break;

    default:
      removeWidgetModal();
      break;
  }
}

// ── Button Injection ──────────────────────────────────────────────────────

// I punti d'aggancio e i selettori immagine vivono in `@cabina/shared`: la
// pagina /en/docs li **importa** invece di ricopiarli, cosi' togliere un
// selettore lo toglie anche dalla tabella che lo promette al merchant.
// Vedi `packages/shared/src/integration-targets.ts`.


/**
 * Il pulsante iniettato, per rimetterlo se il tema lo butta via (06/09/2026).
 *
 * Su Wix il riquadro d'acquisto viene ridisegnato dopo il caricamento (la
 * conversione di valuta, per esempio) e i nodi iniettati spariscono con lui:
 * il pulsante compariva e poi non c'era più, e il click andava a vuoto. Lo
 * snippet Custom Code del demo lo riagganciava a mano; qui lo fa il widget
 * per tutti i temi: un osservatore sul body, e alla prima mutazione che lo
 * trova staccato si rientra in `injectButton`, che lo ricrea nello stesso
 * punto. ponytail: un solo osservatore sul body, niente debounce — il costo
 * è un `isConnected` per batch di mutazioni.
 */
let bottoneIniettato: HTMLButtonElement | null = null;
let osservatoreBottone: MutationObserver | null = null;
let timerReinserimento: ReturnType<typeof setTimeout> | null = null;

function sorvegliaBottone(config: WidgetPublicConfig): void {
  if (osservatoreBottone || typeof MutationObserver === 'undefined') return;
  // L'osservatore vive quanto la pagina, di proposito: il tema può ridisegnare
  // il buybox in qualunque momento (valuta, variante, carrello) e il pulsante
  // deve tornare ogni volta. Il costo per batch è un `isConnected`.
  const osservatore = new MutationObserver(() => {
    // Story 14.1: il tema può ridisegnare il form SENZA toccare il nostro
    // pulsante (che sta fuori dal form, o in un altro blocco): il campo
    // `properties[_cabina]` sparirebbe e nessuno lo rimetterebbe (review
    // Opus 07/10). Costa una `querySelector` per batch, solo dopo una prova.
    if (attribuzioneDaRimettere()) rimettiAttribuzione();
    // 19/11/2026 — Wix disegna il blocco d'acquisto DOPO il nostro avvio: il
    // pulsante finiva sul body (sotto il footer) e lì restava. Quando il blocco
    // compare, lo si sposta accanto — lo stesso nodo, così i listener restano.
    if (bottoneIniettato?.isConnected && bottoneIniettato.parentElement === document.body
        && !document.querySelector(`[${BUTTON_TARGET_ATTR}]`)) {
      const ancora = trovaAncora();
      // Un'ancora figlia diretta del body lascerebbe il pulsante nel body: a ogni
      // mutazione lo si sposterebbe di nuovo, all'infinito (rilievo Kilo, #447).
      if (ancora && ancora.parentElement !== document.body && !bottoneIniettato.contains(ancora)) {
        ancora.insertAdjacentElement('afterend', bottoneIniettato);
        stileNelBlocco(bottoneIniettato);
      } else {
        // Wix cambia pagina senza ricaricare: si ricalcola a ogni ridisegno.
        nascondiFuoriDalProdottoWix(bottoneIniettato);
      }
      return;
    }
    if (timerReinserimento || !bottoneIniettato || bottoneIniettato.isConnected) return;
    // Rimandato di un giro: un ridisegno a più passi potrebbe non aver ancora
    // rimesso il blocco d'acquisto, e reinserire subito finirebbe sul body
    // (rilievo Kilo, PR #204). Il timer si tiene per annullarlo nel reset dei
    // test: scattato a documento smontato, in CI era «document is not defined».
    timerReinserimento = setTimeout(() => {
      timerReinserimento = null;
      if (typeof document === 'undefined') return;
      if (bottoneIniettato && !bottoneIniettato.isConnected) {
        bottoneIniettato = null;
        injectButton(config);
      }
    }, 0);
  });
  try {
    osservatore.observe(document.body, { childList: true, subtree: true });
  } catch {
    return; // nessun body osservabile (documento non standard): si resta senza sorveglianza
  }
  osservatoreBottone = osservatore;
  // Stesse funzioni a ogni chiamata: il browser non le registra due volte.
  window.addEventListener('click', alClick, true);
  window.addEventListener('pointerdown', allaPressione, true);
  window.addEventListener('pointerup', alRilascio, true);
  window.addEventListener('pointercancel', pressioneAnnullata, true);
}

/**
 * 08/12/2026 — su Wix l'embed carica il widget su OGNI pagina del sito: senza
 * blocco d'acquisto il pulsante finiva in fondo al body anche in home, blog e
 * contatti (visto su tutti e tre i siti Wix con il widget). Fuori da
 * pagina prodotto resta nascosto; sulle pagine prodotto il ripiego sul body
 * resta, per i template senza un aggancio noto. Solo per il pulsante nel body.
 * Pagina prodotto = `og:type` «product» (Wix lo scrive sulle pagine di Stores,
 * misurato su Helienay e Aura Walk) OPPURE `/product-page/` nel percorso: il
 * merchant può rinominare il prefisso (rilievo Kilo, #526), e nel dubbio il
 * pulsante si vede.
 */
function nascondiFuoriDalProdottoWix(button: HTMLElement): void {
  const wix = document.querySelector('meta[name="generator"]')?.getAttribute('content')?.trim().toLowerCase().startsWith('wix.com') ?? false;
  if (!wix) return;
  const prodotto =
    // anche product.item / product.group di Open Graph (rilievo Kilo, #526)
    document.querySelector('meta[property="og:type"]')?.getAttribute('content')?.trim().toLowerCase().startsWith('product') ||
    location.pathname.includes('/product-page/');
  button.style.display = prodotto ? 'block' : 'none';
}

/** Il primo punto d'aggancio noto presente nella pagina, dal più specifico. */
function trovaAncora(): HTMLElement | null {
  for (const selector of BUTTON_ANCHORS) {
    try {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (el) return el;
    } catch {
      // selettore non supportato dal browser — passa al prossimo
    }
  }
  return null;
}

/** Dentro il blocco d'acquisto il pulsante è uno della fila «Add to Cart /
 *  Buy Now»: largo come loro (06/09/2026, demo Wix — prima lo faceva a mano lo
 *  snippet Custom Code; il tema Cabina lo fa dal suo CSS). */
function stileNelBlocco(button: HTMLElement): void {
  button.style.margin = '';
  button.style.marginTop = '12px';
  button.style.display = 'block';
  button.style.width = '100%';
  button.style.boxSizing = 'border-box';
}

/** Il click sul pulsante: ripetuto non fa danni, apre solo da `idle`. */
function apriCabina(button: HTMLElement): void {
  // Browser detection
  if (!isBrowserSupported()) {
    showUnsupportedTooltip(button);
    return;
  }

  // Avvia la state machine
  if (widgetContext.state === 'idle') {
    // Story 5.2 (rivisto 2026-07-15): conteggio sessione al PRIMO OPEN —
    // async, MAI bloccante sull'apertura. Se questa apertura fa scattare il
    // limite piano, la sessione corrente procede comunque (grace): il gate
    // per le visite successive è config.widgetDisabled al prossimo load.
    if (!sessionStarted && currentApiKey) {
      sessionStarted = true;
      notifySessionStart(currentApiKey, widgetContext.baseUrl ?? '').then((r) => {
        currentSessionId = r.sessionId ?? null;
      }).catch(() => {});
    }
    avviaAnalisiCapo();
    rispostaPerChi = undefined;
    widgetContext = widgetReducer(widgetContext, { type: 'OPEN' });
    renderState(button);
  }
}

/**
 * 23/12/2026 — mentre Wix finisce di caricare, un click sul pulsante andava
 * perso in due modi (misurati sul sito di prova):
 * - il React di Wix lo ferma in cattura sul suo contenitore, prima del pulsante
 *   → qui lo si prende sulla `window`, che viene prima;
 * - il pulsante viene sostituito o spostato fra pressione e rilascio, e il
 *   browser non genera nessun click → si apre al rilascio.
 */
let pressione: { bottone: HTMLElement; genitore: HTMLElement | null } | null = null;

function pulsanteSotto(e: Event): HTMLElement | null {
  return bottoneIniettato && e.target instanceof Node && bottoneIniettato.contains(e.target) ? bottoneIniettato : null;
}
function alClick(e: Event): void {
  const bottone = pulsanteSotto(e);
  if (bottone) apriCabina(bottone);
}
function allaPressione(e: PointerEvent): void {
  const bottone = e.button === 0 ? pulsanteSotto(e) : null;
  pressione = bottone && { bottone, genitore: bottone.parentElement };
}
function alRilascio(): void {
  const p = pressione;
  pressione = null;
  if (!p || (p.bottone.isConnected && p.bottone.parentElement === p.genitore)) return;
  // Dopo l'eventuale click dello stesso tocco: aprendo subito cadrebbe sullo
  // sfondo della finestra appena aperta, e la chiuderebbe.
  setTimeout(() => apriCabina(bottoneIniettato ?? p.bottone), 50);
}
/** Lo scorrimento col dito non è un click. */
function pressioneAnnullata(): void {
  pressione = null;
}

function injectButton(config: WidgetPublicConfig): void {
  if (document.querySelector('[data-cabina-widget-btn]')) return;

  // `data-cabina-target` è la scelta esplicita del merchant e vince su tutto:
  // lì il pulsante va DENTRO, non accanto.
  const explicitTarget = document.querySelector(`[${BUTTON_TARGET_ATTR}]`) as HTMLElement | null;
  const anchor = explicitTarget ? null : trovaAncora();

  const container = explicitTarget ?? anchor?.parentElement ?? document.body;

  const button = document.createElement('button');
  // ⚠️ 2026-08-19 — `type` esplicito, e non è una rifinitura.
  //
  // Un `<button>` senza `type` dentro un `<form>` vale `submit`. I due punti
  // d'aggancio Shopify più specifici — `.product-form__buttons` e
  // `form[action*="/cart/add"] .product-form__submit` — stanno DENTRO il form
  // del carrello, e `.single_add_to_cart_button` dentro `form.cart`: su quei
  // temi il click apriva la cabina e **nello stesso istante inviava il form**,
  // mettendo il capo nel carrello e portando l'acquirente su /cart/add. La
  // cabina non faceva in tempo a comparire.
  //
  // 🔑 Il test che copriva l'aggancio usava il terzo selettore, l'unico che
  // lascia il pulsante FUORI dal form: verde, e cieco proprio ai due casi
  // rotti. Scoperto dal banco degli screenshot (`cattura-screenshot-docs.mjs`),
  // cioè da qualcosa che il pulsante lo ha davvero premuto.
  button.type = 'button';
  // Testo del negoziante se l'ha scritto; altrimenti il dizionario nella lingua
  // della pagina (06/10/2026: prima un negozio in otto lingue aveva un solo testo).
  // `getLocaleStringDefault`, non `getLocaleString`: un browser con il dizionario
  // vecchio in cache (60 s) non deve leggere «common.try_on» sul pulsante (Kilo, #307).
  button.textContent = config.buttonText || getLocaleStringDefault('common.try_on', 'Try it on');
  button.setAttribute('data-cabina-widget-btn', '');
  button.style.cssText = [
    `background-color:${sanitizeColor(config.primaryColor)}`,
    'color:#fff',
    'border:none',
    'border-radius:4px',
    'padding:10px 20px',
    'font-size:16px',
    'cursor:pointer',
    'font-family:inherit',
  ].join(';');

  button.addEventListener('click', () => apriCabina(button));

  // Subito dopo il blocco d'acquisto quando l'abbiamo trovato; in coda al
  // contenitore negli altri casi (target esplicito o fallback su body).
  if (anchor && anchor.parentElement === container) {
    anchor.insertAdjacentElement('afterend', button);
  } else {
    container.appendChild(button);
  }

  // Sul body il pulsante è una striscia in fondo alla pagina: dargli almeno
  // aria di elemento a sé, invece di incollarlo al contenuto che lo precede.
  if (container === document.body) {
    button.style.margin = '16px auto';
    button.style.display = 'block';
    nascondiFuoriDalProdottoWix(button);
  } else {
    stileNelBlocco(button);
  }

  bottoneIniettato = button;
  // Story 14.1: il tema ha ridisegnato il blocco d'acquisto (è per questo che
  // il pulsante è stato reinserito) e il campo `properties[_cabina]` è sparito
  // con lui: va rimesso, se c'è stata una prova.
  rimettiAttribuzione();
  sorvegliaBottone(config);
}

// ── Public API ────────────────────────────────────────────────────────────

export async function initWidget(apiKey: string, baseUrl = ''): Promise<void> {
  if (initStarted) return;
  initStarted = true;

  // Salva apiKey e baseUrl a livello modulo per uso in renderState()
  currentApiKey = apiKey;
  widgetContext = { ...widgetContext, baseUrl };

  // ⚠️ Coda della rimozione di «Ricorda le mie misure» (2026-08-17): chi l'aveva
  // spuntata ha altezza, busto, vita e fianchi nel proprio localStorage, e senza
  // questa riga se li terrebbe per sempre — non c'è più nessuna schermata da cui
  // toglierli. *Cancellare una funzione non cancella i dati che ha prodotto.*
  clearMeasurements(apiKey);

  const config = await fetchWidgetConfig(apiKey, baseUrl);
  if (!config) return;

  // Branding: memorizza il logo (sanitizzato) per il rendering nel modal.
  currentLogoUrl = sanitizeLogoUrl(config.logoUrl);
  // Story 12.5 (Task 2.5): colore brand, riusa sanitizeColor già esistente (no duplicazione validazione).
  currentPrimaryColor = sanitizeColor(config.primaryColor);
  // Solo `true` lo accende: una config vecchia in cache non ha il campo.
  outfitAttivo = config.outfitEnabled === true;
  // Percentuale della taglia: solo se il merchant l'ha chiesta (18/09/2026).
  // Solo `true` la accende: un campo assente (config vecchia in cache) la lascia spenta.
  setShowSizeScore(config.showSizeScore === true);

  // Story 5.2: Notifica inizio sessione — se il piano è esaurito (SESSION_LIMIT_REACHED),
  // non renderizzare il pulsante e non caricare i locale.
  // Story 5.2 (rivisto 2026-07-15): il gate limite-piano ora arriva dalla config
  // (widgetDisabled) — nessun pulsante renderizzato, il sito del merchant
  // continua a funzionare (NFR-12). La sessione NON viene più contata al load
  // della pagina: si conta al PRIMO OPEN del widget (vedi injectButton), così
  // le semplici visite alla pagina prodotto non consumano il piano.
  // ⚠️ 2026-08-04 — `creditsExhausted` segue la stessa strada: senza crediti la
  // prova non può riuscire, e farla iniziare significava spendere una stima
  // misure a pagamento per finire sul messaggio «prove esaurite» — a ogni click.
  if (config.widgetDisabled || config.creditsExhausted) {
    return;
  }

  // I18n: risolve la lingua e carica il locale
  const lang = resolveLanguage(config.defaultLanguage);
  try {
    await loadLocale(lang, baseUrl);
  } catch {
    // Fallback silenzioso: loadLocale ha già tentato 'en' internamente
    // Se anche 'en' fallisce, il widget continua senza traduzioni (usa chiavi raw)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectButton(config);
      startGarmentAnalysis(apiKey, baseUrl);
      apriSeChiestoDallUrl();
    });
  } else {
    injectButton(config);
    startGarmentAnalysis(apiKey, baseUrl);
    apriSeChiestoDallUrl();
  }
}

/**
 * Si arriva da una pagina dello STESSO negozio?
 *
 * ⚠️ È la guardia che impedisce a `?cabina=prova` di diventare un modo per
 * spendere il piano del merchant a sua insaputa (rilievo della review, PR #127).
 * Aprire la cabina conta una sessione (`notifySessionStart`, nel click qui
 * sopra), e le sessioni sono la metrica del piano: quando finiscono,
 * `config.widgetDisabled` **spegne il widget per tutti**. Un link con quel
 * parametro incollato su WhatsApp, in una newsletter o su un social aprirebbe
 * una sessione per ogni persona che lo tocca, nessuna delle quali ha chiesto
 * una prova.
 *
 * Il badge "Prova" porta sempre da una pagina del negozio, quindi il caso vero
 * passa; tutto ciò che arriva da fuori no. Con `Referrer-Policy: no-referrer` il
 * referrer manca sempre e l'apertura automatica non scatta mai: si perde una
 * comodità, non una funzione, perché il pulsante è lì in pagina.
 *
 * ⚠️ Confronto sull'**host**, non sull'origin: `origin` include lo schema, e un
 * negozio ancora raggiungibile in http farebbe fallire la guardia su una
 * navigazione interna del tutto legittima. `host` toglie lo schema ma **tiene la
 * porta** — che va tenuta: era `hostname`, e metteva sullo stesso piano due siti
 * diversi affacciati sullo stesso host (rilievo della review su #128).
 *
 * ⚠️ Resta un caso che questa guardia rifiuta pur essendo legittimo: un negozio
 * su **più hostname** (`negozio.com` e `shop.negozio.com`, o `.myshopify.com`
 * che redirige al dominio primario portandosi dietro il referrer di partenza).
 * Non si allenta a "dominio registrabile" perché senza public suffix list quel
 * confronto si sbaglia in silenzio, ed è per questo che il rifiuto ora **si
 * legge in console**: chi collauda deve poter capire perché l'apertura non è
 * scattata, invece di dedurlo — è la forma di guasto che questo progetto ha già
 * pagato più volte.
 */
function arrivaDalNegozio(): boolean {
  const referrer = document.referrer;
  if (!referrer) {
    console.debug(
      '[cabina] apertura automatica saltata: nessun referrer. Il link ?cabina=prova ' +
      'e stato aperto direttamente (barra, WhatsApp, mail) oppure il negozio usa ' +
      'Referrer-Policy: no-referrer. Il pulsante di prova resta disponibile in pagina.'
    );
    return false;
  }
  let hostReferrer: string;
  try {
    // `host` e non `hostname`: quel che va ignorato e lo SCHEMA (un negozio
    // ancora raggiungibile in http), non la porta. `hostname` buttava via anche
    // quella, mettendo sullo stesso piano due siti diversi che condividono un
    // host — `localhost:3000` e `localhost:4322` sono la stessa cosa solo per
    // sbaglio.
    hostReferrer = new URL(referrer).host;
  } catch {
    // ⚠️ Il referrer NON si stampa: e un URL completo, e gli URL si portano
    // dietro query string — token di reset, id di sessione, parametri di
    // campagna. La console finisce nei raccoglitori di log e nelle segnalazioni
    // di errore, che non sono il posto di un token. Stessa regola del body di
    // `estimate-measures`, che non si logga perche contiene la foto.
    console.debug('[cabina] apertura automatica saltata: referrer non interpretabile.');
    return false;
  }
  if (hostReferrer !== window.location.host) {
    // Qui si nomina il solo host — nessuna query string, nessun percorso: e
    // l'informazione che serve a capire perche non si e aperto, e si ferma li.
    console.debug(
      `[cabina] apertura automatica saltata: si arriva da ${hostReferrer}, ` +
      `che non e ${window.location.host}. Aprire conta una sessione del piano, ` +
      'quindi vale solo arrivando da una pagina del negozio stesso.'
    );
    return false;
  }
  return true;
}

/**
 * Apre la cabina da sé quando si arriva con `?cabina=prova` — l'acquirente ha
 * già chiesto la prova altrove (il badge sulle card di collezione) e non deve
 * chiederla due volte.
 *
 * Preme il pulsante invece di chiamare la state machine: così l'avvio passa
 * dalle stesse guardie del click normale — browser supportato, conteggio della
 * sessione al primo OPEN — e non nasce una seconda strada d'ingresso che possa
 * divergere da quella vera.
 */
function apriSeChiestoDallUrl(): void {
  let url: URL;
  try {
    url = new URL(window.location.href);
  } catch {
    return;
  }
  if (url.searchParams.get(AUTO_OPEN_PARAM) !== AUTO_OPEN_VALUE) return;

  // Il parametro si consuma SEMPRE, anche quando non si apre: così un link
  // arrivato da fuori non se lo trascina dietro nella barra, e una ricarica non
  // ritenta. Senza, ogni ricarica riproverebbe l'apertura.
  url.searchParams.delete(AUTO_OPEN_PARAM);
  try {
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Contesto senza history accessibile (iframe sandboxed): l'apertura vale
    // comunque, si perde solo la pulizia dell'URL.
  }

  if (!arrivaDalNegozio()) return;

  // `injectButton` non restituisce il pulsante: si cerca dove l'ha messo.
  // Assente quando il piano è esaurito o non c'è punto d'aggancio — casi in cui
  // non aprire è la risposta giusta.
  document.querySelector<HTMLElement>('[data-cabina-widget-btn]')?.click();
}

/**
 * La selezione di una modella preset converte l'asset in data URL (contratto
 * photoData invariato verso tryonGenerative/callRenderApi) e dispatcha
 * PRESET_MODEL_SELECTED → form misure (Proposta a 2026-07-31).
 */
async function selezionaModella(model: PresetModel, overlay: HTMLElement, button: HTMLElement): Promise<void> {
  // Guard re-entrancy (P1 code review): un secondo click durante la
  // fetch in volo verrebbe ignorato — niente doppio rendering/FASHN.
  if (modelSelectionInFlight) return;
  modelSelectionInFlight = true;

  const baseUrl = widgetContext.baseUrl ?? '';
  const modalContent = overlay.querySelector('[data-cabina-modal-content]');
  // Reset di un eventuale errore precedente prima del nuovo tentativo (P7).
  if (modalContent) {
    setModelError(modalContent, '');
    segnaModellaScelta(modalContent, model.id);
  }
  try {
    // Normalizzata come una foto caricata: gli asset preset sono già
    // leggeri, ma così il formato a valle è davvero uno solo — è ciò
    // che photo-utils dichiara e su cui i consumatori possono contare.
    const dataUrl = await downscalePhotoDataUrl(
      await fetchModelAsDataUrl(baseUrl, model.assetPath),
    );
    // Guard di ciclo di vita (P5): se durante i (fino a) 5s di fetch la
    // sessione è cambiata (modale chiuso/riaperto), NON dirottare la
    // nuova sessione in rendering con la modella vecchia.
    if (widgetContext.state !== 'photo') return;
    widgetContext = widgetReducer(widgetContext, { type: 'PRESET_MODEL_SELECTED', dataUrl });
    renderState(button);
  } catch (e) {
    // Silent non-blocking: mostra errore inline nella galleria,
    // resta sullo step 'photo' (l'acquirente può riprovare o usare la foto).
    console.warn('[widget] Failed to load preset model', model.assetPath, e);
    const errTarget = overlay.querySelector('[data-cabina-modal-content]');
    if (errTarget) {
      setModelError(errTarget, getLocaleString('model_gallery.load_error'));
      segnaModellaScelta(errTarget, null);
    }
  } finally {
    modelSelectionInFlight = false;
  }
}

function startGarmentAnalysis(apiKey: string, baseUrl: string): void {
  // Le tabelle taglie, per sapere allo step foto se il capo è da bambino
  // (12/10/2026). `null` in errore: il capo passa per adulto, come prima.
  sizeTables = undefined;
  sizeTablesDone = fetchSizeTables(apiKey, baseUrl)
    // Solo le tabelle che valgono su questa pagina: quella del prodotto, se c'è (20/11/2026).
    .then((tables) => { sizeTables = tables && perQuestoProdotto(tables, window.location.href); })
    .catch(() => { sizeTables = null; });
  // Le foto delle varianti (Shopify): la prova segue il colore scelto dopo
  // l'apertura della pagina. Senza attesa, perché serve solo al click.
  void caricaImmaginiVarianti();
  resetFotoScartate();
  garmentAnalysis = null;
  garmentAnalysisDone = Promise.resolve();
  analisiCapoDaAvviare = { apiKey, baseUrl };
  chiaviAnalisi = analisiCapoDaAvviare;
  paginaAnalizzata = null;
  // Un'analisi ancora in volo da un avvio precedente non deve più scrivere (rilievo Kilo #459).
  giroAnalisi++;
  garmentAnalysisPending = false;
}

/** Solo per Vitest: il click sul pulsante con la cabina chiusa chiama questa. */
export const __avviaAnalisiCapoForTesting = (): void => avviaAnalisiCapo();

/** Al primo click sul pulsante: l'analisi del capo, una volta per pagina (per percorso). */
function avviaAnalisiCapo(): void {
  const pagina = String(window.location.pathname);
  // 05/12/2026 — anche quando cambia la foto sulla stessa pagina: il colore scelto dopo
  // la prima apertura può avere per prima una foto piegata, che nessuno aveva guardato.
  // shortcut: dopo quattro foto piegate la pagina resta rifiutata anche per gli altri colori; si riparte ricaricando.
  const cambiata = paginaAnalizzata !== pagina || (!garmentAnalysisPending && extractProductImageUrl() !== fotoAnalizzata);
  if (!analisiCapoDaAvviare && chiaviAnalisi && paginaAnalizzata !== null && cambiata) {
    analisiCapoDaAvviare = chiaviAnalisi;
    garmentAnalysis = null;
  }
  if (!analisiCapoDaAvviare) return;
  const { apiKey, baseUrl } = analisiCapoDaAvviare;
  analisiCapoDaAvviare = null;
  paginaAnalizzata = pagina;
  const giro = ++giroAnalisi;
  fotoAnalizzata = null;
  if (!extractProductImageUrl()) { garmentAnalysisPending = false; garmentAnalysisDone = Promise.resolve(); return; }
  garmentAnalysisPending = true;
  garmentAnalysisDone = (async () => {
    // 10/11/2026 (Arou) — una foto col capo piegato si scarta: il Floral Tea Dress
    // piegato usciva come maglia con i pantaloni inventati. Si passa alla foto
    // seguente della galleria; senza foto intere `extractProductImageUrl` dà null
    // e la cabina chiede di scegliere un capo. Tetto: 4 analisi per pagina.
    for (let i = 0; i < 4; i++) {
      if (giro !== giroAnalisi) return;
      const url = extractProductImageUrl();
      if (!url) { garmentAnalysis = null; return; }
      const result = await analyzeGarmentFromUrl(apiKey, url, baseUrl);
      if (giro !== giroAnalisi) return; // il prodotto è cambiato nel frattempo
      garmentAnalysis = result;
      if (!capoPiegato(result)) { fotoAnalizzata = url; return; }
      scartaFotoCapo(url);
    }
    // Quattro foto piegate: niente prova con la foto della pagina (rilievo Kilo #413).
    if (giro !== giroAnalisi) return;
    garmentAnalysis = null;
    rifiutaFotoCapo();
  })()
    .catch(() => { if (giro === giroAnalisi) garmentAnalysis = null; })
    .finally(() => { if (giro === giroAnalisi) garmentAnalysisPending = false; });
}

/** Le scarpe e gli accessori non si piegano: lì `fullyVisible` non decide nulla.
 *  Nemmeno un capo indossato è piegato: su un reggiseno sportivo luna guardava i pantaloni
 *  della modella, tagliati in basso, e la prova partiva dalla foto di schiena (26/12/2026). */
function capoPiegato(a: GarmentAnalysis | null): boolean {
  return a?.fullyVisible === false && a.worn !== true && ['top', 'bottom', 'dress', 'outerwear'].includes(a.category);
}