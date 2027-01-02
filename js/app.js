// Start der App: verbindet Anmeldung und Ansichten
import { starteAuth } from './auth.js';
import { haushalt, haushaltVon, netz } from './db.js';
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
  $('haushalt').textContent = '';
  if (!userId) return;
  const haushaltId = await haushaltVon(userId);
  if (!haushaltId) return melde('Dieser Benutzer gehört zu keinem Haushalt.');
  await versuche(async () => { $('haushalt').textContent = (await haushalt.laden())?.name ?? ''; });
  // einzeln, damit ein Fehler nicht die übrigen Ansichten verhindert
  for (const modul of [einkauf, vorrat, rezepte, plan, einstellungen]) {
    await versuche(() => modul.starte(haushaltId, userId));
  }
  ladeAlle(); // auch ungeöffnete Reiter, damit sie ohne Netz bereitstehen
}));

function ladeAlle() {
  if (!aktiv) return;
  for (const { modul } of Object.values(ansichten)) if (modul.laden) versuche(modul.laden);
}

zeige('einkauf');

// iOS trennt die Verbindung im Hintergrund, daher beim Zurückkehren neu laden
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) ladeAlle();
});
addEventListener('online', ladeAlle);

// Hinweis bei fehlendem Netz und solange Änderungen auf das Senden warten
netz.beiWechsel((offline, stand, wartend) => {
  $('offline').hidden = !offline && !wartend;
  const zeit = stand && new Date(stand).toLocaleString('de-AT',
    { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const warten = wartend === 1 ? '1 Änderung wartet' : `${wartend} Änderungen warten`;
  $('offline').textContent = offline
    ? `Offline${zeit ? ` – Stand ${zeit}` : ''}. ${wartend ? warten + '.' : 'Die Einkaufsliste kannst du trotzdem ändern.'}`
    : `${warten} auf das Senden.`;
});
netz.beiVerlust((fehler) => melde('Eine Änderung konnte nicht gesendet werden: ' + fehler.message));
// Das Gerät meldet nicht zuverlässig, wann das Netz wieder trägt
setInterval(() => { if (netz.wartend() && !document.hidden) ladeAlle(); }, 20000);

// Hält die App-Dateien für den Start ohne Netz bereit
navigator.serviceWorker?.register('./sw.js').catch(() => {});
