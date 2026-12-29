// Ansicht "Rezepte": ansehen, mit dem Vorrat vergleichen, Fehlendes auf die Liste
import * as db from '../db.js';
import { $, element, versuche } from '../ui.js';
import { pruefe, addiere, anzeige } from '../mengen.js';

let haushaltId = null;
let rezepte = [], zutaten = [], produkte = [], vorrat = [], artikel = [];
let offen = null; // id des angezeigten Rezepts
const auswahl = new Map(); // selbst gesetzte Haken je Zutat

export async function starte(id) {
  haushaltId = id;
}

export function beende() {
  haushaltId = offen = null;
  auswahl.clear();
  $('r-liste').replaceChildren();
  $('r-zutaten').replaceChildren();
  zeigeDetail(false);
}

export async function laden() {
  if (!haushaltId) return;
  [rezepte, zutaten, produkte, vorrat, artikel] = await Promise.all([
    db.rezepte.alle(), db.rezepte.zutaten(), db.produkte.alle(), db.vorrat.alle(), db.artikel.alle(),
  ]);
  zeichne();
}

const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();
const zahlText = (n) => Number(n).toLocaleString('de-AT');
const mengenText = (m) => (m.anzahl == null ? '' : `${zahlText(m.anzahl)} ${m.einheit ?? ''}`.trim());
const packung = (p) => p.packung_anzahl
  ? { anzahl: Number(p.packung_anzahl), einheit: p.packung_einheit } : null;

// Zutaten eines Rezepts samt Vergleich mit Vorrat und Einkaufsliste
function pruefeRezept(rezeptId) {
  return zutaten
    .filter((z) => z.rezept_id === rezeptId)
    .map((z) => {
      const produkt = produkte.find((p) => p.id === z.produkt_id);
      if (!produkt) return null;
      const ergebnis = produkt.vorrat_fuehren
        ? pruefe(z, vorrat.filter((v) => v.produkt_id === produkt.id), packung(produkt))
        : { ...pruefe(z, [], packung(produkt)), status: 'ohne' };
      const eintrag = artikel.find((a) => !a.erledigt_am && gleich(a.name, produkt.name));
      const nachGeschmack = z.anzahl == null && /nach Geschmack/.test(z.hinweis ?? '');
      const fehlt = ['fehlt', 'wenig'].includes(ergebnis.status);
      return { ...z, ...ergebnis, produkt, eintrag, fehlt: fehlt && !nachGeschmack, nachGeschmack };
    })
    .filter(Boolean);
}

function zeigeDetail(ja) {
  $('r-detail').hidden = !ja;
  $('r-liste').hidden = ja;
}

function zeichne() {
  const rezept = rezepte.find((r) => r.id === offen);
  zeigeDetail(!!rezept);
  if (rezept) return zeichneRezept(rezept);
  offen = null;
  $('r-liste').replaceChildren(...rezepte.map((r) => {
    const anzahl = pruefeRezept(r.id).filter((z) => z.fehlt).length;
    const knopf = element('button', '', 'artikel');
    knopf.type = 'button';
    knopf.append(element('span', r.name), element('small',
      anzahl === 0 ? 'alles da' : anzahl === 1 ? '1 fehlt' : `${anzahl} fehlen`));
    knopf.onclick = () => {
      offen = r.id;
      auswahl.clear();
      $('r-ergebnis').textContent = '';
      zeichne();
      scrollTo(0, 0);
    };
    const div = element('div', '', 'zeile');
    div.append(knopf);
    return div;
  }));
  if (!rezepte.length) $('r-liste').append(element('p', 'Noch keine Rezepte.', 'leer'));
}

const gewaehlt = (z) => auswahl.get(z.id) ?? (z.fehlt && !z.eintrag);

function statusText(z) {
  if (z.eintrag) {
    const menge = mengenText(z.eintrag);
    return 'steht auf der Liste' + (menge ? `: ${menge}` : '');
  }
  if (z.status === 'da') return 'im Vorrat';
  if (z.status === 'wenig') return `zu wenig, es fehlen ${mengenText(anzeige(z.kauf))}`;
  if (z.status === 'pruefen') return 'im Vorrat, Menge prüfen';
  if (z.status === 'ohne') return 'wird nicht im Vorrat geführt';
  return z.nachGeschmack ? 'nicht im Vorrat' : 'fehlt';
}

function zeichneRezept(rezept) {
  $('r-titel').textContent = rezept.name;
  $('r-portionen').textContent = rezept.portionen ? `Für ${rezept.portionen} Portionen` : '';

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

  const [anleitung, quelle] = (rezept.anleitung ?? '').split('Quelle:');
  $('r-anleitung').textContent = anleitung.trim();
  const url = quelle?.trim();
  $('r-quelle').parentElement.hidden = !url?.startsWith('https://');
  if (url?.startsWith('https://')) $('r-quelle').href = url;
}

function zeichneKnopf(liste) {
  const gewaehlte = liste.filter(gewaehlt);
  const knopf = $('r-auf-liste');
  knopf.textContent = gewaehlte.length
    ? `${gewaehlte.length} auf die Einkaufsliste` : 'Nichts ausgewählt';
  knopf.disabled = !gewaehlte.length;
  knopf.onclick = () => aufDieListe(gewaehlte.map((z) => z.id));
}

// Setzt eine Zutat auf die Liste. false = steht schon dort und ließ sich nicht addieren.
async function setze(z, da) {
  const menge = z.kauf.anzahl == null ? z.kauf : anzeige(z.kauf);
  const werte = { anzahl: menge.anzahl, einheit: menge.anzahl == null ? null : menge.einheit };
  if (!da) {
    await db.artikel.neu({
      ...werte, name: z.produkt.name, haushalt_id: haushaltId,
      kategorie_id: z.produkt.kategorie_id ?? null, geschaeft_id: z.produkt.geschaeft_id ?? null,
    });
  } else if (da.erledigt_am) {
    await db.artikel.aendern(da.id, { ...werte, menge: null, erledigt_am: null, wagen_geschaeft_id: null });
  } else if (werte.anzahl != null) {
    const summe = da.anzahl == null ? null : addiere(da, werte, da.einheit, packung(z.produkt));
    if (summe == null) return false;
    await db.artikel.aendern(da.id, { anzahl: summe });
  }
  return true;
}

async function aufDieListe(ids) {
  $('r-auf-liste').disabled = true; // kein doppeltes Antippen
  const pruefen = [];
  let gesetzt = 0;
  const ok = await versuche(async () => {
    await laden(); // frisch, die Liste kann sich inzwischen geändert haben
    const liste = pruefeRezept(offen).filter((z) => ids.includes(z.id));
    for (const z of liste) {
      const da = artikel.find((a) => gleich(a.name, z.produkt.name));
      if (await setze(z, da)) gesetzt++;
      else pruefen.push(z.produkt.name);
      auswahl.set(z.id, false);
    }
  });
  await versuche(laden);
  if (!ok) return;
  $('r-ergebnis').textContent = `${gesetzt} auf der Einkaufsliste.`
    + (pruefen.length ? ` Schon vorhanden, bitte Menge prüfen: ${pruefen.join(', ')}.` : '');
}

$('r-zurueck').onclick = () => {
  offen = null;
  zeichne();
};
