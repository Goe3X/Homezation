// Kleine Helfer für die Oberfläche
export const $ = (id) => document.getElementById(id);

// Hängt die Oberfläche einer Ansicht in die Seite ein. Dialoge liegen außerhalb,
// weil sie in einem versteckten Bereich nicht sichtbar wären.
export function einbauen(name, ansicht, dialoge = '') {
  const bereich = element('div');
  bereich.id = 'ansicht-' + name;
  bereich.hidden = true;
  bereich.innerHTML = ansicht; // nur feste Vorlagen, nie Nutzerdaten
  $('ansichten').append(bereich);
  $('dialoge').insertAdjacentHTML('beforeend', dialoge);
}

export function element(tag, text, klasse) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
}

let haltBis = 0; // Netzfehler nicht sofort wieder ausblenden

export function melde(text) {
  $('meldung').textContent = text;
  $('meldung').hidden = !text;
}

// Liest ein Zahlenfeld: null = leer, undefined = ungültig
export function zahl(id) {
  const text = $(id).value.trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return n > 0 && n < 1000000 ? n : undefined;
}

// Führt eine Aktion aus und zeigt Fehler an. Gibt false zurück, wenn sie misslingt.
export async function versuche(aktion) {
  try {
    await aktion();
    if (Date.now() > haltBis) melde('');
    return true;
  } catch (fehler) {
    melde('Das hat nicht geklappt: ' + fehler.message);
    if (fehler.ohneNetz) haltBis = Date.now() + 4000;
    return false;
  }
}
