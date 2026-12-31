-- Prüft Rechte und Kopieren beim Kochbuch mit zwei Haushalten. Rollback am Ende.
begin;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into private.admins values ('00000000-0000-0000-0000-0000000000a1');
insert into public.haushalte (id, name) values
  ('00000000-0000-0000-0000-0000000000b1', 'Eins'), ('00000000-0000-0000-0000-0000000000b2', 'Zwei');
insert into public.mitglieder (haushalt_id, user_id, name) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'A'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'B');
insert into public.kategorien (haushalt_id, name) values
  ('00000000-0000-0000-0000-0000000000b1', 'Vorräte'), ('00000000-0000-0000-0000-0000000000b2', 'Vorräte');
insert into public.produkte (haushalt_id, name, einheit, kategorie_id)
  select haushalt_id, 'Linsen', 'g', id from public.kategorien where haushalt_id = '00000000-0000-0000-0000-0000000000b1';
insert into public.produkte (haushalt_id, name, einheit) values
  ('00000000-0000-0000-0000-0000000000b1', 'Salz', null),
  ('00000000-0000-0000-0000-0000000000b2', 'salz', 'Pkg');
insert into public.rezepte (id, haushalt_id, name, portionen, art, vegetarisch, dauer) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Suppe', 2,
   'Eintopf & Curry', true, 30);
insert into public.rezept_zutaten (haushalt_id, rezept_id, produkt_id, anzahl, einheit)
  select haushalt_id, '00000000-0000-0000-0000-0000000000c1', id,
    case name when 'Linsen' then 200 end, case name when 'Linsen' then 'g' end
  from public.produkte where haushalt_id = '00000000-0000-0000-0000-0000000000b1';

set local role authenticated;
-- Admin kopiert, zweimal ergibt keinen doppelten Eintrag
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
select public.ins_kochbuch('00000000-0000-0000-0000-0000000000c1');
select public.ins_kochbuch('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  assert public.bin_admin(), 'Admin nicht erkannt';
  assert (select count(*) from public.kochbuch_rezepte) = 1, 'doppelt';
  assert (select count(*) from public.kochbuch_zutaten) = 2, 'Zutaten';
end $$;

-- Anderer Haushalt: lesen und übernehmen ja, ändern nein
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare
  b uuid := (select id from public.kochbuch_rezepte);
  h constant uuid := '00000000-0000-0000-0000-0000000000b2';
  n int;
begin
  assert not public.bin_admin(), 'kein Admin';
  assert (select count(*) from public.rezepte) = 0, 'fremde Rezepte sichtbar';
  delete from public.kochbuch_rezepte; get diagnostics n = row_count;
  assert n = 0, 'Nicht-Admin löscht';
  update public.kochbuch_zutaten set produkt = 'x'; get diagnostics n = row_count;
  assert n = 0, 'Nicht-Admin ändert';
  begin
    insert into public.kochbuch_rezepte (name) values ('Fremd');
    raise exception 'Nicht-Admin legt an';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.kochbuch_uebernehmen(b, '00000000-0000-0000-0000-0000000000b1');
    raise exception 'in fremden Haushalt übernommen';
  exception when insufficient_privilege then null;
  end;
  perform public.kochbuch_uebernehmen(b, h);
  assert (select (art, vegetarisch, dauer) = ('Eintopf & Curry', true, 30::smallint) from public.rezepte), 'Kategorie fehlt';
  assert (select count(*) from public.rezept_zutaten) = 2, 'Kopie unvollständig';
  assert (select count(*) from public.produkte) = 2, 'vorhandener Artikel doppelt';
  assert (select einheit from public.produkte where name = 'salz') = 'Pkg', 'Artikel überschrieben';
  assert (select k.name from public.produkte p join public.kategorien k on k.id = p.kategorie_id
          where p.name = 'Linsen') = 'Vorräte', 'Kategorie';
  begin
    perform public.kochbuch_uebernehmen(b, h);
    raise exception 'Rezept doppelt';
  exception when unique_violation then null;
  end;
end $$;
reset role;
do $$ begin
  assert not has_table_privilege('anon', 'public.kochbuch_rezepte', 'select'), 'anon darf lesen';
  assert not has_function_privilege('anon', 'public.ins_kochbuch(uuid)', 'execute'), 'anon darf rufen';
  raise notice 'KOCHBUCH_OK';
end $$;
rollback;
