// Alle Zugriffe auf Supabase. Andere Dateien sprechen nur mit dieser.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

// Ohne Netz liefern die Lese-Abfragen den zuletzt geladenen Stand aus dem
// Gerätespeicher. Änderungen an Einkaufsliste und Artikelstamm werden gemerkt
// und später in derselben Reihenfolge gesendet; alles andere geht nur mit Netz.
const NETZ_FEHLER = 'Ohne Netz geht das gerade nicht.';
const WARTEN = 10000; // ms, dann gilt eine Anfrage bei schwachem Netz als gescheitert

const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: (url, o = {}) => fetch(url, { ...o, signal: o.signal ?? AbortSignal.timeout(WARTEN) }) },
});

function keinNetz() {
  const fehler = new Error(NETZ_FEHLER);
  fehler.ohneNetz = true;
  return fehler;
}

async function frage(anfrage) {
  if (!navigator.onLine) throw keinNetz();
  const { data, error, status } = await anfrage;
  if (!error) return data;
  if (status === 0 || error.name === 'AuthRetryableFetchError') throw keinNetz();
  if (status === 401 || status >= 500) error.spaeter = true; // erneut versuchen
  throw error;
}

// Gerätespeicher; fällt er aus, arbeitet die App ohne Zwischenstand
const PRAEFIX = 'hz:';
const hole = (name) => {
  try { return JSON.parse(localStorage.getItem(PRAEFIX + name) ?? 'undefined'); } catch { return undefined; }
};
const lege = (name, wert) => {
  try { localStorage.setItem(PRAEFIX + name, JSON.stringify(wert)); } catch {}
};
// beim Abmelden: nichts vom Haushalt auf dem Gerät lassen
const vergiss = () => {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PRAEFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {}
};

let offline = !navigator.onLine;
let hoerer = () => {}, beiVerlust = () => {};
const wartend = () => hole('wartet') ?? [];
const meldeNetz = () => hoerer(offline, hole('stand'), wartend().length);
const setzeNetz = (weg) => {
  offline = weg;
  meldeNetz();
};
addEventListener('offline', () => setzeNetz(true));
addEventListener('online', () => setzeNetz(false));

export const netz = {
  // fn(offline, Zeitpunkt des letzten geladenen Stands, Anzahl wartender Änderungen)
  beiWechsel: (fn) => { hoerer = fn; meldeNetz(); },
  // fn(Fehler), wenn die Datenbank eine gemerkte Änderung ablehnt
  beiVerlust: (fn) => { beiVerlust = fn; },
  wartend: () => wartend().length,
};

// Eine Änderung ist { tabelle, art: 'neu' | 'aendern' | 'loeschen', ids, werte }.
// So sieht der Gerätestand danach aus:
function wendeAn({ tabelle, art, ids, werte }) {
  let zeilen = hole(tabelle) ?? [];
  if (art === 'neu') {
    const produkt = (hole('produkte') ?? []).find((p) => p.name.toLowerCase() === werte.name.toLowerCase());
    zeilen = [...zeilen, { produkt_id: produkt?.id ?? null, ...werte }];
  } else if (art === 'aendern') zeilen = zeilen.map((z) => (ids.includes(z.id) ? { ...z, ...werte } : z));
  else zeilen = zeilen.filter((z) => !ids.includes(z.id));
  lege(tabelle, zeilen);
}

const fuehreAus = ({ tabelle, art, ids, werte }) => {
  const t = client.from(tabelle);
  if (art === 'neu') return frage(t.insert(werte));
  if (art === 'aendern') return frage(t.update(werte).in('id', ids).select());
  return frage(t.delete().in('id', ids));
};

// Neuer Artikel aus der Warteschlange: Hat inzwischen jemand denselben Namen
// angelegt, gilt die spätere Übertragung, statt einen zweiten Eintrag zu erzeugen.
async function sendeNeu(op) {
  const muster = op.werte.name.replace(/[\\%_]/g, '\\$&');
  const da = await frage(client.from('artikel').select('id')
    .eq('haushalt_id', op.werte.haushalt_id).ilike('name', muster));
  if (!da.length) return fuehreAus(op);
  if (da.some((z) => z.id === op.ids[0])) return; // kam schon an
  const { id, haushalt_id, erstellt_am, name, ...werte } = op.werte;
  await fuehreAus({ ...op, art: 'aendern', ids: [da[0].id], werte });
  // spätere Änderungen gelten dem vorhandenen Eintrag
  lege('wartet', wartend().map((o) => ({ ...o, ids: o.ids.map((x) => (x === id ? da[0].id : x)) })));
}

let sendet = null; // nur ein Sendelauf zugleich
function sende() {
  sendet ??= (async () => {
    let op;
    while (navigator.onLine && (op = wartend()[0])) {
      // ohne gültige Anmeldung würde die Datenbank alles ablehnen
      const { data } = await client.auth.getSession();
      if (!data.session) break;
      try {
        await (op.art === 'neu' ? sendeNeu(op) : fuehreAus(op));
      } catch (fehler) {
        if (fehler.ohneNetz || fehler.spaeter) break;
        beiVerlust(fehler); // sonst bliebe alles Weitere hängen
      }
      lege('wartet', wartend().slice(1));
      meldeNetz();
    }
  })().finally(() => { sendet = null; });
  return sendet;
}

// Sofort ändern, wenn es geht, sonst merken. Gibt die erste betroffene Zeile zurück.
async function aendere(tabelle, art, ids, werte) {
  const op = { tabelle, art, ids, werte };
  if (!wartend().length && navigator.onLine) {
    try {
      const zeilen = await fuehreAus(op);
      if (art === 'aendern' && !zeilen.length) throw new Error('Den Eintrag gibt es nicht mehr.');
      wendeAn(op);
      return zeilen?.[0];
    } catch (fehler) {
      if (!fehler.ohneNetz) throw fehler;
    }
  }
  // ohne lege(): ist der Speicher voll, soll der Fehler sichtbar werden
  localStorage.setItem(PRAEFIX + 'wartet', JSON.stringify([...wartend(), op]));
  wendeAn(op);
  setzeNetz(offline || !navigator.onLine);
  sende();
  return (hole(tabelle) ?? []).find((z) => z.id === ids[0]);
}

// Liest aus der Datenbank und merkt sich das Ergebnis für später
async function lesen(name, anfrage, merke = (neu) => neu) {
  // erst senden, was wartet; solange das nicht geht, gilt der Gerätestand
  const geaendert = () => (name === 'artikel' || name === 'produkte') && wartend().length;
  if (wartend().length) await sende();
  if (geaendert()) return hole(name) ?? [];
  try {
    const daten = await frage(anfrage());
    if (geaendert()) return hole(name) ?? []; // während des Ladens geändert
    lege(name, merke(daten));
    lege('stand', new Date().toISOString());
    if (offline) setzeNetz(false);
    return daten;
  } catch (fehler) {
    const alt = fehler.ohneNetz ? hole(name) : undefined;
    if (alt === undefined) throw fehler;
    setzeNetz(true);
    return alt;
  }
}

// Die gespeicherte Anmeldung von Supabase. Nötig, weil ohne Netz eine abgelaufene
// Sitzung nicht erneuert werden kann und die App sonst die Anmeldung zeigt.
const SITZUNG = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const gespeicherteSitzung = () => {
  try {
    const s = JSON.parse(localStorage.getItem(SITZUNG));
    return s?.user ? s : null;
  } catch { return null; }
};

export const auth = {
  anmelden: (email, password) => frage(client.auth.signInWithPassword({ email, password })),
  abmelden: async () => {
    if (!navigator.onLine) throw keinNetz();
    await sende();
    if (wartend().length) throw new Error('Es warten noch Änderungen. Bitte zuerst mit Netz senden.');
    vergiss();
    return client.auth.signOut();
  },
  passwortAendern: (password) => frage(client.auth.updateUser({ password })),
  beiWechsel: (fn) => {
    const vorab = gespeicherteSitzung();
    if (vorab) setTimeout(() => fn(vorab, 'GESPEICHERT'), 0);
    // setTimeout: im Auth-Callback selbst dürfen keine Abfragen laufen
    client.auth.onAuthStateChange((ereignis, session) => setTimeout(() => {
      if (ereignis === 'SIGNED_OUT') vergiss();
      fn(session ?? (ereignis === 'SIGNED_OUT' ? null : gespeicherteSitzung()), ereignis);
    }, 0));
  },
};

export async function haushaltVon(userId) {
  const [mitglied] = await lesen('mitglied-' + userId,
    () => client.from('mitglieder').select('haushalt_id').eq('user_id', userId));
  return mitglied?.haushalt_id ?? null;
}

// Eigener Haushalt und seine Mitglieder; fremde gibt die Datenbank nicht heraus
export const haushalt = {
  laden: async () => (await lesen('haushalte', () => client.from('haushalte').select('*')))[0],
  mitglieder: () => lesen('mitglieder', () => client.from('mitglieder').select('*').order('name')),
};

// Meldet Änderungen an einer Tabelle. Gibt eine Funktion zurück, die das Abo beendet.
function beobachte(tabelle, fn) {
  const kanal = client.channel(tabelle)
    .on('postgres_changes', { event: '*', schema: 'public', table: tabelle }, fn)
    .subscribe();
  return () => client.removeChannel(kanal);
}

export const artikel = {
  alle: () => lesen('artikel', () => client.from('artikel').select('*').order('erstellt_am')),
  // die id entsteht am Gerät, damit auch ohne Netz damit weitergearbeitet werden kann
  neu: (werte) => {
    const id = crypto.randomUUID();
    return aendere('artikel', 'neu', [id], {
      id, erstellt_am: new Date().toISOString(), geschaeft_id: null, kategorie_id: null,
      erledigt_am: null, wagen_geschaeft_id: null, ...werte,
    });
  },
  aendern: (id, werte) => aendere('artikel', 'aendern', [id], werte),
  // Alle übergebenen Artikel als gekauft markieren
  bezahlen: (ids) => aendere('artikel', 'aendern', ids, { erledigt_am: new Date().toISOString(), wagen_geschaeft_id: null }),
  loeschen: (id) => aendere('artikel', 'loeschen', [id]),
  beobachten: (fn) => beobachte('artikel', fn),
};

export const vorrat = {
  alle: () => lesen('vorrat', () => client.from('vorrat').select('*')),
  neu: (werte) => frage(client.from('vorrat').insert(werte)),
  aendern: (id, werte) => frage(client.from('vorrat').update(werte).eq('id', id)),
  loeschen: (id) => frage(client.from('vorrat').delete().eq('id', id)),
  beobachten: (fn) => beobachte('vorrat', fn),
};

// Artikelstamm, wird von der Datenbank beim Speichern eines Artikels gefüllt
export const produkte = {
  alle: () => lesen('produkte', () => client.from('produkte').select('*').order('name')),
  neu: (werte) => frage(client.from('produkte').insert(werte).select().single()),
  // ohne id: offline angelegter Artikel, den Stamm-Eintrag gibt es noch nicht
  aendern: async (id, werte) => (id ? aendere('produkte', 'aendern', [id], werte) : undefined),
};

export const rezepte = {
  alle: () => lesen('rezepte', () => client.from('rezepte').select('*').order('name')),
  zutaten: () => lesen('rezept_zutaten', () => client.from('rezept_zutaten').select('*')),
  // id = null legt an; Rezept und Zutaten werden zusammen gespeichert. Gibt die id zurück.
  speichern: (haushaltId, id, rezept, zutaten) => frage(client.rpc('rezept_speichern',
    { p_haushalt: haushaltId, p_id: id, p_rezept: rezept, p_zutaten: zutaten })),
  loeschen: (id) => frage(client.from('rezepte').delete().eq('id', id)),
};

// Für alle Haushalte; ändern dürfen nur Admins (prüft die Datenbank)
export const kochbuch = {
  alle: () => lesen('kochbuch', () => client.from('kochbuch_rezepte').select('*').order('name')),
  zutaten: () => lesen('kochbuch_zutaten', () => client.from('kochbuch_zutaten').select('*')),
  binAdmin: () => lesen('admin', () => client.rpc('bin_admin')),
  aufnehmen: (rezeptId) => frage(client.rpc('ins_kochbuch', { p_rezept: rezeptId })),
  uebernehmen: (id, haushaltId) => frage(client.rpc('kochbuch_uebernehmen', { p_rezept: id, p_haushalt: haushaltId })),
  loeschen: (id) => frage(client.from('kochbuch_rezepte').delete().eq('id', id)),
};

export const plan = {
  // gespeichert werden auch frühere Tage, die eine andere Ansicht geladen hat
  alle: async (ab) => (await lesen('essensplan', () => client.from('essensplan').select('*').gte('datum', ab),
    (neu) => [...(hole('essensplan') ?? []).filter((p) => p.datum < ab), ...neu])).filter((p) => p.datum >= ab),
  // ein Eintrag je Tag, ein vorhandener wird ersetzt
  setze: (werte) => frage(client.from('essensplan').upsert(werte, { onConflict: 'haushalt_id,datum' })),
  loeschen: (haushaltId, datum) => frage(client.from('essensplan').delete()
    .eq('haushalt_id', haushaltId).eq('datum', datum)),
  gekocht: (rezeptId, datum) => frage(client.from('essensplan')
    .update({ gekocht_am: new Date().toISOString() }).eq('rezept_id', rezeptId).eq('datum', datum)),
  beobachten: (fn) => beobachte('essensplan', fn),
};

// Eine Zeile je Haushalt
export const einstellungen = {
  laden: async () => (await lesen('einstellungen', () => client.from('einstellungen').select('*')))[0] ?? {},
  speichern: (werte) => frage(client.from('einstellungen').upsert(werte, { onConflict: 'haushalt_id' })),
};

// Geschäfte und Kategorien sind gleich aufgebaut
const stammliste = (tabelle) => ({
  alle: () => lesen(tabelle, () => client.from(tabelle).select('*').order('name')),
  neu: (werte) => frage(client.from(tabelle).insert(werte).select().single()),
});
export const geschaefte = stammliste('geschaefte');
export const kategorien = stammliste('kategorien');
