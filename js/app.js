// Start der App: verbindet Anmeldung und Ansichten
import { starteAuth } from './auth.js';
import { haushaltVon } from './db.js';
import { melde, versuche } from './ui.js';
import * as einkauf from './views/einkauf.js';

let aktiv = null; // angemeldeter Benutzer

starteAuth((session) => versuche(async () => {
  const userId = session?.user.id ?? null;
  if (userId === aktiv) return;
  aktiv = userId;
  einkauf.beende();
  if (!userId) return;
  const haushaltId = await haushaltVon(userId);
  if (!haushaltId) return melde('Dieser Benutzer gehört zu keinem Haushalt.');
  await einkauf.starte(haushaltId);
}));

// iOS trennt die Verbindung im Hintergrund, daher beim Zurückkehren neu laden
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && aktiv) versuche(einkauf.laden);
});
