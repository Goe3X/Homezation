// Anmeldung und Abmeldung
import { auth } from './db.js';
import { $, melde, versuche } from './ui.js';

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
  // Ein abgelaufener oder schon benutzter Link meldet den Fehler in der Adresse
  if (new URLSearchParams(location.hash.slice(1)).has('error')) {
    $('login-hinweis').textContent = 'Der Link ist ungültig oder abgelaufen. Bitte neu anfordern.';
  }
  $('passwort-neu').onsubmit = async (ev) => {
    ev.preventDefault();
    melde('');
    try {
      await auth.passwortAendern($('neues-passwort').value);
      $('neues-passwort').value = '';
      $('passwort-dialog').close();
    } catch (fehler) {
      $('passwort-fehler').textContent = 'Nicht gespeichert: ' + fehler.message;
    }
  };
  $('logout').onclick = () => versuche(auth.abmelden);
  auth.beiWechsel((session, ereignis) => {
    if (ereignis === 'PASSWORD_RECOVERY') $('passwort-dialog').showModal();
    $('login').hidden = !!session;
    $('app').hidden = !session;
    beiWechsel(session);
  });
}
