// Start der App: verbindet Anmeldung und Ansichten
import { starteAuth } from './auth.js';
import { haushaltVon } from './db.js';
import { $, melde, versuche } from './ui.js';
import * as einkauf from './views/einkauf.js';
import * as vorrat from './views/vorrat.js';
import * as rezepte from './views/rezepte.js';
import { VERSION, STAND } from './version.js';

$('version').textContent = `Version ${VERSION} · ${STAND}`;

// Reiter: jede Ansicht hat einen Knopf und einen Bereich
const ansichten = {
  einkauf: { titel: 'Einkaufsliste', modul: einkauf },
  vorrat: { titel: 'Vorratskammer', modul: vorrat },
  rezepte: { titel: 'Rezepte', modul: rezepte },
};
function zeige(name) {
  melde('');
  $('titel').textContent = ansichten[name].titel;
  for (const id of Object.keys(ansichten)) {
    $('ansicht-' + id).hidden = id !== name;
    $('reiter-' + id).setAttribute('aria-pressed', id === name);
  }
  if (aktiv) versuche(ansichten[name].modul.laden);
}
for (const id of Object.keys(ansichten)) $('reiter-' + id).onclick = () => zeige(id);

let aktiv = null; // angemeldeter Benutzer

starteAuth((session) => versuche(async () => {
  const userId = session?.user.id ?? null;
  if (userId === aktiv) return;
  aktiv = userId;
  einkauf.beende();
  vorrat.beende();
  rezepte.beende();
  if (!userId) return;
  const haushaltId = await haushaltVon(userId);
  if (!haushaltId) return melde('Dieser Benutzer gehört zu keinem Haushalt.');
  await einkauf.starte(haushaltId);
  await vorrat.starte(haushaltId);
  await rezepte.starte(haushaltId);
}));

// iOS trennt die Verbindung im Hintergrund, daher beim Zurückkehren neu laden
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !aktiv) return;
  versuche(einkauf.laden);
  versuche(vorrat.laden);
  versuche(rezepte.laden);
});
