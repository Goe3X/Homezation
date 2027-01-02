// Ansicht "Rezepte": eigene Rezepte (mit dem Vorrat vergleichen, Fehlendes auf die
// Liste) und das gemeinsame Kochbuch
import * as db from '../db.js';
import * as formular from './rezeptform.js';
import * as kochmodus from './kochmodus.js';
import { pruefeListe } from './plan.js';
import { $, einbauen, element, versuche } from '../ui.js';
import { abbuchung, anzeige, skaliere } from '../mengen.js';
import { vergleiche, statusText, aufListe, mengenText, packung, tag, portionsWahl } from '../zutaten.js';

// Oberfläche dieser Ansicht
einbauen('rezepte', `
  <div id="r-wahl">
    <button type="button" id="r-eigene">Unsere</button>
    <button type="button" id="r-kochbuch">Kochbuch</button>
  </div>
  <div id="r-filter">
    <button type="button" id="r-veg" aria-pressed="false">Vegetarisch</button>
    <button type="button" id="r-schnell" aria-pressed="false">Bis 30 Min.</button>
  </div>
  <button type="button" id="r-neu" class="leise">+ Neues Rezept</button>
  <div id="r-liste"></div>
  <div id="r-detail" hidden>
    <button type="button" id="r-zurueck" class="leise">‹ Alle Rezepte</button>
    <h2 id="r-titel"></h2>
    <p id="r-merkmale"></p>
    <p id="r-portionen"></p>
    <label id="r-wahl-portionen">Portionen <select id="r-menge"></select></label>
    <h3>Zutaten</h3>
    <div id="r-zutaten"></div>
    <button type="button" id="r-kochen">Kochen</button>
    <button type="button" id="r-auf-liste"></button>
    <button type="button" id="r-gekocht">Gekocht</button>
    <div id="r-pflege">
      <button type="button" id="r-bearbeiten" class="leise">✎ Bearbeiten</button>
      <button type="button" id="r-loeschen" class="leise">Löschen</button>
    </div>
    <button type="button" id="r-ins-buch" class="leise" hidden></button>
    <button type="button" id="r-holen" hidden></button>
    <button type="button" id="r-entfernen" class="leise" hidden>Aus dem Kochbuch entfernen</button>
    <p id="r-ergebnis" role="status"></p>
    <h3>Zubereitung</h3>
    <p id="r-anleitung"></p>
    <p><a id="r-quelle" target="_blank" rel="noopener noreferrer">Zum Originalrezept</a></p>
  </div>
`, `
  <dialog id="r-gekocht-dialog">
    <h2>Vom Vorrat abbuchen</h2>
    <div id="g-liste"></div>
    <p id="g-hinweis"></p>
    <button type="button" id="g-ok">Abbuchen</button>
    <button type="button" id="g-abbrechen" class="leise">Abbrechen</button>
  </dialog>
`);

// Reihenfolge der Überschriften; die Datenbank lässt nur diese Werte zu
const ARTEN = ['Nudeln', 'Fisch', 'Pfanne', 'Eintopf & Curry', 'Aus dem Ofen', 'Süßes & Frühstück'];
const SCHNELL = 30; // Minuten

let haushaltId = null;
let nurVeg = false, nurSchnell = false;
let rezepte = [], zutaten = [], produkte = [], vorrat = [], artikel = [];
let buchRezepte = [], buchZutaten = [], admin = false;
let imBuch = false; // Kochbuch statt eigener Rezepte
let offen = null; // id des angezeigten Rezepts
let plan = [];
let portionen = null; // selbst gewählt für das angezeigte Rezept
let kochtag = null, nachBuchung = null; // gesetzt, wenn aus dem Kochmodus gebucht wird
const auswahl = new Map(); // selbst gesetzte Haken je Zutat

export async function starte(id) {
  haushaltId = id;
}

export function beende() {
  haushaltId = offen = portionen = null;
  imBuch = admin = nurVeg = nurSchnell = false;
  auswahl.clear();
  $('r-gekocht-dialog').close();
  formular.schliesse();
  kochmodus.schliesse();
  $('r-liste').replaceChildren();
  $('r-zutaten').replaceChildren();
  zeigeDetail(false);
}

export async function laden() {
  if (!haushaltId) return;
  [rezepte, zutaten, produkte, vorrat, artikel, buchRezepte, buchZutaten, admin, plan] = await Promise.all([
    db.rezepte.alle(), db.rezepte.zutaten(), db.produkte.alle(), db.vorrat.alle(), db.artikel.alle(),
    db.kochbuch.alle(), db.kochbuch.zutaten(), db.kochbuch.binAdmin(), db.plan.alle(tag()),
  ]);
  zeichne();
}

// Selbst gewählt, sonst wie für heute geplant, sonst wie im Rezept
function portionenFuer(rezeptId) {
  if (rezeptId === offen && portionen) return portionen;
  const heute = plan.find((p) => p.datum === tag() && p.rezept_id === rezeptId);
  return Number(heute?.portionen ?? rezepte.find((r) => r.id === rezeptId)?.portionen) || null;
}

// Zutaten eines Rezepts samt Vergleich mit Vorrat und Einkaufsliste
const pruefeRezept = (rezeptId) => vergleiche(
  skaliere(zutaten.filter((z) => z.rezept_id === rezeptId), portionenFuer(rezeptId),
    rezepte.find((r) => r.id === rezeptId)?.portionen),
  { produkte, vorrat, artikel });

function zeigeDetail(ja) {
  $('r-detail').hidden = !ja;
  $('r-liste').hidden = ja;
  $('r-wahl').hidden = ja;
  $('r-filter').hidden = ja;
  $('r-neu').hidden = ja || imBuch;
}

const gleicherName = (liste, name) => liste.find((r) => r.name.toLowerCase() === name.toLowerCase());

function zeichne() {
  const rezept = (imBuch ? buchRezepte : rezepte).find((r) => r.id === offen);
  zeigeDetail(!!rezept);
  $('r-eigene').setAttribute('aria-pressed', !imBuch);
  $('r-kochbuch').setAttribute('aria-pressed', imBuch);
  if (rezept) return zeichneRezept(rezept);
  offen = null;
  zeichneListe();
}

function zeichneListe() {
  $('r-veg').setAttribute('aria-pressed', nurVeg);
  $('r-schnell').setAttribute('aria-pressed', nurSchnell);
  const alle = imBuch ? buchRezepte : rezepte;
  const passend = alle.filter((r) => (!nurVeg || r.vegetarisch) && (!nurSchnell || (r.dauer && r.dauer <= SCHNELL)));
  // je Kategorie eine Überschrift, Rezepte ohne Kategorie am Ende
  $('r-liste').replaceChildren(...[...ARTEN, null].flatMap((art) => {
    const gruppe = passend.filter((r) => (r.art ?? null) === art);
    return gruppe.length ? [element('h3', art ?? 'Ohne Kategorie'), ...gruppe.map(listenZeile)] : [];
  }));
  if (!passend.length) {
    $('r-liste').append(element('p', alle.length ? 'Kein Rezept passt zum Filter.'
      : imBuch ? 'Das Kochbuch ist noch leer.' : 'Noch keine Rezepte.', 'leer'));
  }
}

function listenZeile(r) {
  let status;
  if (imBuch) status = gleicherName(rezepte, r.name) ? 'bei euch' : '';
  else {
    const anzahl = pruefeRezept(r.id).filter((z) => z.fehlt).length;
    status = anzahl === 0 ? 'alles da' : anzahl === 1 ? '1 fehlt' : `${anzahl} fehlen`;
  }
  const knopf = element('button', '', 'artikel');
  knopf.type = 'button';
  knopf.append(element('span', r.name), element('small', status));
  knopf.onclick = () => oeffne(r.id);
  const div = element('div', '', 'zeile');
  div.append(knopf);
  return div;
}

function oeffne(id, meldung = '') {
  offen = id;
  portionen = null;
  auswahl.clear();
  $('r-ergebnis').textContent = meldung;
  zeichne();
  scrollTo(0, 0);
}

const gewaehlt = (z) => auswahl.get(z.id) ?? (z.fehlt && !z.eintrag);

function zeichneRezept(rezept) {
  $('r-titel').textContent = rezept.name;
  $('r-merkmale').textContent = [rezept.art, rezept.vegetarisch && 'vegetarisch',
    rezept.dauer && `${rezept.dauer} Min.`].filter(Boolean).join(' · ');
  const waehlbar = !imBuch && !!rezept.portionen;
  $('r-portionen').textContent = !waehlbar && rezept.portionen ? `Für ${rezept.portionen} Portionen` : '';
  $('r-wahl-portionen').hidden = !waehlbar;
  if (waehlbar) portionsWahl($('r-menge'), portionenFuer(rezept.id));

  for (const id of ['r-kochen', 'r-auf-liste', 'r-gekocht']) $(id).hidden = imBuch;
  $('r-pflege').hidden = imBuch;
  $('r-ins-buch').hidden = imBuch || !admin;
  $('r-holen').hidden = !imBuch;
  $('r-entfernen').hidden = !imBuch || !admin;
  if (imBuch) zeichneBuchRezept(rezept);
  else zeichneEigenes(rezept);

  const [anleitung, quelle] = (rezept.anleitung ?? '').split('Quelle:');
  $('r-anleitung').textContent = anleitung.trim();
  const url = quelle?.trim();
  $('r-quelle').parentElement.hidden = !url?.startsWith('https://');
  if (url?.startsWith('https://')) $('r-quelle').href = url;
}

function zeichneEigenes(rezept) {
  $('r-ins-buch').textContent = gleicherName(buchRezepte, rezept.name)
    ? 'Im Kochbuch aktualisieren' : 'Ins Kochbuch';
  const liste = pruefeRezept(rezept.id);
  $('r-zutaten').replaceChildren(...liste.map((z) => {
    const haken = element('input');
    haken.type = 'checkbox';
    haken.checked = gewaehlt(z);
    haken.onchange = () => {
      auswahl.set(z.id, haken.checked);
      zeichneKnopf(liste);
    };
    const text = element('span', [mengenText(z), z.produkt.name].filter(Boolean).join(' ')
      + (z.hinweis ? ` (${z.hinweis})` : ''));
    text.append(element('small', statusText(z), z.fehlt && !z.eintrag ? 'fehlt' : ''));
    const label = element('label');
    label.append(haken, text);
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
  zeichneKnopf(liste);
}

function zeichneBuchRezept(rezept) {
  $('r-zutaten').replaceChildren(...buchZutaten.filter((z) => z.rezept_id === rezept.id).map((z) =>
    element('p', [mengenText(z), z.produkt].filter(Boolean).join(' ')
      + (z.hinweis ? ` (${z.hinweis})` : ''), 'zeile')));
  const da = !!gleicherName(rezepte, rezept.name);
  $('r-holen').textContent = da ? 'Schon bei euren Rezepten' : 'Zu unseren Rezepten';
  $('r-holen').disabled = da;
}

function zeichneKnopf(liste) {
  const gewaehlte = liste.filter(gewaehlt);
  const knopf = $('r-auf-liste');
  knopf.textContent = gewaehlte.length
    ? `${gewaehlte.length} auf die Einkaufsliste` : 'Nichts ausgewählt';
  knopf.disabled = !gewaehlte.length;
  knopf.onclick = () => aufDieListe(gewaehlte.map((z) => z.id));
}

async function aufDieListe(ids) {
  $('r-auf-liste').disabled = true; // kein doppeltes Antippen
  let meldung = '';
  const ok = await versuche(async () => {
    await laden();
    const liste = pruefeRezept(offen).filter((z) => ids.includes(z.id));
    meldung = await aufListe(liste, haushaltId);
    for (const z of liste) auswahl.set(z.id, false);
  });
  await versuche(laden);
  if (ok) $('r-ergebnis').textContent = meldung;
}

// Was beim Kochen vom Vorrat abgeht, je Zutat
function verbrauch(rezeptId) {
  const rest = vorrat.map((v) => ({ ...v })); // Kopie, falls ein Artikel zweimal vorkommt
  return pruefeRezept(rezeptId)
    .filter((z) => z.produkt.vorrat_fuehren)
    .map((z) => {
      const posten = abbuchung(z, rest.filter((v) => v.produkt_id === z.produkt.id), packung(z.produkt));
      for (const p of posten) rest.find((v) => v.id === p.id).anzahl = p.rest;
      return { ...z, posten };
    })
    .filter((z) => z.posten.length);
}

const postenText = (z) => z.posten.map((p) => {
  const weg = mengenText(anzeige({ anzahl: p.weg, einheit: p.einheit }));
  const bleibt = p.rest > 0 ? `bleiben ${mengenText(anzeige({ anzahl: p.rest, einheit: p.einheit }))}` : 'dann leer';
  return `−${weg}, ${bleibt}`;
}).join('; ');

async function frageAbbuchen() {
  if (!(await versuche(laden))) return; // mit frischem Vorrat rechnen
  const liste = verbrauch(offen);
  const haken = new Map();
  const knopf = $('g-ok');
  const zaehle = () => { knopf.disabled = ![...haken.values()].some((h) => h.checked); };
  $('g-liste').replaceChildren(...liste.map((z) => {
    const box = element('input');
    box.type = 'checkbox';
    box.checked = true;
    box.onchange = zaehle;
    haken.set(z.id, box);
    const text = element('span', z.produkt.name);
    text.append(element('small', postenText(z)));
    const label = element('label');
    label.append(box, text);
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
  $('g-hinweis').textContent = liste.length
    ? 'Gewürze, EL- und TL-Mengen bleiben unverändert.'
    : 'Hier gibt es nichts abzubuchen: Keine messbare Zutat ist im Vorrat.';
  knopf.hidden = !liste.length;
  zaehle();
  knopf.onclick = () => bucheAb([...haken].filter(([, h]) => h.checked).map(([id]) => id));
  $('r-gekocht-dialog').showModal();
}
$('r-gekocht').onclick = () => {
  kochtag = nachBuchung = null;
  frageAbbuchen();
};
// Aus dem Kochmodus: mit dessen Portionen und Tag abbuchen
kochmodus.beiGekocht(async (id, gewaehltePortionen, datum, danach) => {
  imBuch = false;
  offen = id;
  portionen = gewaehltePortionen;
  kochtag = datum;
  nachBuchung = danach;
  auswahl.clear();
  await frageAbbuchen();
});
$('r-kochen').onclick = () => versuche(() => kochmodus.oeffne(offen, {
  portionen: portionenFuer(offen),
  fertig: async (geaendert) => {
    await versuche(laden);
    if (geaendert && plan.some((p) => p.rezept_id === offen && !p.gekocht_am)) await pruefeListe();
  },
}));

async function bucheAb(ids) {
  $('g-ok').disabled = true; // kein doppeltes Antippen
  let anzahl = 0;
  const ok = await versuche(async () => {
    await laden();
    for (const z of verbrauch(offen).filter((x) => ids.includes(x.id))) {
      for (const p of z.posten) {
        if (p.rest > 0) await db.vorrat.aendern(p.id, { anzahl: p.rest });
        else await db.vorrat.loeschen(p.id);
      }
      anzahl++;
    }
    // im Essensplan für heute als gekocht abhaken
    if (anzahl) await db.plan.gekocht(offen, kochtag ?? tag());
  });
  $('r-gekocht-dialog').close(); // auch bei Fehler, sonst verdeckt er die Meldung
  auswahl.clear();
  if (!ok) return;
  await versuche(laden);
  const meldung = `${anzahl} ${anzahl === 1 ? 'Zutat' : 'Zutaten'} vom Vorrat abgebucht.`;
  $('r-ergebnis').textContent = meldung;
  nachBuchung?.(meldung);
}
$('g-abbrechen').onclick = () => $('r-gekocht-dialog').close();

function wechsle(buch) {
  imBuch = buch;
  offen = null;
  zeichne();
  versuche(laden);
}
$('r-eigene').onclick = () => wechsle(false);
$('r-kochbuch').onclick = () => wechsle(true);

$('r-ins-buch').onclick = async () => {
  const rezept = rezepte.find((r) => r.id === offen);
  const da = gleicherName(buchRezepte, rezept.name);
  if (da && !confirm(`"${rezept.name}" im Kochbuch durch eure Fassung ersetzen?`)) return;
  $('r-ins-buch').disabled = true; // kein doppeltes Antippen
  const ok = await versuche(() => db.kochbuch.aufnehmen(rezept.id));
  $('r-ins-buch').disabled = false;
  await versuche(laden);
  if (ok) $('r-ergebnis').textContent = da ? 'Im Kochbuch aktualisiert.' : 'Ins Kochbuch übernommen.';
};

$('r-holen').onclick = async () => {
  $('r-holen').disabled = true;
  let neu;
  const ok = await versuche(async () => { neu = await db.kochbuch.uebernehmen(offen, haushaltId); });
  if (ok) imBuch = false;
  await versuche(laden);
  if (ok) oeffne(neu, 'Zu euren Rezepten hinzugefügt.');
};

$('r-entfernen').onclick = async () => {
  const rezept = buchRezepte.find((r) => r.id === offen);
  if (!confirm(`"${rezept.name}" aus dem Kochbuch entfernen? Kopien in den Haushalten bleiben.`)) return;
  if (!(await versuche(() => db.kochbuch.loeschen(rezept.id)))) return;
  offen = null;
  await versuche(laden);
};

$('r-neu').onclick = () => oeffneFormular(null);
$('r-bearbeiten').onclick = async () => {
  if (!(await versuche(laden))) return; // den neuesten Stand bearbeiten
  const rezept = rezepte.find((r) => r.id === offen);
  if (rezept) oeffneFormular(rezept);
};

function oeffneFormular(rezept) {
  formular.bearbeite({
    haushalt: haushaltId, rezept, arten: ARTEN,
    zutaten: zutaten.filter((z) => z.rezept_id === rezept?.id)
      .map((z) => ({ ...z, name: produkte.find((p) => p.id === z.produkt_id)?.name })),
    fertig: async (id) => {
      await versuche(laden);
      oeffne(id, 'Gespeichert.');
      // geplant und weniger Zutaten als vorher: passt die Liste noch?
      if (plan.some((p) => p.rezept_id === id && !p.gekocht_am)) await pruefeListe();
    },
  });
}

$('r-loeschen').onclick = async () => {
  if (!(await versuche(laden))) return; // Plan kann sich geändert haben
  const rezept = rezepte.find((r) => r.id === offen);
  if (!rezept) return;
  const tage = plan.filter((p) => p.rezept_id === rezept.id && !p.gekocht_am)
    .map((p) => new Date(p.datum + 'T12:00').toLocaleDateString('de-AT',
      { weekday: 'short', day: 'numeric', month: 'numeric' }));
  const warnung = tage.length ? ` Es ist geplant für ${tage.join(', ')} und verschwindet dort.` : '';
  if (!confirm(`"${rezept.name}" löschen?${warnung}`)) return;
  if (!(await versuche(() => db.rezepte.loeschen(rezept.id)))) return;
  offen = null;
  await versuche(laden);
  if (tage.length) await pruefeListe();
};

$('r-menge').onchange = () => {
  portionen = Number($('r-menge').value);
  auswahl.clear();
  $('r-ergebnis').textContent = '';
  zeichne();
};

$('r-veg').onclick = () => { nurVeg = !nurVeg; zeichne(); };
$('r-schnell').onclick = () => { nurSchnell = !nurSchnell; zeichne(); };

$('r-zurueck').onclick = () => {
  offen = null;
  zeichne();
};
