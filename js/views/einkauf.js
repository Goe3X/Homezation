// Ansicht "Einkaufsliste"
import * as db from '../db.js';
import * as tage from './tage.js';
import { $, einbauen, element, melde, versuche, zahl } from '../ui.js';
import { ergaenze, addiere, anzeige } from '../mengen.js';
import { istFrisch, vergleiche, summen, mitListe, aufListe, hakenZeile, tag } from '../zutaten.js';

// Oberfläche dieser Ansicht
einbauen('einkauf', `
  <div id="modus">
    <label for="einkauf-bei">Einkaufen bei</label>
    <select id="einkauf-bei"></select>
  </div>
  <button type="button" id="naechste" class="leise">Nächste Tage ›</button>

  <form id="neu">
    <input id="name" placeholder="Was brauchen wir?" autocomplete="off" list="vorschlaege" required>
    <input id="anzahl" placeholder="Menge" inputmode="decimal" autocomplete="off">
    <select id="einheit" aria-label="Einheit">
      <option>Stk</option><option>Pkg</option><option>g</option>
      <option>kg</option><option>ml</option><option>l</option>
    </select>
    <select id="geschaeft" aria-label="Geschäft"></select>
    <select id="kategorie" aria-label="Kategorie"></select>
    <button>Hinzufügen</button>
  </form>

  <div id="frisch" hidden>
    <h2 id="frisch-titel"></h2>
    <div id="frisch-liste"></div>
    <button type="button" id="frisch-ok"></button>
  </div>

  <div id="liste"></div>

  <div id="wagen" hidden>
    <h2 id="wagen-titel">Einkaufswagen</h2>
    <div id="wagen-liste"></div>
    <button type="button" id="bezahlt">Bezahlt</button>
  </div>

  <div id="zuletzt" hidden>
    <h2>Zuletzt gekauft</h2>
    <div id="chips"></div>
  </div>
`, `
  <dialog id="bearbeiten">
    <form id="aendern">
      <h2>Artikel bearbeiten</h2>
      <label class="breit">Name <input id="b-name" required></label>
      <label>Menge <input id="b-anzahl" inputmode="decimal"></label>
      <label>Einheit
        <select id="b-einheit">
          <option>Stk</option><option>Pkg</option><option>g</option>
          <option>kg</option><option>ml</option><option>l</option>
        </select>
      </label>
      <label>Geschäft <select id="b-geschaeft"></select></label>
      <label>Kategorie <select id="b-kategorie"></select></label>
      <label>Eine Packung hat <input id="b-packung" inputmode="decimal" placeholder="z. B. 500"></label>
      <label>Einheit
        <select id="b-packung-einheit">
          <option>g</option><option>kg</option><option>ml</option><option>l</option><option>Stk</option>
        </select>
      </label>
      <label class="breit haken"><input id="b-frisch" type="checkbox"> Frisch kaufen</label>
      <button type="button" id="b-abbrechen" class="leise">Abbrechen</button>
      <button>Speichern</button>
    </form>
  </dialog>
  <dialog id="doppelt">
    <form id="doppelt-form">
      <h2>Schon vorhanden</h2>
      <p id="d-text" class="breit"></p>
      <p>Bisher: <strong id="d-alt"></strong></p>
      <p>Neu: <strong id="d-neu"></strong></p>
      <label id="d-einheit-feld" class="breit">Welche Einheit? <select id="d-einheit"></select></label>
      <label id="d-frage-feld" class="breit"><span id="d-frage"></span> <input id="d-wert" inputmode="decimal" autocomplete="off"></label>
      <label id="d-geschaeft-feld" class="breit">Welches Geschäft? <select id="d-geschaeft"></select></label>
      <p id="d-summe" class="breit" aria-live="polite"></p>
      <button class="breit" id="d-plus">Hinzufügen</button>
      <button type="button" id="d-ersetzen">Ersetzen</button>
      <button type="button" id="d-abbrechen" class="leise">Abbrechen</button>
    </form>
  </dialog>
`);

let haushaltId = null;
let artikel = [], produkte = [], geschaefte = [], kategorien = [];
let bearbeitet = null; // Artikel im Bearbeiten-Dialog
let frisch = { gerichte: [], zutaten: [], vorrat: [], vortag: false };
let uebersicht = null; // Daten für "Nächste Tage"
const frischWahl = new Map(); // selbst gesetzte Haken im Kasten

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
  $('wagen').hidden = true;
  $('frisch').hidden = true;
  frischWahl.clear();
  uebersicht = null;
  tage.schliesse();
  $('bearbeiten').close();
  $('doppelt').close();
}

export async function laden() {
  if (!haushaltId) return;
  let einstellungen, plan, rezeptZutaten, vorrat, rezepte;
  [artikel, produkte, geschaefte, kategorien, einstellungen, plan, rezeptZutaten, vorrat, rezepte] = await Promise.all([
    db.artikel.alle(), db.produkte.alle(), db.geschaefte.alle(), db.kategorien.alle(),
    db.einstellungen.laden(), db.plan.alle(tag()), db.rezepte.zutaten(), db.vorrat.alle(), db.rezepte.alle(),
  ]);
  const vortag = !!einstellungen.frisch_vortag;
  // am Kochtag zählen die Gerichte von heute, am Vortag auch die von morgen
  const bis = tag(vortag ? 1 : 0);
  frisch = {
    gerichte: plan.filter((p) => p.rezept_id && !p.gekocht_am && p.datum <= bis),
    zutaten: rezeptZutaten, vorrat, vortag, rezepte,
  };
  uebersicht = {
    plan, zutaten: rezeptZutaten, rezepte, produkte, vorrat, artikel, geschaefte, kategorien,
    vortag, einkaufstag: einstellungen.einkaufstag ?? null,
  };
  $('vorschlaege').replaceChildren(...produkte.map((p) => new Option(p.name)));
  zeichneAuswahl($('geschaeft'), geschaefte, 'Geschäft');
  zeichneAuswahl($('kategorie'), kategorien, 'Kategorie');
  zeichneModus();
  zeichneFrisch();
  zeichneListe();
}

// Was zu den heutigen (bzw. morgigen) Gerichten noch frisch zu besorgen ist
function frischBedarf() {
  return vergleiche(summen(frisch.gerichte, frisch.zutaten, produkte, frisch.rezepte), { produkte, vorrat: frisch.vorrat, artikel })
    .filter((z) => istFrisch(z.produkt, kategorien) && !z.nachGeschmack)
    .map(mitListe)
    .filter((z) => z.waehlen || (z.status === 'pruefen' && !z.eintrag));
}

function zeichneFrisch() {
  const liste = frischBedarf();
  $('frisch').hidden = !liste.length;
  $('frisch-titel').textContent = frisch.vortag ? 'Frisch für heute und morgen' : 'Frisch für heute';
  const gewaehlt = (z) => frischWahl.get(z.id) ?? z.waehlen;
  const knopf = $('frisch-ok');
  const zaehle = () => {
    const n = liste.filter(gewaehlt).length;
    knopf.textContent = n ? `${n} auf die Einkaufsliste` : 'Nichts ausgewählt';
    knopf.disabled = !n;
  };
  $('frisch-liste').replaceChildren(...liste.map((z) => hakenZeile(z, gewaehlt(z), (an) => {
    frischWahl.set(z.id, an);
    zaehle();
  })));
  zaehle();
  knopf.onclick = async () => {
    knopf.disabled = true; // kein doppeltes Antippen
    const ids = liste.filter(gewaehlt).map((z) => z.id);
    await versuche(async () => {
      await laden(); // frisch rechnen
      await aufListe(frischBedarf().filter((z) => ids.includes(z.id)), haushaltId, { ausPlan: true });
    });
    await versuche(laden);
  };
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

$('naechste').onclick = async () => {
  if (await versuche(laden)) tage.zeige(uebersicht);
};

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

const gleich = (a, b) => a.toLowerCase() === b.toLowerCase();

function zeichneListe() {
  const offen = artikel.filter((a) => !a.erledigt_am);
  const liste = $('liste');
  liste.replaceChildren();
  // Im Einkaufsmodus: Artikel des Geschäfts und "Egal wo" in einer Liste
  // und nur, was noch in keinem Wagen liegt
  const sichtbar = einkaufBei
    ? offen.filter((a) => !a.wagen_geschaeft_id && (!a.geschaeft_id || a.geschaeft_id === einkaufBei))
    : offen;
  const wagen = einkaufBei ? offen.filter((a) => a.wagen_geschaeft_id === einkaufBei) : [];
  zeichneWagen(wagen);
  if (!sichtbar.length) {
    liste.append(element('p', wagen.length ? 'Alles im Wagen.' : 'Alles eingekauft.', 'leer'));
  }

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
    chip.onclick = async () => {
      if (await trotzVorrat(a.name)) aendere(a.id, { erledigt_am: null, wagen_geschaeft_id: null });
    };
    return chip;
  }));
}

function zeichneWagen(eintraege) {
  $('wagen').hidden = !eintraege.length;
  $('wagen-titel').textContent = `Einkaufswagen (${eintraege.length})`;
  $('wagen-liste').replaceChildren(...eintraege.map((a) => {
    const div = element('div', '', 'zeile');
    const inhalt = element('div', '', 'artikel');
    inhalt.append(element('span', a.name), element('small', mengenText(a)));
    const zurueck = element('button', 'Entfernen', 'leise');
    zurueck.type = 'button';
    zurueck.setAttribute('aria-label', a.name + ' aus dem Wagen entfernen');
    zurueck.onclick = () => aendere(a.id, { wagen_geschaeft_id: null });
    div.append(inhalt, zurueck);
    return div;
  }));
  $('bezahlt').onclick = async () => {
    $('bezahlt').disabled = true; // kein doppeltes Antippen
    await versuche(async () => {
      await db.artikel.bezahlen(eintraege.map((a) => a.id));
      await laden();
    });
    $('bezahlt').disabled = false;
  };
}

function zeile(a) {
  const div = element('div', '', 'zeile');
  const label = element('label');
  const haken = element('input');
  haken.type = 'checkbox';
  // Beim Einkaufen kommt der Artikel in den Wagen, sonst gilt er gleich als gekauft
  haken.onchange = async () => {
    const ok = await aendere(a.id, einkaufBei
      ? { wagen_geschaeft_id: einkaufBei }
      : { erledigt_am: new Date().toISOString(), wagen_geschaeft_id: null });
    if (!ok) haken.checked = false; // nicht gespeichert
  };
  label.append(haken);
  haken.setAttribute('aria-label', a.name + (einkaufBei ? ' in den Wagen' : ' abhaken'));

  // Antippen des Namens öffnet das Bearbeiten
  const inhalt = element('button', '', 'artikel');
  inhalt.type = 'button';
  inhalt.append(element('span', a.name), element('small',
    [a.wagen_geschaeft_id && 'im Wagen', mengenText(a)].filter(Boolean).join(' · ')));
  inhalt.onclick = () => (einkaufBei ? haken.click() : oeffne(a));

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
  div.append(label, inhalt, weg);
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
  $('b-frisch').checked = $('b-frisch').defaultChecked = !!p && istFrisch(p, kategorien);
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
      // selbst geänderte Menge gehört nicht mehr dem Essensplan
      ...(anzahl !== (bearbeitet.anzahl == null ? null : Number(bearbeitet.anzahl))
        ? { plan_anzahl: null, aus_plan: false } : {}),
      einheit: anzahl ? $('b-einheit').value : null,
      menge: null,
      geschaeft_id: $('b-geschaeft').value || null,
      kategorie_id: $('b-kategorie').value || null,
    });
    await db.produkte.aendern(neu.produkt_id, {
      packung_anzahl: packung,
      packung_einheit: packung ? $('b-packung-einheit').value : null,
      // nur eine Änderung speichern, sonst gilt weiter die Kategorie
      ...($('b-frisch').checked !== $('b-frisch').defaultChecked ? { frisch: $('b-frisch').checked } : {}),
    });
    await laden();
  });
  if (ok) $('bearbeiten').close();
  else alert($('meldung').textContent);
};

// Bekannten Artikel erkannt: Einheit, Geschäft und Kategorie vorausfüllen,
// aber nichts überschreiben, was für diese Eingabe selbst gewählt wurde
const selbstGewaehlt = new Set();
$('name').oninput = () => {
  const p = produkte.find((x) => gleich(x.name, $('name').value.trim()));
  if (!p) return;
  const vorschlag = (id, wert) => { if (!selbstGewaehlt.has(id)) $(id).value = wert; };
  vorschlag('einheit', p.einheit ?? 'Stk');
  vorschlag('geschaeft', p.geschaeft_id ?? '');
  vorschlag('kategorie', p.kategorie_id ?? '');
};
$('einheit').onchange = () => selbstGewaehlt.add('einheit');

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
    wagen_geschaeft_id: null,
  };
  // Bekannten Artikel wiederverwenden statt doppelt anlegen
  const da = artikel.find((a) => gleich(a.name, name));
  if (da) {
    werte.geschaeft_id ??= da.geschaeft_id;
    werte.kategorie_id ??= da.kategorie_id;
    // Steht er noch auf der Liste, erst nachfragen
    if (!da.erledigt_am) return frageDoppelt(da, werte);
  }
  if (!(await trotzVorrat(name))) return leereEingabe();
  await speichere(da, name, werte);
};

async function speichere(da, name, werte, packung) {
  const ok = await versuche(async () => {
    if (da) {
      const neu = await db.artikel.aendern(da.id, werte);
      if (packung) {
        await db.produkte.aendern(neu.produkt_id,
          { packung_anzahl: packung.anzahl, packung_einheit: packung.einheit });
      }
    } else {
      await db.artikel.neu({ ...werte, name, haushalt_id: haushaltId });
    }
    await laden();
  });
  if (ok) leereEingabe();
  return ok;
}

function leereEingabe() {
  $('name').value = $('anzahl').value = '';
  $('einheit').value = 'Stk';
  selbstGewaehlt.clear();
  $('name').focus();
}

// Fragt nach, wenn der Artikel noch im Vorrat ist. false = nicht auf die Liste setzen.
async function trotzVorrat(name) {
  const p = produkte.find((x) => gleich(x.name, name));
  if (!p) return true;
  let bestand = [];
  // frisch laden, der Vorrat kann sich inzwischen geändert haben
  await versuche(async () => {
    bestand = (await db.vorrat.alle()).filter((v) => v.produkt_id === p.id);
  });
  if (!bestand.length) return true;
  const menge = bestand.map((v) => mengenText(anzeige(v))).join(' + ');
  return confirm(`"${p.name}" ist noch im Vorrat: ${menge}.\n\nTrotzdem auf die Einkaufsliste setzen?`);
}

// Nachfrage, wenn der Artikel schon auf der Liste steht: hinzufügen oder ersetzen
let doppelt = null;

function frageDoppelt(da, werte) {
  const p = produkte.find((x) => x.id === da.produkt_id);
  let alt = { anzahl: da.anzahl == null ? null : Number(da.anzahl), einheit: da.einheit };
  let neu = { anzahl: werte.anzahl, einheit: werte.einheit };
  [alt, neu] = [ergaenze(alt, neu), ergaenze(neu, alt)];
  doppelt = {
    da, werte, alt, neu,
    packung: p?.packung_anzahl ? { anzahl: Number(p.packung_anzahl), einheit: p.packung_einheit } : null,
  };
  const einheiten = [...new Set([alt, neu].filter((m) => m.anzahl != null).map((m) => m.einheit))];
  $('d-text').textContent = `"${da.name}" steht schon ${da.wagen_geschaeft_id ? 'im Einkaufswagen' : 'auf der Liste'}.`;
  $('d-alt').textContent = mengenText(da) || 'ohne Menge';
  $('d-neu').textContent = mengenText(werte) || 'ohne Menge';
  $('d-einheit').replaceChildren(...einheiten.map((e) => new Option(e)));
  $('d-einheit-feld').hidden = einheiten.length < 2;
  $('d-wert').value = '';
  // Anderes Geschäft eingegeben: nachfragen, vorausgewählt bleibt das bisherige
  const ids = [...new Set([da.geschaeft_id, werte.geschaeft_id])];
  $('d-geschaeft').replaceChildren(...ids.map((id) =>
    new Option(geschaefte.find((g) => g.id === id)?.name ?? 'Egal wo', id ?? '')));
  $('d-geschaeft-feld').hidden = ids.length < 2;
  melde('');
  rechne();
  $('doppelt').showModal();
}

// Berechnet die Summe und blendet die Nachfrage ein, wenn Umrechnen allein nicht reicht
function rechne() {
  const { alt, neu } = doppelt;
  const ziel = $('d-einheit').value || 'Stk';
  let summe = addiere(alt, neu, ziel, doppelt.packung);
  let frage = '', packung = null;
  if (summe == null) {
    const eingabe = zahl('d-wert');
    const andere = [alt, neu].find((m) => m.anzahl != null && m.einheit !== ziel)?.einheit;
    const mitPackung = !doppelt.packung && andere && (ziel === 'Pkg') !== (andere === 'Pkg')
      && alt.anzahl != null && neu.anzahl != null;
    if (mitPackung) {
      const inhalt = ziel === 'Pkg' ? andere : ziel;
      frage = `Wie viel ${inhalt} hat eine Packung?`;
      if (eingabe) {
        packung = { anzahl: eingabe, einheit: inhalt };
        summe = addiere(alt, neu, ziel, packung);
      }
    } else {
      frage = `Lässt sich nicht umrechnen. Gesamtmenge in ${ziel}:`;
      summe = eingabe || null;
    }
  }
  $('d-frage-feld').hidden = !frage;
  $('d-frage').textContent = frage;
  $('d-summe').textContent = summe == null ? '' : `Zusammen: ${mengenText({ anzahl: summe, einheit: ziel })}`;
  $('d-plus').disabled = summe == null;
  doppelt.ergebnis = { anzahl: summe, einheit: ziel, packung };
}

$('d-einheit').onchange = () => { $('d-wert').value = ''; rechne(); };
$('d-wert').oninput = rechne;
$('d-abbrechen').onclick = () => $('doppelt').close();

async function uebernehmen(werte, packung) {
  if (await speichere(doppelt.da, doppelt.da.name, werte, packung)) $('doppelt').close();
  else alert($('meldung').textContent);
}
$('d-ersetzen').onclick = () => uebernehmen({ ...doppelt.werte, plan_anzahl: null, aus_plan: false });
$('doppelt-form').onsubmit = (ev) => {
  ev.preventDefault();
  const { anzahl, einheit, packung } = doppelt.ergebnis;
  if (anzahl == null) return;
  const geschaeft_id = $('d-geschaeft').value || null;
  uebernehmen({ ...doppelt.werte, anzahl, einheit, geschaeft_id }, packung);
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
$('geschaeft').onchange = () => {
  selbstGewaehlt.add('geschaeft');
  neuerEintrag($('geschaeft'), db.geschaefte, 'Name des Geschäfts');
};
$('kategorie').onchange = () => {
  selbstGewaehlt.add('kategorie');
  neuerEintrag($('kategorie'), db.kategorien, 'Name der Kategorie');
};
