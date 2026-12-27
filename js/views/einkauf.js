// Ansicht "Einkaufsliste"
import * as db from '../db.js';
import { $, element, melde, versuche } from '../ui.js';

let haushaltId = null;
let artikel = [], geschaefte = [], kategorien = [];
let abmelden = null;

export async function starte(id) {
  haushaltId = id;
  await laden();
  abmelden = db.artikel.beobachten(() => versuche(laden));
}

export function beende() {
  abmelden?.();
  abmelden = haushaltId = null;
  $('liste').replaceChildren();
  $('chips').replaceChildren();
}

export async function laden() {
  if (!haushaltId) return;
  [artikel, geschaefte, kategorien] = await Promise.all([
    db.artikel.alle(), db.geschaefte.alle(), db.kategorien.alle(),
  ]);
  zeichneAuswahl($('geschaeft'), geschaefte, 'Geschäft');
  zeichneAuswahl($('kategorie'), kategorien, 'Kategorie');
  zeichneListe();
}

function zeichneAuswahl(select, eintraege, titel) {
  const bisher = select.value;
  select.replaceChildren(
    new Option(titel + ' (egal)', ''),
    ...eintraege.map((e) => new Option(e.name, e.id)),
    new Option('+ Neu …', 'neu'),
  );
  if (eintraege.some((e) => e.id === bisher)) select.value = bisher;
}

// Gruppiert nach einem Feld; ohne Zuordnung zuletzt
function gruppiere(zeilen, feld, gruppen, ohne) {
  return [...gruppen, { id: null, name: ohne }]
    .map((g) => [g.name, zeilen.filter((z) => z[feld] === g.id)])
    .filter(([, z]) => z.length);
}

function mengenText(a) {
  if (a.anzahl == null) return a.menge ?? '';
  return `${Number(a.anzahl).toLocaleString('de-AT')} ${a.einheit ?? ''}`.trim();
}

function zeichneListe() {
  const offen = artikel.filter((a) => !a.erledigt_am);
  const liste = $('liste');
  liste.replaceChildren();
  if (!offen.length) liste.append(element('p', 'Alles eingekauft.', 'leer'));

  for (const [geschaeft, imGeschaeft] of gruppiere(offen, 'geschaeft_id', geschaefte, 'Egal wo')) {
    liste.append(element('h2', geschaeft));
    for (const [kategorie, zeilen] of gruppiere(imGeschaeft, 'kategorie_id', kategorien, 'Ohne Kategorie')) {
      liste.append(element('h3', kategorie), ...zeilen.map(zeile));
    }
  }

  const gekauft = artikel
    .filter((a) => a.erledigt_am)
    .sort((a, b) => b.erledigt_am.localeCompare(a.erledigt_am))
    .slice(0, 20);
  $('zuletzt').hidden = !gekauft.length;
  $('chips').replaceChildren(...gekauft.map((a) => {
    const chip = element('button', '+ ' + a.name);
    chip.type = 'button';
    chip.onclick = () => aendere(a.id, { erledigt_am: null });
    return chip;
  }));
}

function zeile(a) {
  const div = element('div', '', 'zeile');
  const label = element('label');
  const haken = element('input');
  haken.type = 'checkbox';
  haken.onchange = () => aendere(a.id, { erledigt_am: new Date().toISOString() });
  label.append(haken, element('span', a.name), element('small', mengenText(a)));

  const weg = element('button', '✕', 'leise');
  weg.type = 'button';
  weg.setAttribute('aria-label', a.name + ' löschen');
  weg.onclick = () => {
    if (!confirm(`"${a.name}" löschen?`)) return;
    versuche(async () => {
      await db.artikel.loeschen(a.id);
      await laden();
    });
  };
  div.append(label, weg);
  return div;
}

function aendere(id, werte) {
  return versuche(async () => {
    await db.artikel.aendern(id, werte);
    await laden();
  });
}

$('neu').onsubmit = async (ev) => {
  ev.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  const eingabe = $('anzahl').value.trim().replace(',', '.');
  const anzahl = eingabe ? Number(eingabe) : null;
  if (eingabe && !(anzahl > 0 && anzahl < 1000000)) return melde('Bitte als Menge eine Zahl eingeben.');

  const werte = {
    anzahl,
    einheit: anzahl ? $('einheit').value : null,
    menge: null,
    geschaeft_id: $('geschaeft').value || null,
    kategorie_id: $('kategorie').value || null,
    erledigt_am: null,
  };
  // Bekannten Artikel wiederverwenden statt doppelt anlegen
  const da = artikel.find((a) => a.name.toLowerCase() === name.toLowerCase());
  const ok = await versuche(async () => {
    if (da) {
      werte.geschaeft_id ??= da.geschaeft_id;
      werte.kategorie_id ??= da.kategorie_id;
      await db.artikel.aendern(da.id, werte);
    } else {
      await db.artikel.neu({ ...werte, name, haushalt_id: haushaltId });
    }
    await laden();
  });
  if (!ok) return;
  $('name').value = $('anzahl').value = '';
  $('einheit').value = 'Stk';
  $('name').focus();
};

async function neuerEintrag(select, tabelle, titel) {
  if (select.value !== 'neu') return;
  select.value = '';
  const name = prompt(titel)?.trim();
  if (!name) return;
  await versuche(async () => {
    const eintrag = await tabelle.neu({ name, haushalt_id: haushaltId });
    await laden();
    select.value = eintrag.id;
  });
}
$('geschaeft').onchange = () => neuerEintrag($('geschaeft'), db.geschaefte, 'Name des Geschäfts');
$('kategorie').onchange = () => neuerEintrag($('kategorie'), db.kategorien, 'Name der Kategorie');
