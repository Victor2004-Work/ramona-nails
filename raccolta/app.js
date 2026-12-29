import {
  oraDiRoma, piuGiorni, leggiProva, stato, statoDellaSera, prossimeSere, INIZIO_ESPOSIZIONE,
} from './logica.js';

const $ = id => document.getElementById(id);
const parametroProva = new URLSearchParams(location.search).get('ora');
const prova = leggiProva(parametroProva);

let calendario = null;
let seraScelta = null;
let ultimaVista = '';

function el(tag, attributi = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attributi)) e.setAttribute(k, v);
  e.append(...figli);
  return e;
}

const formato = opzioni => {
  const f = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', ...opzioni });
  return data => f.format(new Date(`${data}T00:00:00Z`));
};
const giornoSettimana = formato({ weekday: 'long' });
const giornoEMese = formato({ day: 'numeric', month: 'long' });
const giornoMese = data => giornoEMese(data).replace(' ', '\u00a0');
const dataEstesa = data => `${giornoSettimana(data)} ${giornoMese(data)}`;
const maiuscola = t => t[0].toUpperCase() + t.slice(1);

function nomeSera(sera, oggi) {
  if (sera === oggi) return 'stasera';
  if (sera === piuGiorni(oggi, 1)) return 'domani sera';
  return `${giornoSettimana(sera)} sera`;
}

const parola = testo => el('span', { class: 'parola' }, el('span', {}, testo));

// Ogni parola riempie la larghezza dello schermo, qualunque sia la sua lunghezza.
function adattaParole() {
  for (const p of document.querySelectorAll('.parola')) {
    const testo = p.firstElementChild;
    const n = testo.textContent.length;
    p.style.fontStretch = n <= 6 ? '100%' : n <= 9 ? '80%' : '62%';
    p.style.fontSize = '100px';
    const misura = Math.floor(100 * p.clientWidth / testo.offsetWidth);
    p.style.fontSize = `${Math.min(misura, 170, Math.max(64, innerHeight * 0.24))}px`;
  }
}

function disegnaPrincipale(s, adesso) {
  const oggi = adesso.data;
  const scelta = seraScelta !== null;
  const fasce = [];
  const intestazione = scelta ? [] : [el('p', { class: 'oggi' }, `Oggi è ${dataEstesa(oggi)}`)];

  if (s.rifiuti?.length) {
    const azione = scelta ? `Sera di ${dataEstesa(s.sera)}: porta fuori`
      : s.fase === 'adesso' ? 'Sei ancora in tempo: porta fuori'
      : 'Stasera porta fuori';
    const quando = scelta ? 'Dalle 19:30 alle 05:30 del mattino dopo.'
      : s.fase === 'adesso' ? 'Entro le 05:30 di stamattina.'
      : adesso.minuti >= INIZIO_ESPOSIZIONE ? 'Puoi farlo adesso, entro le 05:30 di domani mattina.'
      : 'Dalle 19:30 di stasera alle 05:30 di domani mattina.';
    const giorno = scelta ? '' : s.fase === 'adesso' ? 'oggi, ' : 'domani, ';
    s.rifiuti.forEach((r, i) => {
      const f = el('div', { class: 'fascia', 'data-rifiuto': r });
      if (i === 0) f.append(...intestazione);
      f.append(el('h1', {}, ...(i === 0 ? [el('span', { class: 'azione' }, azione)] : []), parola(r)));
      if (i === s.rifiuti.length - 1) {
        f.append(
          el('p', { class: 'dettaglio' }, el('strong', {}, quando)),
          el('p', { class: 'dettaglio' }, `Ritiro ${giorno}${dataEstesa(s.ritiro)}.`),
        );
      }
      fasce.push(f);
    });
  } else {
    const f = el('div', { class: 'fascia' }, ...intestazione);
    if (s.rifiuti) {
      const azione = scelta ? `Sera di ${dataEstesa(s.sera)}:` : s.fase === 'adesso' ? 'Adesso' : 'Stasera';
      f.append(el('h1', {}, el('span', { class: 'azione' }, azione), parola('niente')));
    } else {
      const finito = s.prossimo === null;
      f.append(
        el('h1', { class: 'azione' }, finito ? 'Il calendario 2027 è finito' : 'Il calendario 2027 non è ancora iniziato'),
        el('p', { class: 'dettaglio', style: 'margin-top:1rem' },
          `Per ${scelta ? 'questa sera' : s.fase === 'adesso' ? 'stanotte' : 'stasera'} guarda il calendario del ${finito ? '2028' : '2026'}.`),
      );
    }
    if (s.prossimo) {
      const { sera, rifiuti } = s.prossimo;
      f.append(el('div', { class: 'prossimo' },
        el('p', {}, s.rifiuti ? 'La prossima volta è ' : 'La prima volta è ',
          el('strong', {}, `${nomeSera(sera, oggi)}, ${giornoMese(sera)}`), ':'),
        ...rifiuti.map(r => el('span', { class: 'etichetta', 'data-rifiuto': r }, r))));
    }
    fasce.push(f);
  }
  $('principale').replaceChildren(...fasce);

  const colore = getComputedStyle(fasce[0]).backgroundColor;
  document.querySelector('meta[name="theme-color"]').content = s.rifiuti?.length ? colore : '#ffffff';
}

function disegnaElenco(s, oggi) {
  $('titolo-elenco').textContent = seraScelta ? 'Le 7 sere dopo' : 'Le prossime 7 sere';
  $('sere').replaceChildren(...prossimeSere(calendario, piuGiorni(s.sera, 1), 7).map(({ sera, rifiuti }) =>
    el('li', {},
      el('div', { class: 'quando' }, el('b', {}, maiuscola(nomeSera(sera, oggi))), giornoMese(sera)),
      el('div', { class: 'cosa' }, ...(rifiuti?.length
        ? rifiuti.map(r => el('span', { 'data-rifiuto': r }, r))
        : [el('span', { class: 'vuoto' }, rifiuti ? 'niente' : `calendario ${piuGiorni(sera, 1).slice(0, 4)}`)])))));
}

function aggiorna() {
  if (!calendario) return;
  const adesso = prova ?? oraDiRoma(new Date());
  const s = seraScelta ? statoDellaSera(calendario, seraScelta) : stato(calendario, adesso);
  // Ridisegna solo quando cambia qualcosa: niente sfarfallii né annunci ripetuti.
  const vista = [adesso.data, seraScelta, s.fase, s.sera, adesso.minuti >= INIZIO_ESPOSIZIONE].join();
  if (vista === ultimaVista) return;
  ultimaVista = vista;
  disegnaPrincipale(s, adesso);
  disegnaElenco(s, adesso.data);
  $('torna').hidden = !seraScelta;
  const campo = $('data');
  campo.value = s.sera < campo.min ? campo.min : s.sera > campo.max ? campo.max : s.sera;
  $('elenco').hidden = $('comandi').hidden = false;
  adattaParole();
}

function scegli(sera) {
  seraScelta = sera || null;
  aggiorna();
  scrollTo(0, 0);
}

async function carica() {
  try {
    const risposta = await fetch('calendar.json');
    if (!risposta.ok) throw new Error(risposta.status);
    calendario = await risposta.json();
  } catch {
    const riprova = el('button', { type: 'button', style: 'margin-top:1.5rem' }, 'Riprova');
    riprova.addEventListener('click', carica);
    $('principale').replaceChildren(el('div', { class: 'fascia' },
      el('h1', { class: 'azione' }, 'Il calendario non si è caricato'),
      el('p', { class: 'dettaglio', style: 'margin-top:1rem' }, 'Controlla la connessione a internet e riprova.'),
      riprova));
    return;
  }
  const date = Object.keys(calendario).sort();
  $('data').min = piuGiorni(date[0], -1);
  $('data').max = piuGiorni(date.at(-1), -1);
  aggiorna();
}

if (parametroProva !== null) {
  $('prova').hidden = false;
  $('prova').textContent = prova
    ? `PROVA: ${dataEstesa(prova.data)} ${prova.data.slice(0, 4)}, ore ${parametroProva.slice(11)}`
    : 'PROVA: data non valida, vedi l’ora vera';
}

$('data').addEventListener('change', e => scegli(e.target.value));
$('data').addEventListener('click', e => {
  // Sui computer il calendario si apre solo dall'iconcina, che qui è invisibile.
  if (matchMedia('(pointer: fine)').matches) try { e.target.showPicker(); } catch { /* resta la tastiera */ }
});
$('torna').addEventListener('click', () => { scegli(null); $('data').focus({ preventScroll: true }); });

// Chi riapre l'app deve vedere sempre stasera, non l'ultima data cercata.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (seraScelta) scegli(null); else aggiorna();
});
setInterval(aggiorna, 15_000);
addEventListener('resize', adattaParole);
document.fonts.ready.then(adattaParole);

carica();
navigator.serviceWorker?.register('sw.js').catch(() => {});
