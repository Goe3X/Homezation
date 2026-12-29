// Start der App: verbindet Anmeldung und Ansichten
import { starteAuth } from './auth.js';
import { haushaltVon } from './db.js';
import { $, element, melde, versuche } from './ui.js';
import * as einkauf from './views/einkauf.js';
import * as vorrat from './views/vorrat.js';
import * as rezepte from './views/rezepte.js';
import * as plan from './views/plan.js';
import * as einstellungen from './views/einstellungen.js';
import { VERSION, STAND } from './version.js';

$('version').textContent = `Version ${VERSION} · ${STAND}`;

// Reiter und Ansichten. Neue Ansicht: oben importieren und hier eintragen.
const ansichten = {
  einkauf: { reiter: 'Einkauf', titel: 'Einkaufsliste', modul: einkauf },
  vorrat: { reiter: 'Vorrat', titel: 'Vorratskammer', modul: vorrat },
  rezepte: { reiter: 'Rezepte', titel: 'Rezepte', modul: rezepte },
  plan: { reiter: 'Plan', titel: 'Essensplan', modul: plan },
  // ohne Reiter, erreichbar über das Zahnrad
  einstellungen: { titel: 'Einstellungen', modul: einstellungen },
};
function zeige(name) {
  melde('');
  $('titel').textContent = ansichten[name].titel;
  for (const id of Object.keys(ansichten)) {
    $('ansicht-' + id).hidden = id !== name;
    $('reiter-' + id)?.setAttribute('aria-pressed', id === name);
  }
  if (aktiv) versuche(ansichten[name].modul.laden);
}
$('reiter').replaceChildren(...Object.entries(ansichten).filter(([, a]) => a.reiter).map(([id, a]) => {
  const knopf = element('button', a.reiter);
  knopf.type = 'button';
  knopf.id = 'reiter-' + id;
  knopf.onclick = () => zeige(id);
  return knopf;
}));

$('zahnrad').onclick = () => zeige('einstellungen');

let aktiv = null; // angemeldeter Benutzer

starteAuth((session) => versuche(async () => {
  const userId = session?.user.id ?? null;
  if (userId === aktiv) return;
  aktiv = userId;
  einkauf.beende();
  vorrat.beende();
  rezepte.beende();
  plan.beende();
  einstellungen.beende();
  if (!userId) return;
  const haushaltId = await haushaltVon(userId);
  if (!haushaltId) return melde('Dieser Benutzer gehört zu keinem Haushalt.');
  await einkauf.starte(haushaltId);
  await vorrat.starte(haushaltId);
  await rezepte.starte(haushaltId);
  await plan.starte(haushaltId);
  await einstellungen.starte(haushaltId);
}));

zeige('einkauf');

// iOS trennt die Verbindung im Hintergrund, daher beim Zurückkehren neu laden
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !aktiv) return;
  versuche(einkauf.laden);
  versuche(vorrat.laden);
  versuche(rezepte.laden);
  versuche(plan.laden);
});
