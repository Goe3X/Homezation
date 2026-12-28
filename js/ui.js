// Kleine Helfer für die Oberfläche
export const $ = (id) => document.getElementById(id);

export function element(tag, text, klasse) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
}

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
    melde('');
    return true;
  } catch (fehler) {
    melde('Das hat nicht geklappt: ' + fehler.message);
    return false;
  }
}
