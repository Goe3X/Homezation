// Ansicht "Einkaufsliste"
import * as db from '../db.js';
import { $, element, melde, versuche } from '../ui.js';

let haushaltId = null;
let artikel = [], produkte = [], geschaefte = [], kategorien = [];
let bearbeitet = null; // Artikel im Bearbeiten-Dialog

// Gewähltes Geschäft im Einkaufsmodus ('' = Modus aus), je Gerät gemerkt
const SCHLUESSEL = 'einkauf-bei';
let einkaufBei = '';
try { einkaufBei = localStorage.getItem(SCHLUESSEL) ?? ''; } catch {}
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
  $('bearbeiten').close();
}

export async function laden() {
  if (!haushaltId) return;
  [artikel, produkte, geschaefte, kategorien] = await Promise.all([
    db.artikel.alle(), db.produkte.alle(), db.geschaefte.alle(), db.kategorien.alle(),
  ]);
  $('vorschlaege').replaceChildren(...produkte.map((p) => new Option(p.name)));
  zeichneAuswahl($('geschaeft'), geschaefte, 'Geschäft');
  zeichneAuswahl($('kategorie'), kategorien, 'Kategorie');
  zeichneModus();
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

function zeichneModus() {
  if (!geschaefte.some((g) => g.id === einkaufBei)) einkaufBei = '';
  $('einkauf-bei').replaceChildren(
    new Option('– Liste bearbeiten –', ''),
    ...geschaefte.map((g) => new Option(g.name, g.id)),
  );
  $('einkauf-bei').value = einkaufBei;
  $('app').classList.toggle('einkaufen', !!einkaufBei);
}

$('einkauf-bei').onchange = () => {
  einkaufBei = $('einkauf-bei').value;
  try { localStorage.setItem(SCHLUESSEL, einkaufBei); } catch {}
  zeichneModus();
  zeichneListe();
};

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

// Liest ein Zahlenfeld: null = leer, undefined = ungültig
function zahl(id) {
  const text = $(id).value.trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return n > 0 && n < 1000000 ? n : undefined;
}

const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();

function zeichneListe() {
  const offen = artikel.filter((a) => !a.erledigt_am);
  const liste = $('liste');
  liste.replaceChildren();
  // Im Einkaufsmodus: Artikel des Geschäfts und "Egal wo" in einer Liste
  const sichtbar = einkaufBei
    ? offen.filter((a) => !a.geschaeft_id || a.geschaeft_id === einkaufBei)
    : offen;
  if (!sichtbar.length) liste.append(element('p', 'Alles eingekauft.', 'leer'));

  const abschnitte = einkaufBei
    ? (sichtbar.length ? [[null, sichtbar]] : [])
    : gruppiere(sichtbar, 'geschaeft_id', geschaefte, 'Egal wo');
  for (const [geschaeft, imGeschaeft] of abschnitte) {
    if (geschaeft) liste.append(element('h2', geschaeft));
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
  label.append(haken);
  haken.setAttribute('aria-label', a.name + ' abhaken');

  // Antippen des Namens öffnet ebenfalls das Bearbeiten
  const inhalt = element('button', '', 'artikel');
  inhalt.type = 'button';
  inhalt.append(element('span', a.name), element('small', mengenText(a)));
  inhalt.onclick = () => (einkaufBei ? haken.click() : oeffne(a));

  const stift = element('button', '✎', 'leise');
  stift.type = 'button';
  stift.setAttribute('aria-label', a.name + ' bearbeiten');
  stift.onclick = () => oeffne(a);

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
  div.append(label, inhalt, stift, weg);
  return div;
}

function oeffne(a) {
  bearbeitet = a;
  const p = produkte.find((x) => x.id === a.produkt_id);
  const auswahl = (id, eintraege, wert) => {
    $(id).replaceChildren(new Option('egal', ''), ...eintraege.map((e) => new Option(e.name, e.id)));
    $(id).value = wert ?? '';
  };
  auswahl('b-geschaeft', geschaefte, a.geschaeft_id);
  auswahl('b-kategorie', kategorien, a.kategorie_id);
  $('b-name').value = a.name;
  $('b-anzahl').value = a.anzahl == null ? '' : String(a.anzahl).replace('.', ',');
  $('b-einheit').value = a.einheit ?? p?.einheit ?? 'Stk';
  $('b-packung').value = p?.packung_anzahl == null ? '' : String(p.packung_anzahl).replace('.', ',');
  $('b-packung-einheit').value = p?.packung_einheit ?? 'g';
  melde('');
  $('bearbeiten').showModal();
}

$('b-abbrechen').onclick = () => $('bearbeiten').close();

$('aendern').onsubmit = async (ev) => {
  ev.preventDefault();
  const name = $('b-name').value.trim();
  const anzahl = zahl('b-anzahl');
  const packung = zahl('b-packung');
  // alert statt Meldung, weil der Dialog die Seite verdeckt
  if (!name) return;
  if (anzahl === undefined || packung === undefined) return alert('Bitte eine Zahl eingeben.');
  if (artikel.some((a) => a.id !== bearbeitet.id && gleich(a.name, name))) {
    return alert(`"${name}" gibt es schon.`);
  }
  const ok = await versuche(async () => {
    const neu = await db.artikel.aendern(bearbeitet.id, {
      name,
      anzahl,
      einheit: anzahl ? $('b-einheit').value : null,
      menge: null,
      geschaeft_id: $('b-geschaeft').value || null,
      kategorie_id: $('b-kategorie').value || null,
    });
    await db.produkte.aendern(neu.produkt_id, {
      packung_anzahl: packung,
      packung_einheit: packung ? $('b-packung-einheit').value : null,
    });
    await laden();
  });
  if (ok) $('bearbeiten').close();
  else alert($('meldung').textContent);
};

// Bekannten Artikel erkannt: Einheit, Geschäft und Kategorie vorausfüllen
$('name').oninput = () => {
  const p = produkte.find((x) => gleich(x.name, $('name').value.trim()));
  if (!p) return;
  $('einheit').value = p.einheit ?? 'Stk';
  $('geschaeft').value = p.geschaeft_id ?? '';
  $('kategorie').value = p.kategorie_id ?? '';
};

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
  const anzahl = zahl('anzahl');
  if (anzahl === undefined) return melde('Bitte als Menge eine Zahl eingeben.');

  const werte = {
    anzahl,
    einheit: anzahl ? $('einheit').value : null,
    menge: null,
    geschaeft_id: $('geschaeft').value || null,
    kategorie_id: $('kategorie').value || null,
    erledigt_am: null,
  };
  // Bekannten Artikel wiederverwenden statt doppelt anlegen
  const da = artikel.find((a) => gleich(a.name, name));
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
