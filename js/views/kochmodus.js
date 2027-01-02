// Kochmodus: erst die Zutaten, dann Schritt für Schritt. Alles lässt sich dabei
// direkt ändern; gespeichert werden immer die Mengen für die Grundportionen.
import * as db from '../db.js';
import { $, element } from '../ui.js';
import { skaliere } from '../mengen.js';
import { mengenText, portionsWahl } from '../zutaten.js';

const EINHEITEN = ['Stk', 'Pkg', 'g', 'kg', 'ml', 'l', 'EL', 'TL', 'Prise'];

$('dialoge').insertAdjacentHTML('beforeend', `
  <dialog id="km">
    <div id="km-kopf">
      <h2 id="km-titel"></h2>
      <button type="button" id="km-zu" class="leise" aria-label="Kochmodus beenden">✕</button>
    </div>
    <div id="km-inhalt">
      <div id="km-zutaten-seite">
        <label id="km-wahl">Portionen <select id="km-menge"></select></label>
        <div id="km-zutaten"></div>
        <button type="button" id="km-zutat-neu" class="leise">+ Zutat</button>
      </div>
      <div id="km-schritt-seite">
        <p id="km-nummer"></p>
        <p id="km-text"></p>
        <button type="button" id="km-schritt-aendern" class="leise">✎ Schritt ändern</button>
      </div>
      <button type="button" id="km-schritt-neu" class="leise">+ Schritt danach</button>
      <p id="km-ergebnis" role="status"></p>
    </div>
    <div id="km-fuss">
      <button type="button" id="km-zurueck">‹ Zurück</button>
      <button type="button" id="km-weiter"></button>
    </div>
  </dialog>
  <dialog id="km-zutat">
    <form id="km-zutat-form" novalidate>
      <h2>Zutat</h2>
      <label>Menge <input id="km-anzahl" inputmode="decimal" autocomplete="off"></label>
      <label>Einheit <select id="km-einheit"></select></label>
      <label class="breit">Zutat <input id="km-name" list="vorschlaege" autocomplete="off"></label>
      <label class="breit">Hinweis <input id="km-hinweis" autocomplete="off"></label>
      <p id="km-zutat-info" class="breit"></p>
      <p id="km-zutat-fehler" class="breit" role="alert"></p>
      <button class="breit">Speichern</button>
      <button type="button" id="km-zutat-weg" class="leise">Entfernen</button>
      <button type="button" id="km-zutat-nein" class="leise">Abbrechen</button>
    </form>
  </dialog>
  <dialog id="km-schritt">
    <form id="km-schritt-form">
      <h2>Schritt</h2>
      <textarea id="km-schritt-feld" class="breit" rows="7" aria-label="Text des Schritts"></textarea>
      <p id="km-schritt-fehler" class="breit" role="alert"></p>
      <button class="breit">Speichern</button>
      <button type="button" id="km-schritt-weg" class="leise">Entfernen</button>
      <button type="button" id="km-schritt-nein" class="leise">Abbrechen</button>
    </form>
  </dialog>
`);
$('km-einheit').append(new Option('–', ''), ...EINHEITEN.map((e) => new Option(e)));

let rezeptId = null, datum = null, danach = null, gekocht = null;
let rezept = null, zutaten = [], produkte = [];
let portionen = null, seite = 0, geaendert = false, sperre = null;
const erledigt = new Set(); // abgehakte Zutaten, nur für diesen Kochvorgang
let bearbeitet = null; // was der offene Dialog ändert

// Die Rezeptansicht liefert das Abbuchen vom Vorrat
export const beiGekocht = (fn) => { gekocht = fn; };

const nummer = /^\d+[.)]\s*/;
function teile(anleitung) {
  const [text, quelle] = (anleitung ?? '').split('Quelle:');
  const zeilen = text.split('\n').map((z) => z.trim()).filter(Boolean);
  return {
    schritte: zeilen.map((z) => z.replace(nummer, '')),
    nummeriert: zeilen.every((z) => nummer.test(z)),
    quelle: quelle?.trim(),
  };
}

const name = (z) => produkte.find((p) => p.id === z.produkt_id)?.name ?? '';
const skaliert = () => skaliere(zutaten, portionen, rezept.portionen);

async function lade() {
  const [rezepte, alle, stamm] = await Promise.all([
    db.rezepte.alle(), db.rezepte.zutaten(), db.produkte.alle(),
  ]);
  rezept = rezepte.find((r) => r.id === rezeptId);
  if (!rezept) throw new Error('Das Rezept gibt es nicht mehr.');
  zutaten = alle.filter((z) => z.rezept_id === rezeptId);
  produkte = stamm;
}

// danach(geaendert) läuft beim Schließen
export async function oeffne(id, { portionen: gewuenscht, tag = null, fertig } = {}) {
  rezeptId = id;
  await lade();
  datum = tag;
  danach = fertig;
  portionen = Number(gewuenscht ?? rezept.portionen) || null;
  seite = 0;
  geaendert = false;
  erledigt.clear();
  $('km-ergebnis').textContent = '';
  zeichne();
  $('km').showModal();
  halteWach();
}

export function schliesse() {
  for (const id of ['km-zutat', 'km-schritt', 'km']) $(id).close();
}

// Bildschirm anlassen; wo das nicht geht, läuft der Kochmodus ohne
async function halteWach() {
  try {
    if ($('km').open && !document.hidden) sperre = await navigator.wakeLock?.request('screen');
  } catch {}
}
document.addEventListener('visibilitychange', halteWach);
$('km').addEventListener('close', () => {
  sperre?.release().catch(() => {});
  sperre = null;
  danach?.(geaendert);
  danach = null;
});

function zeichne() {
  const { schritte } = teile(rezept.anleitung);
  seite = Math.min(seite, schritte.length);
  $('km-titel').textContent = rezept.name;
  $('km-zutaten-seite').hidden = seite !== 0;
  $('km-schritt-seite').hidden = seite === 0;
  $('km-schritt-neu').hidden = seite === 0 && schritte.length > 0;
  $('km-wahl').hidden = !rezept.portionen;
  if (rezept.portionen) portionsWahl($('km-menge'), portionen);
  if (seite === 0) {
    $('km-zutaten').replaceChildren(...skaliert().map((z) => {
      const box = element('input');
      box.type = 'checkbox';
      box.checked = erledigt.has(z.id);
      box.onchange = () => (box.checked ? erledigt.add(z.id) : erledigt.delete(z.id));
      const label = element('label');
      label.append(box, element('span', [mengenText(z), name(z)].filter(Boolean).join(' ')
        + (z.hinweis ? ` (${z.hinweis})` : '')));
      const stift = element('button', '✎', 'leise');
      stift.type = 'button';
      stift.setAttribute('aria-label', `${name(z)} ändern`);
      stift.onclick = () => zeigeZutat(z);
      const div = element('div', '', 'zeile');
      div.append(label, stift);
      return div;
    }));
  } else {
    $('km-nummer').textContent = `Schritt ${seite} von ${schritte.length}`;
    $('km-text').textContent = schritte[seite - 1];
  }
  $('km-zurueck').disabled = seite === 0;
  $('km-weiter').textContent = seite < schritte.length ? 'Weiter ›' : 'Gekocht';
}

function blaettere(um) {
  seite += um;
  $('km-ergebnis').textContent = '';
  zeichne();
  $('km-inhalt').scrollTop = 0;
}
$('km-zurueck').onclick = () => blaettere(-1);
$('km-weiter').onclick = () => {
  if (seite < teile(rezept.anleitung).schritte.length) return blaettere(1);
  $('km-ergebnis').textContent = '';
  gekocht(rezeptId, portionen, datum, (meldung) => { $('km-ergebnis').textContent = meldung; });
};
$('km-zu').onclick = schliesse;
$('km-menge').onchange = () => { portionen = Number($('km-menge').value); zeichne(); };

// Speichert das ganze Rezept; aenderung passt den frisch geladenen Stand an
async function speichere(aenderung) {
  await lade(); // damit fremde Änderungen nicht überschrieben werden
  const neu = {
    zutaten: zutaten.map((z) => ({ id: z.id, name: name(z), anzahl: z.anzahl, einheit: z.einheit, hinweis: z.hinweis })),
    ...teile(rezept.anleitung),
  };
  aenderung(neu);
  const text = neu.schritte.map((s, i) => (neu.nummeriert ? `${i + 1}. ${s}` : s)).join('\n');
  const { name: titel, portionen: basis, dauer, art, vegetarisch } = rezept;
  await db.rezepte.speichern(rezept.haushalt_id, rezeptId, {
    name: titel, portionen: basis, dauer, art, vegetarisch,
    anleitung: [text, neu.quelle && `Quelle: ${neu.quelle}`].filter(Boolean).join('\n') || null,
  }, neu.zutaten.map(({ id, ...z }) => z));
  geaendert = true;
  // Zutaten bekommen beim Speichern neue ids: Haken über den Namen behalten
  const haken = new Set(zutaten.filter((z) => erledigt.has(z.id)).map(name));
  await lade();
  erledigt.clear();
  for (const z of zutaten) if (haken.has(name(z))) erledigt.add(z.id);
}

// Fehler bleiben im Dialog, damit die Eingabe erhalten bleibt
async function ausDialog(dialog, aenderung) {
  const knoepfe = $(dialog).querySelectorAll('button');
  $(dialog + '-fehler').textContent = '';
  knoepfe.forEach((k) => { k.disabled = true; });
  try {
    await speichere(aenderung);
    $(dialog).close();
    zeichne();
  } catch (fehler) {
    $(dialog + '-fehler').textContent = fehler.message;
  }
  knoepfe.forEach((k) => { k.disabled = false; });
}
const veraltet = () => new Error('Das Rezept wurde inzwischen geändert. Bitte noch einmal öffnen.');

const alsText = (n) => (n == null ? '' : String(Number(n)).replace('.', ','));

// z = null legt eine neue Zutat an; sonst die Zutat mit der angezeigten Menge
function zeigeZutat(z) {
  bearbeitet = z && { id: z.id, anzahl: alsText(z.anzahl), einheit: z.einheit ?? '' };
  $('km-anzahl').value = bearbeitet?.anzahl ?? '';
  $('km-einheit').value = bearbeitet?.einheit ?? '';
  $('km-name').value = z ? name(z) : '';
  $('km-hinweis').value = z?.hinweis ?? '';
  const umgerechnet = rezept.portionen && portionen !== Number(rezept.portionen);
  $('km-zutat-info').textContent = umgerechnet
    ? `Menge für ${alsText(portionen)} Portionen, gespeichert wird sie für ${rezept.portionen}.` : '';
  $('km-zutat-fehler').textContent = '';
  $('km-zutat-weg').hidden = !z;
  $('km-zutat').showModal();
}
$('km-zutat-neu').onclick = () => zeigeZutat(null);
$('km-zutat-nein').onclick = () => $('km-zutat').close();

$('km-zutat-form').onsubmit = (ev) => {
  ev.preventDefault();
  const artikel = $('km-name').value.trim();
  const eingabe = $('km-anzahl').value.trim();
  const einheit = $('km-einheit').value;
  const wert = Number(eingabe.replace(',', '.'));
  if (!artikel) { $('km-zutat-fehler').textContent = 'Bitte eine Zutat eingeben.'; return; }
  if (eingabe && !(wert > 0 && wert < 1000000)) {
    $('km-zutat-fehler').textContent = 'Menge bitte als Zahl eingeben.';
    return;
  }
  const faktor = portionen && rezept.portionen ? portionen / Number(rezept.portionen) : 1;
  const alt = bearbeitet;
  ausDialog('km-zutat', (neu) => {
    const ziel = alt ? neu.zutaten.find((x) => x.id === alt.id) : {};
    if (!ziel) throw veraltet();
    // unveränderte Menge bleibt exakt, sonst zurück auf die Grundportionen
    if (!alt || eingabe !== alt.anzahl || einheit !== alt.einheit) {
      ziel.anzahl = eingabe ? Math.max(Math.round((wert / faktor) * 100) / 100, 0.01) : null;
      ziel.einheit = eingabe ? einheit || null : null;
    }
    ziel.name = artikel;
    ziel.hinweis = $('km-hinweis').value.trim() || null;
    if (!alt) neu.zutaten.push(ziel);
  });
};
$('km-zutat-weg').onclick = () => {
  if (!confirm(`"${$('km-name').value}" aus dem Rezept entfernen?`)) return;
  const { id } = bearbeitet;
  ausDialog('km-zutat', (neu) => {
    if (!neu.zutaten.some((x) => x.id === id)) throw veraltet();
    neu.zutaten = neu.zutaten.filter((x) => x.id !== id);
  });
};

// index = null fügt nach dem angezeigten Schritt ein
function zeigeSchritt(index) {
  const text = index == null ? '' : teile(rezept.anleitung).schritte[index];
  bearbeitet = { index, text, nach: seite };
  $('km-schritt-feld').value = text;
  $('km-schritt-fehler').textContent = '';
  $('km-schritt-weg').hidden = index == null;
  $('km-schritt').showModal();
}
$('km-schritt-aendern').onclick = () => zeigeSchritt(seite - 1);
$('km-schritt-neu').onclick = () => zeigeSchritt(null);
$('km-schritt-nein').onclick = () => $('km-schritt').close();

$('km-schritt-form').onsubmit = (ev) => {
  ev.preventDefault();
  // ein Schritt ist eine Zeile
  const text = $('km-schritt-feld').value.replace(/\s*\n\s*/g, ' ').trim();
  if (!text) { $('km-schritt-fehler').textContent = 'Bitte einen Text eingeben.'; return; }
  const { index, text: alt, nach } = bearbeitet;
  ausDialog('km-schritt', (neu) => {
    if (index == null) {
      neu.schritte.splice(nach, 0, text);
      seite = nach + 1;
    } else if (neu.schritte[index] === alt) neu.schritte[index] = text;
    else throw veraltet();
  });
};
$('km-schritt-weg').onclick = () => {
  if (!confirm('Diesen Schritt entfernen?')) return;
  const { index, text } = bearbeitet;
  ausDialog('km-schritt', (neu) => {
    if (neu.schritte[index] !== text) throw veraltet();
    neu.schritte.splice(index, 1);
  });
};
