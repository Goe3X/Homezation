// Alle Zugriffe auf Supabase. Andere Dateien sprechen nur mit dieser.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

const client = createClient(SUPABASE_URL, SUPABASE_KEY);

async function frage(anfrage) {
  const { data, error } = await anfrage;
  if (error) throw error;
  return data;
}

export const auth = {
  anmelden: (email, password) => frage(client.auth.signInWithPassword({ email, password })),
  abmelden: () => client.auth.signOut(),
  passwortAendern: (password) => frage(client.auth.updateUser({ password })),
  // setTimeout: im Auth-Callback selbst dürfen keine Abfragen laufen
  beiWechsel: (fn) => client.auth.onAuthStateChange((ereignis, session) => setTimeout(() => fn(session, ereignis), 0)),
};

export async function haushaltVon(userId) {
  const [mitglied] = await frage(client.from('mitglieder').select('haushalt_id').eq('user_id', userId));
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
  alle: () => frage(client.from('artikel').select('*').order('erstellt_am')),
  neu: (werte) => frage(client.from('artikel').insert(werte)),
  aendern: (id, werte) => frage(client.from('artikel').update(werte).eq('id', id).select().single()),
  // Alle übergebenen Artikel als gekauft markieren
  bezahlen: (ids) => frage(client.from('artikel')
    .update({ erledigt_am: new Date().toISOString(), wagen_geschaeft_id: null }).in('id', ids)),
  loeschen: (id) => frage(client.from('artikel').delete().eq('id', id)),
  beobachten: (fn) => beobachte('artikel', fn),
};

export const vorrat = {
  alle: () => frage(client.from('vorrat').select('*')),
  neu: (werte) => frage(client.from('vorrat').insert(werte)),
  aendern: (id, werte) => frage(client.from('vorrat').update(werte).eq('id', id)),
  loeschen: (id) => frage(client.from('vorrat').delete().eq('id', id)),
  beobachten: (fn) => beobachte('vorrat', fn),
};

// Artikelstamm, wird von der Datenbank beim Speichern eines Artikels gefüllt
export const produkte = {
  alle: () => frage(client.from('produkte').select('*').order('name')),
  neu: (werte) => frage(client.from('produkte').insert(werte).select().single()),
  aendern: (id, werte) => frage(client.from('produkte').update(werte).eq('id', id)),
};

export const rezepte = {
  alle: () => frage(client.from('rezepte').select('*').order('name')),
  zutaten: () => frage(client.from('rezept_zutaten').select('*')),
};

// Für alle Haushalte; ändern dürfen nur Admins (prüft die Datenbank)
export const kochbuch = {
  alle: () => frage(client.from('kochbuch_rezepte').select('*').order('name')),
  zutaten: () => frage(client.from('kochbuch_zutaten').select('*')),
  binAdmin: () => frage(client.rpc('bin_admin')),
  aufnehmen: (rezeptId) => frage(client.rpc('ins_kochbuch', { p_rezept: rezeptId })),
  uebernehmen: (id, haushaltId) => frage(client.rpc('kochbuch_uebernehmen', { p_rezept: id, p_haushalt: haushaltId })),
  loeschen: (id) => frage(client.from('kochbuch_rezepte').delete().eq('id', id)),
};

export const plan = {
  alle: (ab) => frage(client.from('essensplan').select('*').gte('datum', ab)),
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
  laden: async () => (await frage(client.from('einstellungen').select('*')))[0] ?? {},
  speichern: (werte) => frage(client.from('einstellungen').upsert(werte, { onConflict: 'haushalt_id' })),
};

// Geschäfte und Kategorien sind gleich aufgebaut
const stammliste = (tabelle) => ({
  alle: () => frage(client.from(tabelle).select('*').order('name')),
  neu: (werte) => frage(client.from(tabelle).insert(werte).select().single()),
});
export const geschaefte = stammliste('geschaefte');
export const kategorien = stammliste('kategorien');
