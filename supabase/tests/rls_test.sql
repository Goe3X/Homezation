-- Prüft, dass Fremde nichts sehen oder ändern. Alles wird zurückgerollt.
-- Im SQL Editor als Ganzes ausführen; Erfolg = keine Fehlermeldung.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'mitglied@test.invalid'),
  ('00000000-0000-0000-0000-00000000000b', 'fremd@test.invalid');
insert into public.haushalte (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Test');
insert into public.mitglieder (haushalt_id, user_id, name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'M');

-- Mitglied: darf schreiben und lesen
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
insert into public.artikel (haushalt_id, name) values ('10000000-0000-0000-0000-000000000001', 'Milch');
do $$ begin
  assert (select count(*) from public.artikel where haushalt_id = '10000000-0000-0000-0000-000000000001') = 1, 'Mitglied sieht Artikel nicht';
end $$;

-- Fremder: sieht nichts, ändert nichts
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$
declare n int;
begin
  assert (select count(*) from public.artikel) = 0, 'Fremder sieht Artikel';
  assert (select count(*) from public.produkte) = 0, 'Fremder sieht Artikelstamm';
  assert (select count(*) from public.haushalte) = 0, 'Fremder sieht Haushalte';
  assert (select count(*) from public.mitglieder) = 0, 'Fremder sieht Mitglieder';
  update public.artikel set name = 'x';
  get diagnostics n = row_count;
  assert n = 0, 'Fremder ändert Artikel';
  begin
    insert into public.artikel (haushalt_id, name) values ('10000000-0000-0000-0000-000000000001', 'x');
    raise exception 'Fremder darf einfügen';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.mitglieder (haushalt_id, user_id, name)
    values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x');
    raise exception 'Fremder kann sich selbst hinzufügen';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Ohne Anmeldung: kein Zugriff
set local role anon;
do $$ begin
  perform 1 from public.artikel;
  raise exception 'Anonym hat Zugriff';
exception when insufficient_privilege then null;
end $$;

rollback;
