import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);

let haushaltId = null;
let artikel = [], geschaefte = [], kategorien = [];
let kanal = null;

function melde(text) {
  $('meldung').textContent = text;
  $('meldung').hidden = !text;
}

// Führt eine Supabase-Abfrage aus; Fehler werden angezeigt.
async function frage(anfrage) {
  const { data, error } = await anfrage;
  if (error) {
    melde('Das hat nicht geklappt: ' + error.message);
    throw error;
  }
  return data;
}

function element(tag, text, klasse) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
}

async function laden() {
  [artikel, geschaefte, kategorien] = await Promise.all([
    frage(db.from('artikel').select('*').order('erstellt_am')),
    frage(db.from('geschaefte').select('id,name').order('name')),
    frage(db.from('kategorien').select('id,name').order('name')),
  ]);
  melde('');
  zeichneAuswahl($('geschaeft'), geschaefte, 'Geschäft');
  zeichneAuswahl($('kategorie'), kategorien, 'Kategorie');
  zeichneListe();
}

function zeichneAuswahl(select, eintraege, titel) {
  const bisher = select.value;
  select.replaceChildren(
    new Option(titel + ' (egal)', ''),
    ...eintraege.map((e) => new Option(e.name, e.id)),
    new Option('+ Neu …', 'neu'),
  );
  if (eintraege.some((e) => e.id === bisher)) select.value = bisher;
}

// Gruppiert nach einem Feld; Reihenfolge wie in "gruppen", ohne Zuordnung zuletzt.
function gruppiere(zeilen, feld, gruppen, ohne) {
  return [...gruppen, { id: null, name: ohne }]
    .map((g) => [g.name, zeilen.filter((z) => z[feld] === g.id)])
    .filter(([, z]) => z.length);
}

function zeichneListe() {
  const offen = artikel.filter((a) => !a.erledigt_am);
  const liste = $('liste');
  liste.replaceChildren();
  if (!offen.length) liste.append(element('p', 'Alles eingekauft.', 'leer'));

  for (const [geschaeft, imGeschaeft] of gruppiere(offen, 'geschaeft_id', geschaefte, 'Egal wo')) {
    liste.append(element('h2', geschaeft));
    for (const [kategorie, zeilen] of gruppiere(imGeschaeft, 'kategorie_id', kategorien, 'Ohne Kategorie')) {
      liste.append(element('h3', kategorie), ...zeilen.map(zeile));
    }
  }

  const gekauft = artikel
    .filter((a) => a.erledigt_am)
    .sort((a, b) => b.erledigt_am.localeCompare(a.erledigt_am))
    .slice(0, 20);
  $('zuletzt').hidden = !gekauft.length;
  $('chips').replaceChildren(...gekauft.map((a) => {
    const chip = element('button', '+ ' + a.name);
    chip.type = 'button';
    chip.onclick = () => aendere(a.id, { erledigt_am: null });
    return chip;
  }));
}

function zeile(a) {
  const div = element('div', '', 'zeile');
  const label = element('label');
  const haken = element('input');
  haken.type = 'checkbox';
  haken.onchange = () => aendere(a.id, { erledigt_am: new Date().toISOString() });
  label.append(haken, element('span', a.name), element('small', a.menge));

  const weg = element('button', '✕', 'leise');
  weg.type = 'button';
  weg.setAttribute('aria-label', a.name + ' löschen');
  weg.onclick = async () => {
    if (!confirm(`"${a.name}" löschen?`)) return;
    await frage(db.from('artikel').delete().eq('id', a.id));
    await laden();
  };
  div.append(label, weg);
  return div;
}

async function aendere(id, werte) {
  await frage(db.from('artikel').update(werte).eq('id', id));
  await laden();
}

$('neu').onsubmit = async (ev) => {
  ev.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  const werte = {
    menge: $('menge').value.trim() || null,
    geschaeft_id: $('geschaeft').value || null,
    kategorie_id: $('kategorie').value || null,
    erledigt_am: null,
  };
  // Bekannten Artikel wiederverwenden statt doppelt anlegen
  const da = artikel.find((a) => a.name.toLowerCase() === name.toLowerCase());
  if (da) {
    werte.geschaeft_id ??= da.geschaeft_id;
    werte.kategorie_id ??= da.kategorie_id;
    await aendere(da.id, werte);
  } else {
    await frage(db.from('artikel').insert({ ...werte, name, haushalt_id: haushaltId }));
    await laden();
  }
  $('name').value = $('menge').value = '';
  $('name').focus();
};

async function neuerEintrag(select, tabelle, titel) {
  if (select.value !== 'neu') return;
  select.value = '';
  const name = prompt(titel)?.trim();
  if (!name) return;
  const zeile = await frage(db.from(tabelle).insert({ name, haushalt_id: haushaltId }).select().single());
  await laden();
  select.value = zeile.id;
}
$('geschaeft').onchange = () => neuerEintrag($('geschaeft'), 'geschaefte', 'Name des Geschäfts');
$('kategorie').onchange = () => neuerEintrag($('kategorie'), 'kategorien', 'Name der Kategorie');

$('login').onsubmit = async (ev) => {
  ev.preventDefault();
  melde('');
  const { error } = await db.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('passwort').value,
  });
  if (error) melde('Anmeldung fehlgeschlagen: ' + error.message);
};

$('logout').onclick = () => db.auth.signOut();

async function start(session) {
  $('login').hidden = !!session;
  $('app').hidden = !session;
  if (!session) {
    haushaltId = null;
    if (kanal) db.removeChannel(kanal);
    kanal = null;
    $('liste').replaceChildren();
    $('chips').replaceChildren();
    return;
  }
  if (haushaltId) return;
  const [mitglied] = await frage(db.from('mitglieder').select('haushalt_id').eq('user_id', session.user.id));
  if (!mitglied) return melde('Dieser Benutzer gehört zu keinem Haushalt.');
  haushaltId = mitglied.haushalt_id;
  await laden();
  // Live-Sync: bei jeder Änderung an der Liste neu laden
  kanal = db.channel('artikel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'artikel' }, laden)
    .subscribe();
}

// setTimeout: im Auth-Callback selbst dürfen keine Abfragen laufen
db.auth.onAuthStateChange((_ereignis, session) => setTimeout(() => start(session), 0));

// iOS trennt die Verbindung im Hintergrund, daher beim Zurückkehren neu laden
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && haushaltId) laden();
});
