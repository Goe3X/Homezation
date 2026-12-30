-- Prüft die Regeln des Essensplans. Ändert nichts (Rollback am Ende).
begin;
insert into public.haushalte (id, name) values ('00000000-0000-0000-0000-0000000000f2', 'Test');
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000f2';
  r uuid;
begin
  insert into public.rezepte (haushalt_id, name) values (h, 'Suppe') returning id into r;
  insert into public.essensplan (haushalt_id, datum, rezept_id) values (h, '2030-01-01', r);
  insert into public.essensplan (haushalt_id, datum, notiz) values (h, '2030-01-02', 'Reste');
  begin
    insert into public.essensplan (haushalt_id, datum, notiz) values (h, '2030-01-01', 'doppelt');
    raise exception 'zwei Einträge je Tag';
  exception when unique_violation then null;
  end;
  begin
    insert into public.essensplan (haushalt_id, datum) values (h, '2030-01-03');
    raise exception 'leerer Eintrag';
  exception when check_violation then null;
  end;
  update public.essensplan set portionen = 2.5 where haushalt_id = h and rezept_id = r;
  begin
    update public.essensplan set portionen = 2.3 where haushalt_id = h and rezept_id = r;
    raise exception 'ungültige Portionen';
  exception when check_violation then null;
  end;
  delete from public.rezepte where id = r;
  assert (select count(*) from public.essensplan where haushalt_id = h) = 1, 'Rezept gelöscht';
  assert not has_table_privilege('anon', 'public.essensplan', 'select'), 'anon darf lesen';
  assert (select relrowsecurity from pg_class where oid = 'public.essensplan'::regclass), 'RLS aus';
  raise notice 'PLAN_OK';
end $$;
rollback;

-- Herkunft der Mengen auf der Einkaufsliste und Einstellungen
begin;
insert into public.haushalte (id, name) values ('00000000-0000-0000-0000-0000000000f3', 'Test');
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000f3';
  a uuid;
begin
  insert into public.artikel (haushalt_id, name, anzahl, einheit, plan_anzahl, aus_plan)
    values (h, 'Lauch', 4, 'Stk', 4, true) returning id into a;
  update public.artikel set anzahl = 2 where id = a;
  assert (select plan_anzahl from public.artikel where id = a) = 2, 'Anteil größer als Menge';
  update public.artikel set einheit = 'g' where id = a;
  assert (select plan_anzahl is null and not aus_plan from public.artikel where id = a), 'Einheit gewechselt';
  update public.artikel set plan_anzahl = 1, aus_plan = true where id = a;
  update public.artikel set erledigt_am = now() where id = a;
  assert (select plan_anzahl is null and not aus_plan from public.artikel where id = a), 'gekauft';
  insert into public.einstellungen (haushalt_id, einkaufstag) values (h, 6);
  begin
    update public.einstellungen set einkaufstag = 7 where haushalt_id = h;
    raise exception 'ungültiger Wochentag';
  exception when check_violation then null;
  end;
  assert not has_table_privilege('anon', 'public.einstellungen', 'select'), 'anon darf lesen';
  raise notice 'PLANLISTE_OK';
end $$;
rollback;
