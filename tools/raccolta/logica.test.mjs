// node --test tools/raccolta/logica.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { oraDiRoma, stato, statoDellaSera, prossimeSere, leggiProva } from '../../raccolta/logica.js';

const cal = JSON.parse(readFileSync(new URL('../../raccolta/calendar.json', import.meta.url)));
const a = testo => stato(cal, leggiProva(testo));

test('5/1/2027 ore 20:00 -> UMIDO', () => {
  const s = a('2027-01-05T20:00');
  assert.deepEqual(s.rifiuti, ['UMIDO']);
  assert.equal(s.fase, 'stasera');
  assert.equal(s.ritiro, '2027-01-06');
});
test('7/1/2027 ore 05:00 -> INDIFFERENZIATO, ancora in tempo', () => {
  const s = a('2027-01-07T05:00');
  assert.deepEqual(s.rifiuti, ['INDIFFERENZIATO']);
  assert.equal(s.fase, 'adesso');
  assert.equal(s.ritiro, '2027-01-07');
});
test('7/1/2027 ore 12:00 -> CARTA', () => {
  assert.deepEqual(a('2027-01-07T12:00').rifiuti, ['CARTA']);
});
test('1/1/2027 ore 12:00 -> niente, prossimo UMIDO martedì sera', () => {
  const s = a('2027-01-01T12:00');
  assert.deepEqual(s.rifiuti, []);
  assert.deepEqual(s.prossimo, { ritiro: '2027-01-06', sera: '2027-01-05', rifiuti: ['UMIDO'] });
});

test('confini: 00:00, 05:29, 05:30, 23:59', () => {
  assert.equal(a('2027-01-07T00:00').ritiro, '2027-01-07');
  assert.equal(a('2027-01-07T05:29').ritiro, '2027-01-07');
  assert.equal(a('2027-01-07T05:30').ritiro, '2027-01-08');
  assert.equal(a('2027-01-07T23:59').ritiro, '2027-01-08');
});
test('di notte senza ritiro oggi, il prossimo può essere quello di stasera', () => {
  const s = a('2027-01-05T03:00');
  assert.deepEqual(s.rifiuti, []);
  assert.equal(s.fase, 'adesso');
  assert.equal(s.prossimo.sera, '2027-01-05');
});
test('fuori dal 2027 non dice "niente": non ha dati', () => {
  assert.equal(a('2026-12-29T20:00').rifiuti, null);
  assert.equal(a('2026-12-29T20:00').prossimo.ritiro, '2027-01-06');
  assert.deepEqual(a('2026-12-31T20:00').rifiuti, []);
  assert.deepEqual(a('2027-12-30T20:00').rifiuti, ['PLASTICA']);
  assert.deepEqual(a('2027-12-31T05:00').rifiuti, ['PLASTICA']);
  assert.equal(a('2027-12-31T12:00').rifiuti, null);
  assert.equal(a('2027-12-31T12:00').prossimo, null);
});
test('ora di Roma da qualsiasi fuso, con ora legale', () => {
  assert.deepEqual(oraDiRoma(new Date('2027-01-05T23:30:00Z')), { data: '2027-01-06', minuti: 30 });
  assert.deepEqual(oraDiRoma(new Date('2027-07-06T22:00:00Z')), { data: '2027-07-07', minuti: 0 });
  assert.deepEqual(oraDiRoma(new Date('2027-03-28T03:30:00Z')), { data: '2027-03-28', minuti: 330 });
  assert.deepEqual(oraDiRoma(new Date('2027-10-31T04:29:00Z')), { data: '2027-10-31', minuti: 329 });
});
test('prossime 7 sere, a cavallo del mese', () => {
  const s = prossimeSere(cal, '2027-02-25', 7);
  assert.deepEqual(s.map(x => x.sera), ['2027-02-25', '2027-02-26', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02', '2027-03-03']);
  assert.deepEqual(s.map(x => x.rifiuti[0] ?? '-'), ['PLASTICA', 'UMIDO', '-', '-', '-', 'UMIDO', 'INDIFFERENZIATO']);
});
test('data scelta = sera in cui esporre', () => {
  assert.deepEqual(statoDellaSera(cal, '2027-03-08').rifiuti, ['VERDE']);
});
test('leggiProva rifiuta testo non valido', () => {
  for (const t of [null, '', 'ciao', '2027-13-01T10:00', '2027-02-30T10:00', '2027-01-01T25:00']) assert.equal(leggiProva(t), null);
});
test('calendar.json: 365 giorni, solo rifiuti previsti', () => {
  assert.equal(Object.keys(cal).length, 365);
  const ok = new Set(['UMIDO', 'INDIFFERENZIATO', 'CARTA', 'PLASTICA', 'VERDE']);
  for (const v of Object.values(cal)) assert.ok(v.every(x => ok.has(x)));
});
