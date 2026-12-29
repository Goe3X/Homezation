// Ansicht "Einstellungen": gilt für den ganzen Haushalt
import * as db from '../db.js';
import { $, einbauen, versuche } from '../ui.js';

// Oberfläche dieser Ansicht
einbauen('einstellungen', `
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
  <p id="s-ergebnis" role="status"></p>
`);

let haushaltId = null;

export async function starte(id) {
  haushaltId = id;
}

export function beende() {
  haushaltId = null;
  $('s-ergebnis').textContent = '';
}

export async function laden() {
  if (!haushaltId) return;
  const werte = await db.einstellungen.laden();
  $('s-einkaufstag').value = werte.einkaufstag ?? '';
  $('s-ergebnis').textContent = '';
}

$('s-einkaufstag').onchange = async () => {
  const wert = $('s-einkaufstag').value;
  const ok = await versuche(() => db.einstellungen.speichern(
    { haushalt_id: haushaltId, einkaufstag: wert === '' ? null : Number(wert) }));
  if (ok) $('s-ergebnis').textContent = 'Gespeichert.';
};
