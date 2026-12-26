-- Einmalig im SQL Editor ausführen, NACHDEM beide Benutzer angelegt sind.
-- Vorher E-Mail-Adressen und Namen anpassen. Echte Adressen nicht committen.
do $$
declare
  h uuid;
  n int;
begin
  insert into public.haushalte (name) values ('Zuhause') returning id into h;

  insert into public.mitglieder (haushalt_id, user_id, name)
  select h, u.id, p.name
  from (values ('jan@example.com', 'Jan'),
               ('partnerin@example.com', 'Partnerin')) as p(email, name)
  join auth.users u on lower(u.email) = lower(p.email);

  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'Nur % von 2 Benutzern gefunden, E-Mail-Adressen prüfen', n;
  end if;
end $$;
