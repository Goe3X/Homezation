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
  delete from public.rezepte where id = r;
  assert (select count(*) from public.essensplan where haushalt_id = h) = 1, 'Rezept gelöscht';
  assert not has_table_privilege('anon', 'public.essensplan', 'select'), 'anon darf lesen';
  assert (select relrowsecurity from pg_class where oid = 'public.essensplan'::regclass), 'RLS aus';
  raise notice 'PLAN_OK';
end $$;
rollback;
