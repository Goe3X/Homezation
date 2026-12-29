// Ansicht "Essensplan": je Tag ein Gericht, Fehlendes für die Woche auf die Liste
import * as db from '../db.js';
import { $, einbauen, element, versuche } from '../ui.js';
import { summiere, umrechnen, anzeige, ruecknahme } from '../mengen.js';
import { vergleiche, statusText, aufListe, mengenText, packung, tag } from '../zutaten.js';

// Oberfläche dieser Ansicht
einbauen('plan', `
  <div id="p-kopf">
    <button type="button" id="p-frueher" class="leise" aria-label="Frühere Woche">‹</button>
    <strong id="p-zeitraum"></strong>
    <button type="button" id="p-spaeter" class="leise" aria-label="Nächste Woche">›</button>
  </div>
  <div id="p-tage"></div>
  <button type="button" id="p-einkauf">Fehlendes auf die Einkaufsliste</button>
  <p id="p-ergebnis" role="status"></p>
`, `
  <dialog id="p-dialog">
    <h2>Für diese Woche</h2>
    <div id="p-zutaten"></div>
    <p id="p-hinweis"></p>
    <button type="button" id="p-ok"></button>
    <button type="button" id="p-abbrechen" class="leise">Abbrechen</button>
  </dialog>
  <dialog id="p-weg">
    <h2>Von der Liste nehmen?</h2>
    <div id="w-liste"></div>
    <button type="button" id="w-ok">Von der Liste nehmen</button>
    <button type="button" id="w-nein" class="leise">Alles lassen</button>
  </dialog>
`);

let haushaltId = null, abmelden = null;
let plan = [], rezepte = [], zutaten = [], produkte = [], vorrat = [], artikel = [];
let woche = 0; // 0 = laufende Woche
let einkaufstag = null; // Wochentag, an dem die Planwoche beginnt (null = heute)

export async function starte(id) {
  haushaltId = id;
  abmelden = db.plan.beobachten(() => versuche(laden));
}

export function beende() {
  abmelden?.();
  abmelden = haushaltId = null;
  woche = 0;
  $('p-dialog').close();
  $('p-weg').close();
  $('p-tage').replaceChildren();
  $('p-ergebnis').textContent = '';
}

export async function laden() {
  if (!haushaltId) return;
  ({ einkaufstag = null } = await db.einstellungen.laden());
  [plan, rezepte, zutaten, produkte, vorrat, artikel] = await Promise.all([
    db.plan.alle(tag(beginn())), db.rezepte.alle(), db.rezepte.zutaten(),
    db.produkte.alle(), db.vorrat.alle(), db.artikel.alle(),
  ]);
  zeichne();
}

// Abstand in Tagen vom heutigen zum letzten Einkaufstag (0 oder negativ)
const beginn = () => (einkaufstag == null ? 0 : -((new Date().getDay() - einkaufstag + 7) % 7));
const tage = () => [...Array(7).keys()].map((i) => tag(beginn() + woche * 7 + i));
const datumText = (datum, optionen) => new Date(datum + 'T12:00').toLocaleDateString('de-AT', optionen);

// Gerichte, die am besten zum Vorrat passen, zuerst
function vorschlaege() {
  return rezepte
    .map((r) => ({
      ...r,
      fehlen: vergleiche(zutaten.filter((z) => z.rezept_id === r.id), { produkte, vorrat, artikel })
        .filter((z) => z.fehlt).length,
    }))
    .sort((a, b) => a.fehlen - b.fehlen || a.name.localeCompare(b.name, 'de'));
}

function zeichne() {
  const woche7 = tage();
  const kurz = { day: 'numeric', month: 'numeric' };
  $('p-zeitraum').textContent = `${datumText(woche7[0], kurz)} – ${datumText(woche7[6], kurz)}`;
  $('p-frueher').disabled = woche === 0;

  const auswahl = vorschlaege();
  $('p-tage').replaceChildren(...woche7.map((datum) => {
    const eintrag = plan.find((p) => p.datum === datum);
    const feld = element('select');
    const option = (wert, text) => {
      const o = element('option', text);
      o.value = wert;
      feld.append(o);
    };
    option('', '–');
    if (eintrag?.notiz) option('notiz', eintrag.notiz);
    option('eigen', 'Eigener Eintrag …');
    for (const r of auswahl) {
      const stand = r.fehlen === 0 ? 'alles da' : r.fehlen === 1 ? '1 fehlt' : `${r.fehlen} fehlen`;
      // beim gewählten Gericht nur den Namen, sonst wird die Zeile abgeschnitten
      option(r.id, r.id === eintrag?.rezept_id ? r.name : `${r.name} · ${stand}`);
    }
    feld.value = eintrag ? (eintrag.rezept_id ?? 'notiz') : '';
    feld.onchange = () => waehle(datum, feld.value, eintrag);

    const name = element('span', datum === tag() ? 'Heute' : datumText(datum, { weekday: 'short', ...kurz }));
    if (eintrag?.gekocht_am) name.append(element('small', '✓ gekocht'));
    const label = element('label');
    label.append(name, feld);
    feld.setAttribute('aria-label', datumText(datum, { weekday: 'long', ...kurz }));
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
}

async function waehle(datum, wert, bisher) {
  $('p-ergebnis').textContent = '';
  let werte = null;
  if (wert === 'eigen') {
    const text = prompt('Was gibt es? (z. B. Reste, Auswärts)', bisher?.notiz ?? '')?.trim();
    if (!text) return zeichne();
    werte = { rezept_id: null, notiz: text };
  } else if (wert === 'notiz') return;
  else if (wert) werte = { rezept_id: wert, notiz: null };

  const ok = await versuche(() => werte
    ? db.plan.setze({ ...werte, haushalt_id: haushaltId, datum, gekocht_am: null })
    : db.plan.loeschen(haushaltId, datum));
  await versuche(laden);
  // Gericht getauscht oder entfernt: passt die Liste noch?
  if (ok && bisher?.rezept_id && bisher.rezept_id !== werte?.rezept_id) frageRuecknahme();
}

// Zutaten aller Gerichte, die ab heute noch zu kochen sind
function summen(gerichte) {
  const alle = gerichte.flatMap((p) => zutaten.filter((z) => z.rezept_id === p.rezept_id));
  return summiere(alle, (id) => {
    const produkt = produkte.find((x) => x.id === id);
    return produkt ? packung(produkt) : null;
  });
}
const zuKochen = () => plan.filter((p) => p.rezept_id && !p.gekocht_am && p.datum >= tag());

// Was der Plan auf die Liste gesetzt hat und jetzt nicht mehr braucht
function ueberzaehlig() {
  const bedarf = vergleiche(summen(zuKochen()), { produkte, vorrat, artikel: [] })
    .filter((z) => z.status !== 'da');
  return artikel
    .filter((a) => !a.erledigt_am && !a.wagen_geschaeft_id && (a.aus_plan || a.plan_anzahl != null))
    .map((a) => {
      const produkt = produkte.find((p) => p.id === a.produkt_id);
      if (!produkt) return null;
      const kauf = bedarf.filter((z) => z.produkt_id === produkt.id).map((z) => z.kauf);
      const aenderung = ruecknahme(a, kauf, packung(produkt));
      return aenderung && { a, aenderung };
    })
    .filter(Boolean);
}

function frageRuecknahme() {
  const liste = ueberzaehlig();
  if (!liste.length) return;
  const haken = new Map();
  const knopf = $('w-ok');
  const zaehle = () => { knopf.disabled = ![...haken.values()].some((h) => h.checked); };
  $('w-liste').replaceChildren(...liste.map(({ a, aenderung }) => {
    const box = element('input');
    box.type = 'checkbox';
    box.checked = true;
    box.onchange = zaehle;
    haken.set(a.id, box);
    const menge = (n) => mengenText({ anzahl: n, einheit: a.einheit });
    const text = element('span', a.name);
    text.append(element('small', aenderung.loeschen ? 'wird entfernt'
      : `−${menge(Math.round((a.anzahl - aenderung.anzahl) * 100) / 100)}, bleiben ${menge(aenderung.anzahl)}`));
    const label = element('label');
    label.append(box, text);
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
  zaehle();
  knopf.onclick = () => nimmZurueck([...haken].filter(([, h]) => h.checked).map(([id]) => id));
  $('p-weg').showModal();
}

async function nimmZurueck(ids) {
  $('w-ok').disabled = true; // kein doppeltes Antippen
  let anzahl = 0;
  const ok = await versuche(async () => {
    await laden(); // frisch rechnen
    for (const { a, aenderung } of ueberzaehlig().filter((x) => ids.includes(x.a.id))) {
      if (aenderung.loeschen) await db.artikel.loeschen(a.id);
      else await db.artikel.aendern(a.id, aenderung);
      anzahl++;
    }
  });
  $('p-weg').close();
  await versuche(laden);
  if (ok) $('p-ergebnis').textContent = `${anzahl} auf der Einkaufsliste angepasst.`;
}
$('w-nein').onclick = () => $('p-weg').close();

// Steht der Artikel schon auf der Liste, zählt nur, was darüber hinaus noch fehlt
function mitListe(z) {
  if (!z.eintrag) return { ...z, waehlen: z.fehlt, text: statusText(z) };
  const da = z.fehlt && z.anzahl != null && z.eintrag.anzahl != null
    ? umrechnen(Number(z.eintrag.anzahl), z.eintrag.einheit, z.kauf.einheit, packung(z.produkt)) : null;
  const rest = da == null ? 0 : Math.round((z.kauf.anzahl - da) * 100) / 100;
  if (rest <= 0) return { ...z, waehlen: false, text: statusText(z) };
  const ganz = ['Stk', 'Pkg'].includes(z.kauf.einheit) ? Math.ceil(rest - 0.001) : rest;
  const kauf = { anzahl: ganz, einheit: z.kauf.einheit };
  return { ...z, kauf, waehlen: true, text: `${statusText(z)}, es fehlen noch ${mengenText(anzeige(kauf))}` };
}

// Alle Zutaten der geplanten, noch nicht gekochten Gerichte der Woche
function bedarf() {
  const woche7 = tage();
  const gerichte = zuKochen().filter((p) => woche7.includes(p.datum));
  return { gerichte: gerichte.length, liste: vergleiche(summen(gerichte), { produkte, vorrat, artikel }).map(mitListe) };
}

$('p-einkauf').onclick = async () => {
  $('p-ergebnis').textContent = '';
  if (!(await versuche(laden))) return; // mit frischem Vorrat rechnen
  const { gerichte, liste } = bedarf();
  // Vorrätiges und Gewürze nach Geschmack braucht man nicht zu sehen
  const offen = liste.filter((z) => !z.nachGeschmack && (z.fehlt || z.status === 'pruefen'));
  const haken = new Map();
  const knopf = $('p-ok');
  const zaehle = () => {
    const n = [...haken.values()].filter((h) => h.checked).length;
    knopf.textContent = n ? `${n} auf die Einkaufsliste` : 'Nichts ausgewählt';
    knopf.disabled = !n;
  };
  $('p-zutaten').replaceChildren(...offen.map((z) => {
    const box = element('input');
    box.type = 'checkbox';
    box.checked = z.waehlen;
    box.onchange = zaehle;
    haken.set(z.id, box);
    const menge = z.anzahl == null ? '' : mengenText(anzeige(z));
    const text = element('span', [menge, z.produkt.name].filter(Boolean).join(' '));
    text.append(element('small', z.text, z.waehlen ? 'fehlt' : ''));
    const label = element('label');
    label.append(box, text);
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
  $('p-hinweis').textContent = !gerichte ? 'Für diese Woche ist noch kein Rezept geplant.'
    : !offen.length ? 'Alles für diese Woche ist da.' : '';
  knopf.hidden = !offen.length;
  zaehle();
  knopf.onclick = () => uebernehme([...haken].filter(([, h]) => h.checked).map(([id]) => id));
  $('p-dialog').showModal();
};

async function uebernehme(ids) {
  $('p-ok').disabled = true; // kein doppeltes Antippen
  let meldung = '';
  const ok = await versuche(async () => {
    await laden();
    meldung = await aufListe(bedarf().liste.filter((z) => ids.includes(z.id)), haushaltId, { ausPlan: true });
  });
  $('p-dialog').close(); // auch bei Fehler, sonst verdeckt er die Meldung
  await versuche(laden);
  if (ok) $('p-ergebnis').textContent = meldung;
}
$('p-abbrechen').onclick = () => $('p-dialog').close();

$('p-frueher').onclick = () => { woche--; $('p-ergebnis').textContent = ''; zeichne(); };
$('p-spaeter').onclick = () => { woche++; $('p-ergebnis').textContent = ''; zeichne(); };
