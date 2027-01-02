// "Nächste Tage": je Tag, was wo zu besorgen ist (nur zum Ansehen)
import { $, element } from '../ui.js';
import { anzeige } from '../mengen.js';
import { vergleiche, summen, istFrisch, mengenText, tag } from '../zutaten.js';

const ANZAHL = 7; // Tage ab heute

$('dialoge').insertAdjacentHTML('beforeend', `
  <dialog id="tage">
    <h2>Nächste Tage</h2>
    <p class="leer">Frisches je Tag. Was schon für einen früheren Tag gebraucht wird, zählt nicht doppelt.</p>
    <div id="t-liste"></div>
    <button type="button" id="t-zu">Schließen</button>
  </dialog>
`);
$('t-zu').onclick = () => $('tage').close();

export const schliesse = () => $('tage').close();

// Frisches, das bis einschließlich dieser Gerichte fehlt, je Artikel und Einheit
function fehlt(gerichte, daten) {
  const { zutaten, produkte, rezepte, vorrat, artikel, kategorien } = daten;
  return vergleiche(summen(gerichte, zutaten, produkte, rezepte), { produkte, vorrat, artikel })
    .filter((z) => istFrisch(z.produkt, kategorien) && !z.nachGeschmack && (z.fehlt || z.status === 'pruefen'));
}

// Je Tag ab heute: die Gerichte, für die dann eingekauft wird, und was neu dazukommt
function berechne(daten) {
  const offen = daten.plan.filter((p) => p.rezept_id && !p.gekocht_am && p.datum >= tag());
  let bisher = new Map(), gerichte = [];
  return [...Array(ANZAHL).keys()].map((i) => {
    const datum = tag(i);
    // mit "am Tag davor" gehört heute auch das Gericht von morgen dazu
    const fuer = offen.filter((p) => (daten.vortag
      ? p.datum === tag(i + 1) || (i === 0 && p.datum === datum) : p.datum === datum));
    gerichte = [...gerichte, ...fuer];
    const stand = fehlt(gerichte, daten);
    const neu = stand.map((z) => {
      const alt = bisher.get(z.id);
      if (z.kauf.anzahl == null || z.status === 'pruefen') return alt ? null : z;
      const anzahl = Math.round((z.kauf.anzahl - (alt?.kauf.anzahl ?? 0)) * 100) / 100;
      return anzahl > 0 ? { ...z, kauf: { ...z.kauf, anzahl } } : null;
    }).filter(Boolean);
    bisher = new Map(stand.map((z) => [z.id, z]));
    return { datum, i, fuer, neu };
  });
}

// Zeilen nach Geschäft gruppiert; ohne Geschäft zuletzt
function nachGeschaeft(zeilen, geschaefte) {
  return [...geschaefte, { id: null, name: 'Egal wo' }]
    .map((g) => [g.name, zeilen.filter((z) => z.geschaeft === g.id)])
    .filter(([, z]) => z.length);
}

export function zeige(daten) {
  const { geschaefte, artikel, rezepte, produkte, kategorien, einkaufstag } = daten;
  const kurz = (datum) => new Date(datum + 'T12:00').toLocaleDateString('de-AT',
    { weekday: 'short', day: 'numeric', month: 'numeric' });
  const bloecke = berechne(daten).map(({ datum, i, fuer, neu }) => {
    const wochen = einkaufstag != null && new Date(datum + 'T12:00').getDay() === einkaufstag;
    // beim Wocheneinkauf: wie viel Haltbares je Geschäft auf der Liste steht
    const haltbar = wochen ? artikel.filter((a) => {
      const p = produkte.find((x) => x.id === a.produkt_id);
      return !a.erledigt_am && !(p && istFrisch(p, kategorien));
    }).map((a) => ({ geschaeft: a.geschaeft_id ?? null })) : [];
    const zeilen = neu.map((z) => {
      const menge = z.status === 'pruefen' || z.kauf.anzahl == null ? '' : mengenText(anzeige(z.kauf));
      return {
        geschaeft: (z.eintrag ? z.eintrag.geschaeft_id : z.produkt.geschaeft_id) ?? null,
        text: [menge, z.produkt.name].filter(Boolean).join(' '),
        stand: z.status === 'pruefen' ? 'Vorrat prüfen' : z.eintrag ? 'steht auf der Liste' : 'noch nicht auf der Liste',
      };
    });
    if (!fuer.length && !zeilen.length && !wochen) return null;

    const block = element('section');
    block.append(element('h3', i === 0 ? 'Heute' : i === 1 ? 'Morgen' : kurz(datum)));
    if (fuer.length) {
      block.append(element('p', 'Für: ' + fuer.map((p) => rezepte.find((r) => r.id === p.rezept_id)?.name)
        .filter(Boolean).join(', '), 't-fuer'));
    }
    if (wochen) {
      const teile = nachGeschaeft(haltbar, geschaefte).map(([name, z]) => `${name} ${z.length}`);
      block.append(element('p', 'Wocheneinkauf: ' + (teile.length
        ? `${teile.join(', ')} (Artikel auf der Liste)` : 'nichts auf der Liste'), 't-woche'));
    }
    for (const [name, imGeschaeft] of nachGeschaeft(zeilen, geschaefte)) {
      block.append(element('h4', name), ...imGeschaeft.map((z) => {
        const div = element('div', z.text, 't-zeile');
        div.append(element('small', z.stand));
        return div;
      }));
    }
    if (fuer.length && !zeilen.length) block.append(element('p', 'Nichts Frisches zu besorgen.', 'leer'));
    return block;
  }).filter(Boolean);
  $('t-liste').replaceChildren(...(bloecke.length ? bloecke
    : [element('p', 'Für die nächsten Tage ist nichts geplant.', 'leer')]));
  $('tage').showModal();
  $('tage').scrollTop = 0;
}
