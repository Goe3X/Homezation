// Gemeinsames für Rezepte und Essensplan: Zutaten vergleichen und auf die Liste setzen
import * as db from './db.js';
import { pruefe, addiere, anzeige } from './mengen.js';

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
