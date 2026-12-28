-- Prüft das Zubuchen in den Vorrat. Ändert nichts (Rollback am Ende).
begin;
insert into public.haushalte (id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Test');
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000f1';
  p uuid;
begin
  insert into public.artikel (haushalt_id, name, anzahl, einheit) values (h, 'Mehl', 1, 'kg');
  update public.artikel set erledigt_am = now() where haushalt_id = h and name = 'Mehl';
  select produkt_id into p from public.artikel where haushalt_id = h and name = 'Mehl';
  assert (select anzahl from public.vorrat where produkt_id = p and einheit = 'g') = 1000, 'kg in g';

  -- erneutes Speichern bucht nicht doppelt
  update public.artikel set erledigt_am = now() where haushalt_id = h and name = 'Mehl';
  assert (select anzahl from public.vorrat where produkt_id = p) = 1000, 'doppelt';

  update public.produkte set packung_anzahl = 500, packung_einheit = 'g' where id = p;
  update public.artikel set erledigt_am = null, anzahl = 2, einheit = 'Pkg' where haushalt_id = h and name = 'Mehl';
  update public.artikel set erledigt_am = now() where haushalt_id = h and name = 'Mehl';
  assert (select anzahl from public.vorrat where produkt_id = p) = 2000, 'Packungen';

  -- Umbenennen: Bestand bleibt erhalten
  update public.artikel set name = 'Dinkelmehl' where haushalt_id = h and name = 'Mehl';
  assert exists (select 1 from public.vorrat where produkt_id = p), 'Bestand verloren';

  update public.produkte set vorrat_fuehren = false where haushalt_id = h and name = 'Dinkelmehl';
  update public.artikel set erledigt_am = null where haushalt_id = h;
  update public.artikel set erledigt_am = now() where haushalt_id = h;
  assert (select count(*) from public.vorrat where haushalt_id = h) = 1, 'nicht geführt';
  raise notice 'VORRAT_OK';
end $$;
rollback;
