// Gemeinsames für Rezepte und Essensplan: Zutaten vergleichen und auf die Liste setzen
import * as db from './db.js';
import { element } from './ui.js';
import { pruefe, addiere, anzeige, summiere, umrechnen, skaliere } from './mengen.js';

export const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();
export const zahlText = (n) => Number(n).toLocaleString('de-AT');
export const mengenText = (m) => (m.anzahl == null ? '' : `${zahlText(m.anzahl)} ${m.einheit ?? ''}`.trim());
export const packung = (p) => p.packung_anzahl
  ? { anzahl: Number(p.packung_anzahl), einheit: p.packung_einheit } : null;

// Ergänzt Zutaten um den Vergleich mit Vorrat und Einkaufsliste
export function vergleiche(liste, { produkte, vorrat, artikel }) {
  return liste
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

export function statusText(z) {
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

// Setzt eine Zutat auf die Liste. false = steht schon dort und ließ sich nicht addieren.
async function setze(z, da, haushaltId, ausPlan) {
  const menge = z.kauf.anzahl == null ? z.kauf : anzeige(z.kauf);
  const werte = { anzahl: menge.anzahl, einheit: menge.anzahl == null ? null : menge.einheit };
  // Herkunft merken, damit ein geänderter Plan die Menge zurücknehmen kann
  const herkunft = ausPlan ? { plan_anzahl: werte.anzahl, aus_plan: true } : {};
  if (!da) {
    await db.artikel.neu({
      ...werte, ...herkunft, name: z.produkt.name, haushalt_id: haushaltId,
      kategorie_id: z.produkt.kategorie_id ?? null, geschaeft_id: z.produkt.geschaeft_id ?? null,
    });
  } else if (da.erledigt_am) {
    await db.artikel.aendern(da.id, {
      ...werte, ...herkunft, menge: null, erledigt_am: null, wagen_geschaeft_id: null,
    });
  } else if (werte.anzahl != null) {
    const summe = da.anzahl == null ? null : addiere(da, werte, da.einheit, packung(z.produkt));
    if (summe == null) return false;
    const dazu = Math.round((summe - Number(da.anzahl)) * 100) / 100;
    const anteil = ausPlan && dazu > 0 ? { plan_anzahl: Number(da.plan_anzahl ?? 0) + dazu } : {};
    await db.artikel.aendern(da.id, { anzahl: summe, ...anteil });
  }
  return true;
}

// Setzt mehrere Zutaten auf die Liste und gibt die Meldung dazu zurück
export async function aufListe(zutaten, haushaltId, { ausPlan = false } = {}) {
  const artikel = await db.artikel.alle(); // frisch, die Liste kann sich geändert haben
  const pruefen = [];
  let gesetzt = 0;
  for (const z of zutaten) {
    const da = artikel.find((a) => gleich(a.name, z.produkt.name));
    if (await setze(z, da, haushaltId, ausPlan)) gesetzt++;
    else pruefen.push(z.produkt.name);
  }
  return `${gesetzt} auf der Einkaufsliste.`
    + (pruefen.length ? ` Schon vorhanden, bitte Menge prüfen: ${pruefen.join(', ')}.` : '');
}

// Heute (oder in n Tagen) als JJJJ-MM-TT in Ortszeit
export function tag(n = 0) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((t) => String(t).padStart(2, '0')).join('-');
}

// Frisch gekauft wird, was am Artikel so markiert ist, sonst gilt die Kategorie
export const istFrisch = (produkt, kategorien) =>
  produkt.frisch ?? kategorien.find((k) => k.id === produkt.kategorie_id)?.frisch ?? false;

// Auswahlfeld für Portionen in halben Schritten
export function portionsWahl(feld, wert) {
  feld.replaceChildren(...Array.from({ length: 24 }, (_, i) => {
    const n = (i + 1) / 2;
    const o = element('option', zahlText(n));
    o.value = n;
    return o;
  }));
  feld.value = Number(wert);
}

// Zutaten mehrerer geplanter Gerichte, auf die geplanten Portionen umgerechnet
// und je Artikel zusammengezählt
export function summen(gerichte, zutaten, produkte, rezepte) {
  const alle = gerichte.flatMap((p) => skaliere(zutaten.filter((z) => z.rezept_id === p.rezept_id),
    p.portionen, rezepte.find((r) => r.id === p.rezept_id)?.portionen));
  return summiere(alle, (id) => {
    const produkt = produkte.find((x) => x.id === id);
    return produkt ? packung(produkt) : null;
  });
}

// Steht der Artikel schon auf der Liste, zählt nur, was darüber hinaus noch fehlt.
// Ergänzt waehlen (vorausgewählt) und text (Stand zur Anzeige).
export function mitListe(z) {
  if (!z.eintrag) return { ...z, waehlen: z.fehlt, text: statusText(z) };
  const da = z.fehlt && z.anzahl != null && z.eintrag.anzahl != null
    ? umrechnen(Number(z.eintrag.anzahl), z.eintrag.einheit, z.kauf.einheit, packung(z.produkt)) : null;
  const rest = da == null ? 0 : Math.round((z.kauf.anzahl - da) * 100) / 100;
  if (rest <= 0) return { ...z, waehlen: false, text: statusText(z) };
  const ganz = ['Stk', 'Pkg'].includes(z.kauf.einheit) ? Math.ceil(rest - 0.001) : rest;
  const kauf = { anzahl: ganz, einheit: z.kauf.einheit };
  return { ...z, kauf, waehlen: true, text: `${statusText(z)}, es fehlen noch ${mengenText(anzeige(kauf))}` };
}

// Zeile mit Haken für eine Zutatenliste
export function hakenZeile(z, angehakt, beiWechsel) {
  const box = element('input');
  box.type = 'checkbox';
  box.checked = angehakt;
  box.onchange = () => beiWechsel(box.checked);
  const menge = z.anzahl == null ? '' : mengenText(anzeige(z));
  const text = element('span', [menge, z.produkt.name].filter(Boolean).join(' '));
  text.append(element('small', z.text, z.waehlen ? 'fehlt' : ''));
  const label = element('label');
  label.append(box, text);
  const div = element('div', '', 'zeile');
  div.append(label);
  return div;
}
