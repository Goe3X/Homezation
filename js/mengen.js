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

// Grundeinheit für den Vorrat: kg wird g, l wird ml, Packungen mit bekanntem Inhalt werden aufgelöst
export function basis(anzahl, einheit, packung) {
  if (einheit === 'Pkg' && packung?.anzahl) {
    return basis(anzahl * packung.anzahl, packung.einheit);
  }
  const ziel = { kg: 'g', l: 'ml' }[einheit] ?? einheit;
  return { anzahl: Math.max(Math.round(umrechnen(anzahl, einheit, ziel) * 100) / 100, 0.01), einheit: ziel };
}

// Für die Anzeige: ab 1000 g bzw. ml in kg bzw. l
export function anzeige({ anzahl, einheit }) {
  const gross = { g: 'kg', ml: 'l' }[einheit];
  return gross && anzahl >= 1000
    ? { anzahl: Number(anzahl) / 1000, einheit: gross }
    : { anzahl: Number(anzahl), einheit };
}

// Unterteile wie Zehen oder Zweige lassen sich nicht mit dem Vorrat verrechnen
const TEILE = /^(Zehe|Zweig|Stiel|Scheibe|Blatt)/i;

// Nur Mengen in echten Einheiten lassen sich mit dem Vorrat verrechnen
const istMessbar = (zutat) => zutat.anzahl != null && !TEILE.test(zutat.hinweis ?? '')
  && ['Stk', 'Pkg', 'g', 'kg', 'ml', 'l'].includes(zutat.einheit);

// Vergleicht eine Rezeptzutat mit dem Vorrat.
// status: da, fehlt, wenig oder pruefen (vorhanden, aber nicht vergleichbar)
// kauf: was auf die Einkaufsliste gehört; anzahl null = ohne Menge
export function pruefe(zutat, bestand, packung) {
  const messbar = istMessbar(zutat);
  const brauche = messbar ? basis(Number(zutat.anzahl), zutat.einheit, packung) : null;
  const ganz = (anzahl, einheit) => ({
    anzahl: einheit === 'Stk' || einheit === 'Pkg'
      ? Math.ceil(anzahl - 0.001) : Math.round(anzahl * 100) / 100,
    einheit,
  });
  const kauf = messbar ? ganz(brauche.anzahl, brauche.einheit) : { anzahl: null, einheit: null };
  if (!bestand.length) return { status: 'fehlt', kauf };
  if (!messbar) return { status: 'da', kauf };

  let summe = 0, unklar = false;
  for (const v of bestand) {
    const wert = umrechnen(Number(v.anzahl), v.einheit, brauche.einheit, packung);
    if (wert == null) unklar = true;
    else summe += wert;
  }
  if (summe >= brauche.anzahl - 0.001) return { status: 'da', kauf };
  if (unklar) return { status: 'pruefen', kauf };
  return { status: 'wenig', kauf: ganz(brauche.anzahl - summe, brauche.einheit) };
}

// Verteilt den Verbrauch einer Zutat auf die Einträge im Vorrat (höchstens bis null).
// Gibt je betroffenem Eintrag { id, einheit, weg, rest } zurück.
export function abbuchung(zutat, bestand, packung) {
  if (!istMessbar(zutat)) return [];
  let offen = basis(Number(zutat.anzahl), zutat.einheit, packung);
  const posten = [];
  for (const v of bestand) {
    const brauche = umrechnen(offen.anzahl, offen.einheit, v.einheit, packung);
    if (brauche == null) continue;
    const da = Number(v.anzahl);
    const weg = Math.round(Math.min(da, brauche) * 100) / 100;
    if (weg <= 0) continue;
    posten.push({ id: v.id, einheit: v.einheit, weg, rest: Math.round((da - weg) * 100) / 100 });
    if (brauche - weg < 0.005) break;
    offen = { anzahl: brauche - weg, einheit: v.einheit };
  }
  return posten;
}

// Fasst die Zutaten mehrerer Gerichte je Artikel zusammen, damit der Vorrat nur einmal zählt.
// packungVon(produktId) liefert die Packungsgröße. Nicht messbare Mengen (EL, Zehen, ...)
// zählen nur, wenn es für den Artikel sonst keine Menge gibt.
export function summiere(zutaten, packungVon) {
  const artikel = new Map();
  for (const z of zutaten) {
    const a = artikel.get(z.produkt_id) ?? { mengen: [], ohne: [] };
    artikel.set(z.produkt_id, a);
    if (!istMessbar(z)) {
      a.ohne.push(z);
      continue;
    }
    const p = packungVon(z.produkt_id);
    const neu = basis(Number(z.anzahl), z.einheit, p);
    let passt = false;
    for (const m of a.mengen) {
      const wert = umrechnen(neu.anzahl, neu.einheit, m.einheit, p);
      if (wert == null) continue;
      m.anzahl = Math.round((m.anzahl + wert) * 100) / 100;
      passt = true;
      break;
    }
    if (!passt) a.mengen.push(neu);
  }
  return [...artikel].flatMap(([produkt_id, a]) => {
    if (a.mengen.length) {
      return a.mengen.map((m) => ({ id: `${produkt_id} ${m.einheit}`, produkt_id, ...m, hinweis: null }));
    }
    // "nach Geschmack" nur dann, wenn kein Gericht den Artikel fest braucht
    const z = a.ohne.find((x) => !/nach Geschmack/.test(x.hinweis ?? '')) ?? a.ohne[0];
    return [{ id: produkt_id, produkt_id, anzahl: null, einheit: null, hinweis: z.hinweis }];
  });
}

// Was von einem Artikel auf der Liste zurückgenommen werden kann, wenn sich der Plan ändert.
// bedarf: was die geplanten Gerichte noch brauchen ([{ anzahl, einheit }]), leer = nichts.
// Gibt null (bleibt), { loeschen: true } oder { anzahl, plan_anzahl } zurück.
// Selbst Eingetragenes wird nie abgezogen.
export function ruecknahme(eintrag, bedarf, packung) {
  const plan = eintrag.plan_anzahl == null ? null : Number(eintrag.plan_anzahl);
  if (!bedarf.length && eintrag.anzahl == null) return eintrag.aus_plan ? { loeschen: true } : null;
  if (plan == null) return null;

  let brauche = 0;
  for (const m of bedarf) {
    const wert = m.anzahl == null ? null : umrechnen(Number(m.anzahl), m.einheit, eintrag.einheit, packung);
    if (wert == null) return null; // nicht vergleichbar: lieber stehen lassen
    brauche += wert;
  }
  if (eintrag.einheit === 'Stk' || eintrag.einheit === 'Pkg') brauche = Math.ceil(brauche - 0.001);

  const selbst = Number(eintrag.anzahl) - plan;
  const neu = Math.max(0, Math.round((brauche - selbst) * 100) / 100);
  if (neu >= plan - 0.005) return null;
  const anzahl = Math.round((selbst + neu) * 100) / 100;
  return anzahl > 0 ? { anzahl, plan_anzahl: neu || null } : { loeschen: true };
}

// Rechnet Zutaten auf andere Portionen um. basis = Portionen laut Rezept;
// fehlt eine der beiden Angaben, bleibt alles wie es ist.
export function skaliere(zutaten, portionen, basis) {
  const faktor = portionen && basis ? Number(portionen) / Number(basis) : 1;
  if (faktor === 1) return zutaten;
  return zutaten.map((z) => (z.anzahl == null ? z
    : { ...z, anzahl: Math.max(Math.round(Number(z.anzahl) * faktor * 100) / 100, 0.01) }));
}
