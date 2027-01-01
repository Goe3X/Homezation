-- Legt einen weiteren Haushalt mit Standard-Kategorien und Geschäften an.
-- Vorher die Benutzer im Supabase-Dashboard anlegen (Authentication > Users).
-- Name, E-Mail-Adressen und Namen anpassen, dann im SQL Editor ausführen.
-- Echte Adressen nicht committen.
do $$
declare
  haushalt_name constant text := 'Testhaushalt';
  h uuid;
  n int;
  erwartet int;
begin
  create temp table neue (email text, name text) on commit drop;
  insert into neue values
    ('test@example.com', 'Test');

  if exists (select 1 from public.haushalte where name = haushalt_name) then
    raise exception 'Den Haushalt "%" gibt es schon', haushalt_name;
  end if;
  -- die App zeigt je Benutzer nur einen Haushalt
  if exists (select 1 from neue join auth.users u on lower(u.email) = lower(neue.email)
             join public.mitglieder m on m.user_id = u.id) then
    raise exception 'Ein Benutzer gehört schon zu einem Haushalt';
  end if;

  insert into public.haushalte (name) values (haushalt_name) returning id into h;

  insert into public.mitglieder (haushalt_id, user_id, name)
  select h, u.id, neue.name from neue join auth.users u on lower(u.email) = lower(neue.email);
  get diagnostics n = row_count;
  select count(*) into erwartet from neue;
  if n <> erwartet then
    raise exception 'Nur % von % Benutzern gefunden, E-Mail-Adressen prüfen', n, erwartet;
  end if;

  insert into public.kategorien (haushalt_id, name, frisch)
  select h, k.name, k.frisch from (values
    ('Obst & Gemüse', true), ('Fleisch & Fisch', true), ('Brot & Gebäck', false),
    ('Milch & Kühlregal', false), ('Tiefkühl', false), ('Vorräte', false),
    ('Getränke', false), ('Drogerie', false), ('Sonstiges', false)) as k(name, frisch);

  insert into public.geschaefte (haushalt_id, name)
  select h, g from unnest(array['Billa', 'DM', 'Hofer']) as g;
end $$;
