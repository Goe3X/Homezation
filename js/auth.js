// Anmeldung und Abmeldung
import { auth } from './db.js';
import { $, melde } from './ui.js';

export function starteAuth(beiWechsel) {
  $('login').onsubmit = async (ev) => {
    ev.preventDefault();
    melde('');
    try {
      await auth.anmelden($('email').value.trim(), $('passwort').value);
      $('passwort').value = '';
    } catch (fehler) {
      melde('Anmeldung fehlgeschlagen: ' + fehler.message);
    }
  };
  $('logout').onclick = () => auth.abmelden();
  auth.beiWechsel((session) => {
    $('login').hidden = !!session;
    $('app').hidden = !session;
    beiWechsel(session);
  });
}
