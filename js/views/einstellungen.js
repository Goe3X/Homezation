// Ansicht "Einstellungen": gilt für den ganzen Haushalt
import * as db from '../db.js';
import { $, einbauen, element, versuche } from '../ui.js';
import { istFrisch } from '../zutaten.js';

// Oberfläche dieser Ansicht
einbauen('einstellungen', `
  <h2 id="s-haushalt">Haushalt</h2>
  <div id="s-mitglieder"></div>
  <h2>Einkauf</h2>
  <div class="erfassen">
    <label class="breit" for="s-einkaufstag">Tag des Wocheneinkaufs</label>
    <select id="s-einkaufstag" class="breit">
      <option value="">keiner – der Plan beginnt heute</option>
      <option value="1">Montag</option><option value="2">Dienstag</option>
      <option value="3">Mittwoch</option><option value="4">Donnerstag</option>
      <option value="5">Freitag</option><option value="6">Samstag</option>
      <option value="0">Sonntag</option>
    </select>
  </div>
  <p class="leer">Die Woche im Essensplan beginnt an diesem Tag.</p>
  <div class="erfassen">
    <label class="breit" for="s-vortag">Frisches einkaufen</label>
    <select id="s-vortag" class="breit">
      <option value="">am Kochtag</option>
      <option value="1">am Tag davor</option>
    </select>
  </div>
  <p id="s-ergebnis" role="status"></p>
  <h2>Frisch kaufen</h2>
  <p class="leer">Angehakt: erst zum Kochen. Ohne Haken: mit dem Wocheneinkauf.</p>
  <div id="s-artikel"></div>
`);

let haushaltId = null;
let userId = null;

export async function starte(id, benutzer) {
  haushaltId = id;
  userId = benutzer;
}

export function beende() {
  haushaltId = null;
  userId = null;
  $('s-haushalt').textContent = 'Haushalt';
  $('s-mitglieder').replaceChildren();
  $('s-ergebnis').textContent = '';
  $('s-artikel').replaceChildren();
}

export async function laden() {
  if (!haushaltId) return;
  const [werte, produkte, kategorien, haushalt, mitglieder] = await Promise.all([
    db.einstellungen.laden(), db.produkte.alle(), db.kategorien.alle(),
    db.haushalt.laden(), db.haushalt.mitglieder(),
  ]);
  $('s-haushalt').textContent = haushalt ? `Haushalt „${haushalt.name}“` : 'Haushalt';
  $('s-mitglieder').replaceChildren(...mitglieder.map((m) =>
    element('div', m.user_id === userId ? `${m.name} (du)` : m.name, 'zeile mitglied')));
  $('s-einkaufstag').value = werte.einkaufstag ?? '';
  $('s-vortag').value = werte.frisch_vortag ? '1' : '';
  $('s-artikel').replaceChildren(...produkte.map((p) => {
    const box = element('input');
    box.type = 'checkbox';
    box.checked = istFrisch(p, kategorien);
    box.onchange = async () => {
      const ok = await versuche(() => db.produkte.aendern(p.id, { frisch: box.checked }));
      if (!ok) box.checked = !box.checked; // nicht gespeichert
    };
    const label = element('label');
    label.append(box, element('span', p.name));
    const div = element('div', '', 'zeile');
    div.append(label);
    return div;
  }));
  $('s-ergebnis').textContent = '';
}

$('s-einkaufstag').onchange = async () => {
  const wert = $('s-einkaufstag').value;
  const ok = await versuche(() => db.einstellungen.speichern(
    { haushalt_id: haushaltId, einkaufstag: wert === '' ? null : Number(wert) }));
  if (ok) $('s-ergebnis').textContent = 'Gespeichert.';
};

$('s-vortag').onchange = async () => {
  const ok = await versuche(() => db.einstellungen.speichern(
    { haushalt_id: haushaltId, frisch_vortag: $('s-vortag').value === '1' }));
  if (ok) $('s-ergebnis').textContent = 'Gespeichert.';
};
