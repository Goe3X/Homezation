// Formular zum Anlegen und Ändern eines Rezepts (Dialog, von der Rezeptansicht geöffnet)
import * as db from '../db.js';
import { $, element } from '../ui.js';

const EINHEITEN = ['Stk', 'Pkg', 'g', 'kg', 'ml', 'l', 'EL', 'TL', 'Prise'];

$('dialoge').insertAdjacentHTML('beforeend', `
  <dialog id="rf">
    <form id="rf-form" novalidate>
      <h2 id="rf-titel"></h2>
      <label>Name <input id="rf-name" autocomplete="off"></label>
      <div class="rf-zwei">
        <label>Portionen <input id="rf-portionen" inputmode="numeric" autocomplete="off"></label>
        <label>Dauer in Min. <input id="rf-dauer" inputmode="numeric" autocomplete="off"></label>
      </div>
      <label>Kategorie <select id="rf-art"></select></label>
      <label class="rf-haken"><input id="rf-veg" type="checkbox"> Vegetarisch</label>
      <h3>Zutaten</h3>
      <div id="rf-zutaten"></div>
      <button type="button" id="rf-dazu" class="leise">+ Zutat</button>
      <label>Zubereitung, ein Schritt je Zeile <textarea id="rf-anleitung" rows="10"></textarea></label>
      <label>Link zum Original <input id="rf-quelle" type="url" autocomplete="off"></label>
      <p id="rf-fehler" role="alert"></p>
      <button id="rf-ok">Speichern</button>
      <button type="button" id="rf-abbrechen" class="leise">Abbrechen</button>
    </form>
  </dialog>
`);

let beimSpeichern = null, haushaltId = null, rezeptId = null;

function feld(klasse, wert, hinweis) {
  const f = element('input', '', klasse);
  f.value = wert ?? '';
  f.placeholder = hinweis;
  f.setAttribute('aria-label', hinweis);
  f.autocomplete = 'off';
  return f;
}

function zutatZeile(z = {}) {
  const anzahl = feld('rf-anzahl', z.anzahl == null ? '' : String(Number(z.anzahl)).replace('.', ','), 'Menge');
  anzahl.inputMode = 'decimal';
  const einheit = element('select', '', 'rf-einheit');
  einheit.setAttribute('aria-label', 'Einheit');
  einheit.append(new Option('–', ''), ...EINHEITEN.map((e) => new Option(e)));
  einheit.value = z.einheit ?? '';
  const name = feld('rf-artikel', z.name, 'Zutat');
  name.setAttribute('list', 'vorschlaege');
  const weg = element('button', '✕', 'leise');
  weg.type = 'button';
  weg.setAttribute('aria-label', 'Zutat entfernen');
  const div = element('div', '', 'rf-zutat');
  weg.onclick = () => div.remove();
  div.append(anzahl, einheit, weg, name, feld('rf-hinweis', z.hinweis, 'Hinweis, z. B. nach Geschmack'));
  return div;
}

// rezept = null legt ein neues an. zutaten: [{ name, anzahl, einheit, hinweis }]
export function bearbeite({ haushalt, rezept, zutaten, arten, fertig }) {
  haushaltId = haushalt;
  rezeptId = rezept?.id ?? null;
  beimSpeichern = fertig;
  const [anleitung, quelle] = (rezept?.anleitung ?? '').split('Quelle:');
  $('rf-titel').textContent = rezept ? 'Rezept bearbeiten' : 'Neues Rezept';
  $('rf-name').value = rezept?.name ?? '';
  $('rf-portionen').value = rezept ? rezept.portionen ?? '' : '2';
  $('rf-dauer').value = rezept?.dauer ?? '';
  $('rf-art').replaceChildren(new Option('Ohne Kategorie', ''), ...arten.map((a) => new Option(a)));
  $('rf-art').value = rezept?.art ?? '';
  $('rf-veg').checked = !!rezept?.vegetarisch;
  $('rf-zutaten').replaceChildren(...(zutaten.length ? zutaten : [{}]).map(zutatZeile));
  $('rf-anleitung').value = anleitung.trim();
  $('rf-quelle').value = quelle?.trim() ?? '';
  $('rf-fehler').textContent = '';
  $('rf-ok').disabled = false;
  $('rf').showModal();
  $('rf').scrollTop = 0;
}

export const schliesse = () => $('rf').close();

// leer = null, ungültig = undefined
function zahl(text, ganz) {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return n > 0 && n < (ganz ? 10000 : 1000000) && (!ganz || Number.isInteger(n)) ? n : undefined;
}

// Liest das Formular; wirft bei ungültigen Eingaben
function lies() {
  const name = $('rf-name').value.trim();
  if (!name) throw new Error('Bitte einen Namen eingeben.');
  const portionen = zahl($('rf-portionen').value, true);
  if (portionen === undefined) throw new Error('Portionen bitte als ganze Zahl eingeben.');
  const dauer = zahl($('rf-dauer').value, true);
  if (dauer === undefined) throw new Error('Dauer bitte in ganzen Minuten eingeben.');
  const zutaten = [...$('rf-zutaten').children].map((zeile) => {
    const [anzahlText, artikel, hinweis] = ['.rf-anzahl', '.rf-artikel', '.rf-hinweis']
      .map((k) => zeile.querySelector(k).value.trim());
    if (!artikel) {
      if (anzahlText || hinweis) throw new Error('Bei einer Zutat fehlt der Name.');
      return null;
    }
    const anzahl = zahl(anzahlText);
    if (anzahl === undefined) throw new Error(`Menge bei ${artikel} bitte als Zahl eingeben.`);
    return {
      name: artikel, anzahl,
      einheit: anzahl == null ? null : zeile.querySelector('.rf-einheit').value || null,
      hinweis: hinweis || null,
    };
  }).filter(Boolean);
  const quelle = $('rf-quelle').value.trim();
  const anleitung = [$('rf-anleitung').value.trim(), quelle && `Quelle: ${quelle}`].filter(Boolean).join('\n');
  return {
    rezept: {
      name, portionen, dauer, art: $('rf-art').value || null,
      vegetarisch: $('rf-veg').checked, anleitung: anleitung || null,
    },
    zutaten,
  };
}

$('rf-dazu').onclick = () => {
  const zeile = zutatZeile();
  $('rf-zutaten').append(zeile);
  zeile.querySelector('.rf-anzahl').focus();
};
$('rf-abbrechen').onclick = schliesse;

// Fehler stehen im Dialog, damit die Eingaben erhalten bleiben
$('rf-form').onsubmit = async (ev) => {
  ev.preventDefault();
  $('rf-fehler').textContent = '';
  $('rf-ok').disabled = true; // kein doppeltes Antippen
  try {
    const { rezept, zutaten } = lies();
    const id = await db.rezepte.speichern(haushaltId, rezeptId, rezept, zutaten);
    schliesse();
    await beimSpeichern(id);
  } catch (fehler) {
    $('rf-fehler').textContent = fehler.code === '23505'
      ? 'Ein Rezept mit diesem Namen gibt es schon.' : fehler.message;
    $('rf-ok').disabled = false;
  }
};
