// Regole del calendario. Le date sono testi "AAAA-MM-GG", le ore minuti dalla mezzanotte di Roma.

export const FINE_ESPOSIZIONE = 5 * 60 + 30;
export const INIZIO_ESPOSIZIONE = 19 * 60 + 30;

const formatoRoma = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function oraDiRoma(istante) {
  const p = Object.fromEntries(formatoRoma.formatToParts(istante).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, minuti: Number(p.hour) * 60 + Number(p.minute) };
}

export function piuGiorni(data, n) {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Ora simulata, es. "2027-01-05T20:00". Restituisce null se non è valida.
export function leggiProva(testo) {
  const m = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)$/.exec(testo ?? '');
  if (!m || Number.isNaN(Date.parse(m[1])) || piuGiorni(m[1], 0) !== m[1]) return null;
  return { data: m[1], minuti: Number(m[2]) * 60 + Number(m[3]) };
}

// rifiuti: lista, vuota se quel giorno non passa nessuno, null se la data è fuori dal calendario.
export function statoDellaSera(calendario, sera) {
  const ritiro = piuGiorni(sera, 1);
  const seguente = Object.keys(calendario).sort().find(d => d > ritiro && calendario[d].length);
  return {
    sera, ritiro,
    rifiuti: calendario[ritiro] ?? null,
    prossimo: seguente
      ? { ritiro: seguente, sera: piuGiorni(seguente, -1), rifiuti: calendario[seguente] }
      : null,
  };
}

export function stato(calendario, { data, minuti }) {
  const ancoraInTempo = minuti < FINE_ESPOSIZIONE;
  return {
    fase: ancoraInTempo ? 'adesso' : 'stasera',
    ...statoDellaSera(calendario, ancoraInTempo ? piuGiorni(data, -1) : data),
  };
}

export function prossimeSere(calendario, dallaSera, quante) {
  return Array.from({ length: quante }, (_, i) => {
    const sera = piuGiorni(dallaSera, i);
    return { sera, rifiuti: calendario[piuGiorni(sera, 1)] ?? null };
  });
}
