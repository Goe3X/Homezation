-- Prüft rezept_speichern: anlegen, ändern, nur im eigenen Haushalt. Rollback am Ende.
begin;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into public.haushalte (id, name) values
  ('00000000-0000-0000-0000-0000000000b1', 'Eins'), ('00000000-0000-0000-0000-0000000000b2', 'Zwei');
insert into public.mitglieder (haushalt_id, user_id, name) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'A'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'B');
insert into public.produkte (haushalt_id, name, einheit) values
  ('00000000-0000-0000-0000-0000000000b1', 'Salz', null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000b1';
  r uuid;
begin
  r := public.rezept_speichern(h, null, '{"name":" Suppe ","portionen":2,"vegetarisch":true}',
    '[{"name":"Linsen","anzahl":200,"einheit":"g"},{"name":"salz","hinweis":"nach Geschmack"},{"name":"Öl","anzahl":1,"einheit":"EL"}]');
  assert (select name from public.rezepte where id = r) = 'Suppe', 'Name';
  assert (select count(*) from public.rezept_zutaten where rezept_id = r) = 3, 'Zutaten';
  assert (select count(*) from public.produkte) = 3, 'Artikel doppelt';
  assert (select einheit from public.produkte where name = 'Öl') is null, 'EL in den Stamm';
  perform public.rezept_speichern(h, r, '{"name":"Linsensuppe","portionen":4,"dauer":25}',
    '[{"name":"Linsen","anzahl":400,"einheit":"g"}]');
  assert (select (name, portionen, dauer, vegetarisch) = ('Linsensuppe', 4, 25::smallint, false)
          from public.rezepte where id = r), 'nicht geändert';
  assert (select anzahl from public.rezept_zutaten where rezept_id = r) = 400, 'alte Zutaten';
  -- fehlerhafte Zutat: es bleibt alles beim Alten
  begin
    perform public.rezept_speichern(h, r, '{"name":"Kaputt"}', '[{"name":"Linsen","anzahl":-1}]');
    raise exception 'negative Menge';
  exception when check_violation then null;
  end;
  assert (select name from public.rezepte where id = r) = 'Linsensuppe', 'halb gespeichert';
  perform set_config('test.rezept', r::text, true);
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$ begin
  begin
    perform public.rezept_speichern('00000000-0000-0000-0000-0000000000b1', null, '{"name":"Fremd"}', '[]');
    raise exception 'in fremdem Haushalt angelegt';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.rezept_speichern('00000000-0000-0000-0000-0000000000b2',
      current_setting('test.rezept')::uuid, '{"name":"Fremd"}', '[]');
    raise exception 'fremdes Rezept geändert';
  exception when raise_exception then
    if sqlerrm <> 'Rezept nicht gefunden' then raise; end if;
  end;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.rezept_speichern(uuid,uuid,jsonb,jsonb)', 'execute'), 'anon darf rufen';
  raise notice 'REZEPT_OK';
end $$;
rollback;
