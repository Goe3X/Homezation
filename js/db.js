// Alle Zugriffe auf Supabase. Andere Dateien sprechen nur mit dieser.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

// Ohne Netz liefern die Lese-Abfragen den zuletzt geladenen Stand aus dem
// Gerätespeicher. Ändern geht nur mit Netz.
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
let hoerer = () => {};
const setzeNetz = (weg) => {
  offline = weg;
  hoerer(offline, hole('stand'));
};
addEventListener('offline', () => setzeNetz(true));
addEventListener('online', () => setzeNetz(false));

export const netz = {
  // fn(offline, Zeitpunkt des letzten geladenen Stands)
  beiWechsel: (fn) => { hoerer = fn; fn(offline, hole('stand')); },
};

// Liest aus der Datenbank und merkt sich das Ergebnis für später
async function lesen(name, anfrage, merke = (neu) => neu) {
  try {
    const daten = await frage(anfrage());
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

// Meldet Änderungen an einer Tabelle. Gibt eine Funktion zurück, die das Abo beendet.
function beobachte(tabelle, fn) {
  const kanal = client.channel(tabelle)
    .on('postgres_changes', { event: '*', schema: 'public', table: tabelle }, fn)
    .subscribe();
  return () => client.removeChannel(kanal);
}

export const artikel = {
  alle: () => lesen('artikel', () => client.from('artikel').select('*').order('erstellt_am')),
  neu: (werte) => frage(client.from('artikel').insert(werte)),
  aendern: (id, werte) => frage(client.from('artikel').update(werte).eq('id', id).select().single()),
  // Alle übergebenen Artikel als gekauft markieren
  bezahlen: (ids) => frage(client.from('artikel')
    .update({ erledigt_am: new Date().toISOString(), wagen_geschaeft_id: null }).in('id', ids)),
  loeschen: (id) => frage(client.from('artikel').delete().eq('id', id)),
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
  aendern: (id, werte) => frage(client.from('produkte').update(werte).eq('id', id)),
};

export const rezepte = {
  alle: () => lesen('rezepte', () => client.from('rezepte').select('*').order('name')),
  zutaten: () => lesen('rezept_zutaten', () => client.from('rezept_zutaten').select('*')),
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
