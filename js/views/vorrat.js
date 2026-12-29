// Ansicht "Vorratskammer"
import * as db from '../db.js';
import { $, einbauen, element, melde, versuche, zahl } from '../ui.js';
import { basis, anzeige } from '../mengen.js';

// Oberfläche dieser Ansicht
einbauen('vorrat', `
  <form id="v-neu" class="erfassen">
    <input id="v-name" class="breit" placeholder="Was ist schon da?" autocomplete="off" list="vorschlaege" required>
    <input id="v-neu-anzahl" placeholder="Menge" inputmode="decimal" autocomplete="off">
    <select id="v-neu-einheit" aria-label="Einheit">
      <option>Stk</option><option>Pkg</option><option>g</option>
      <option>kg</option><option>ml</option><option>l</option>
    </select>
    <button class="breit">In den Vorrat</button>
  </form>
  <div id="v-liste"></div>
`, `
  <dialog id="v-dialog">
    <form id="v-form" class="erfassen">
      <h2 id="v-titel" class="breit"></h2>
      <input id="v-anzahl" inputmode="decimal" aria-label="Menge im Vorrat">
      <select id="v-einheit" aria-label="Einheit">
        <option>Stk</option><option>Pkg</option><option>g</option>
        <option>kg</option><option>ml</option><option>l</option>
      </select>
      <button class="breit">Speichern</button>
      <button type="button" id="v-leer">Aufgebraucht</button>
      <button type="button" id="v-abbrechen" class="leise">Abbrechen</button>
      <button type="button" id="v-nie" class="leise breit">Nicht im Vorrat führen</button>
    </form>
  </dialog>
`);

let haushaltId = null;
let vorrat = [], produkte = [], kategorien = [];
let bearbeitet = null; // Eintrag im Dialog
let abmelden = null;

export async function starte(id) {
  haushaltId = id;
  await laden();
  abmelden = db.vorrat.beobachten(() => versuche(laden));
}

export function beende() {
  abmelden?.();
  abmelden = haushaltId = null;
  $('v-liste').replaceChildren();
  $('v-dialog').close();
}

export async function laden() {
  if (!haushaltId) return;
  [vorrat, produkte, kategorien] = await Promise.all([
    db.vorrat.alle(), db.produkte.alle(), db.kategorien.alle(),
  ]);
  zeichne();
}

const packung = (p) => p.packung_anzahl
  ? { anzahl: Number(p.packung_anzahl), einheit: p.packung_einheit } : null;

function mengenText(eintrag) {
  const m = anzeige(eintrag);
  return `${m.anzahl.toLocaleString('de-AT')} ${m.einheit}`;
}

function zeichne() {
  const liste = $('v-liste');
  liste.replaceChildren();
  if (!vorrat.length) {
    liste.append(element('p', 'Noch nichts im Vorrat. Gekauftes landet automatisch hier.', 'leer'));
  }
  const zeilen = vorrat
    .map((v) => ({ ...v, produkt: produkte.find((p) => p.id === v.produkt_id) }))
    .filter((v) => v.produkt)
    .sort((a, b) => a.produkt.name.localeCompare(b.produkt.name, 'de'));
  for (const k of [...kategorien, { id: null, name: 'Ohne Kategorie' }]) {
    const darin = zeilen.filter((z) => z.produkt.kategorie_id === k.id);
    if (darin.length) liste.append(element('h3', k.name), ...darin.map(zeile));
  }
}

function zeile(v) {
  const div = element('div', '', 'zeile');
  const knopf = element('button', '', 'artikel');
  knopf.type = 'button';
  knopf.append(element('span', v.produkt.name), element('small', mengenText(v)));
  knopf.onclick = () => oeffne(v);
  div.append(knopf);
  return div;
}

function oeffne(v) {
  bearbeitet = v;
  const m = anzeige(v);
  $('v-titel').textContent = v.produkt.name;
  $('v-anzahl').value = String(m.anzahl).replace('.', ',');
  $('v-einheit').value = m.einheit;
  melde('');
  $('v-dialog').showModal();
}

// Legt eine Menge zum Bestand dazu (gleiche Einheit wird addiert)
async function lege(produktId, menge) {
  const da = (await db.vorrat.alle())
    .find((v) => v.produkt_id === produktId && v.einheit === menge.einheit);
  if (da) await db.vorrat.aendern(da.id, { anzahl: Number(da.anzahl) + menge.anzahl });
  else await db.vorrat.neu({ ...menge, produkt_id: produktId, haushalt_id: haushaltId });
}

// Führt eine Änderung aus dem Dialog aus und schließt ihn
async function imDialog(aktion) {
  const ok = await versuche(async () => {
    await aktion();
    await laden();
  });
  if (ok) $('v-dialog').close();
  else alert($('meldung').textContent); // der Dialog verdeckt die Meldung
}

$('v-form').onsubmit = (ev) => {
  ev.preventDefault();
  const anzahl = zahl('v-anzahl');
  if (!anzahl) return alert('Bitte eine Zahl größer als 0 eingeben oder "Aufgebraucht" wählen.');
  const menge = basis(anzahl, $('v-einheit').value, packung(bearbeitet.produkt));
  imDialog(async () => {
    if (menge.einheit === bearbeitet.einheit) return db.vorrat.aendern(bearbeitet.id, menge);
    await lege(bearbeitet.produkt_id, menge);
    await db.vorrat.loeschen(bearbeitet.id);
  });
};
$('v-leer').onclick = () => imDialog(() => db.vorrat.loeschen(bearbeitet.id));
$('v-nie').onclick = () => {
  if (!confirm(`"${bearbeitet.produkt.name}" nicht mehr im Vorrat führen?`)) return;
  imDialog(async () => {
    await db.produkte.aendern(bearbeitet.produkt_id, { vorrat_fuehren: false });
    for (const v of vorrat.filter((x) => x.produkt_id === bearbeitet.produkt_id)) {
      await db.vorrat.loeschen(v.id);
    }
  });
};
$('v-abbrechen').onclick = () => $('v-dialog').close();

// Von Hand erfassen, z. B. was schon zu Hause steht
$('v-neu').onsubmit = async (ev) => {
  ev.preventDefault();
  const name = $('v-name').value.trim();
  const anzahl = zahl('v-neu-anzahl');
  if (!name) return;
  if (!anzahl) return melde('Bitte als Menge eine Zahl eingeben.');
  const ok = await versuche(async () => {
    let p = produkte.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!p) p = await db.produkte.neu({ name, haushalt_id: haushaltId, einheit: $('v-neu-einheit').value });
    else if (!p.vorrat_fuehren) await db.produkte.aendern(p.id, { vorrat_fuehren: true });
    await lege(p.id, basis(anzahl, $('v-neu-einheit').value, packung(p)));
    await laden();
  });
  if (!ok) return;
  $('v-name').value = $('v-neu-anzahl').value = '';
  $('v-name').focus();
};

// Bekannten Artikel erkannt: Einheit vorausfüllen
$('v-name').oninput = () => {
  const p = produkte.find((x) => x.name.toLowerCase() === $('v-name').value.trim().toLowerCase());
  if (p?.einheit) $('v-neu-einheit').value = p.einheit;
};
