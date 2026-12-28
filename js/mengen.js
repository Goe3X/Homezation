// Rechnen mit Mengen und Einheiten (ohne Oberfläche)
const FAKTOR = { g: ['masse', 1], kg: ['masse', 1000], ml: ['volumen', 1], l: ['volumen', 1000] };

// Rechnet von einer Einheit in eine andere um. packung = { anzahl, einheit }, falls bekannt.
// Gibt null zurück, wenn das nicht geht.
export function umrechnen(wert, von, nach, packung) {
  if (von === nach) return wert;
  const a = FAKTOR[von], b = FAKTOR[nach];
  if (a && b && a[0] === b[0]) return (wert * a[1]) / b[1];
  if (!packung?.anzahl) return null;
  if (von === 'Pkg') return umrechnen(wert * packung.anzahl, packung.einheit, nach);
  if (nach === 'Pkg') {
    const inhalt = umrechnen(wert, von, packung.einheit);
    return inhalt == null ? null : inhalt / packung.anzahl;
  }
  return null;
}

// Fehlt eine Menge, zählt sie als 1, solange in Stück oder Packungen gerechnet wird
export function ergaenze(menge, andere) {
  if (menge.anzahl != null) return menge;
  const einheit = andere.anzahl == null ? 'Stk' : andere.einheit;
  return einheit === 'Stk' || einheit === 'Pkg' ? { anzahl: 1, einheit } : menge;
}

// Summe in der Zieleinheit, sonst null. Packungen werden aufgerundet.
export function addiere(alt, neu, ziel, packung) {
  let summe = 0;
  for (const m of [alt, neu]) {
    const wert = m.anzahl == null ? null : umrechnen(Number(m.anzahl), m.einheit, ziel, packung);
    if (wert == null) return null;
    summe += wert;
  }
  if (ziel === 'Pkg') return Math.ceil(summe - 0.001);
  return Math.max(Math.round(summe * 100) / 100, 0.01);
}
