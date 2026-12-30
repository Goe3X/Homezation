-- Kochbuch für alle Haushalte. Lesen: alle Angemeldeten, ändern: nur Admins.
-- Zutaten stehen mit Namen darin, weil jeder Haushalt seinen eigenen Artikelstamm hat.

create table private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create function private.ist_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.admins where user_id = (select auth.uid())) $$;
revoke all on function private.ist_admin() from public;
grant execute on function private.ist_admin() to authenticated;

create table public.kochbuch_rezepte (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  portionen int check (portionen > 0),
  anleitung text,
  geaendert_am timestamptz not null default now()
);
create unique index kochbuch_name on public.kochbuch_rezepte (lower(name));

create table public.kochbuch_zutaten (
  id uuid primary key default gen_random_uuid(),
  rezept_id uuid not null references public.kochbuch_rezepte(id) on delete cascade,
  produkt text not null check (length(trim(produkt)) > 0),
  produkt_einheit text check (produkt_einheit in ('Stk','Pkg','g','kg','ml','l')),
  packung_anzahl numeric(8,2) check (packung_anzahl > 0),
  packung_einheit text check (packung_einheit in ('Stk','g','kg','ml','l')),
  kategorie text,
  frisch boolean,
  vorrat_fuehren boolean not null default true,
  anzahl numeric(8,2) check (anzahl > 0),
  einheit text check (einheit in ('Stk','Pkg','g','kg','ml','l','EL','TL','Prise')),
  hinweis text
);
create index on public.kochbuch_zutaten (rezept_id);

revoke all on public.kochbuch_rezepte, public.kochbuch_zutaten from anon, authenticated;
grant select, insert, update, delete on public.kochbuch_rezepte, public.kochbuch_zutaten to authenticated;

do $$
declare t text;
begin
  foreach t in array array['kochbuch_rezepte','kochbuch_zutaten'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_lesen', t);
    execute format('create policy %I on public.%I for insert to authenticated
      with check ((select private.ist_admin()))', t || '_neu', t);
    execute format('create policy %I on public.%I for update to authenticated
      using ((select private.ist_admin())) with check ((select private.ist_admin()))', t || '_aendern', t);
    execute format('create policy %I on public.%I for delete to authenticated
      using ((select private.ist_admin()))', t || '_loeschen', t);
  end loop;
end $$;

-- Damit die App weiß, ob sie die Admin-Knöpfe zeigt
create function public.bin_admin() returns boolean
language sql stable set search_path = ''
as $$ select private.ist_admin() $$;

-- Rezept eines Haushalts ins Kochbuch kopieren; gleicher Name wird ersetzt.
-- Läuft mit den Rechten des Aufrufers, die Policies gelten also.
create function public.ins_kochbuch(p_rezept uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  r public.rezepte;
  ziel uuid;
begin
  if not private.ist_admin() then raise exception 'Nur für Admins'; end if;
  select * into r from public.rezepte where id = p_rezept;
  if not found then raise exception 'Rezept nicht gefunden'; end if;

  insert into public.kochbuch_rezepte as k (name, portionen, anleitung)
  values (r.name, r.portionen, r.anleitung)
  on conflict (lower(name)) do update
    set name = excluded.name, portionen = excluded.portionen,
        anleitung = excluded.anleitung, geaendert_am = now()
  returning k.id into ziel;

  delete from public.kochbuch_zutaten where rezept_id = ziel;
  insert into public.kochbuch_zutaten (rezept_id, produkt, produkt_einheit, packung_anzahl,
    packung_einheit, kategorie, frisch, vorrat_fuehren, anzahl, einheit, hinweis)
  select ziel, p.name, p.einheit, p.packung_anzahl, p.packung_einheit, k.name,
    p.frisch, p.vorrat_fuehren, z.anzahl, z.einheit, z.hinweis
  from public.rezept_zutaten z
  join public.produkte p on p.id = z.produkt_id
  left join public.kategorien k on k.id = p.kategorie_id
  where z.rezept_id = r.id;
  return ziel;
end $$;

-- Kopie eines Kochbuch-Rezepts im Haushalt anlegen. Vorhandene Artikel bleiben,
-- wie sie sind; fehlende werden angelegt (ohne Geschäft).
create function public.kochbuch_uebernehmen(p_rezept uuid, p_haushalt uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  neu uuid;
begin
  insert into public.rezepte (haushalt_id, name, portionen, anleitung)
  select p_haushalt, name, portionen, anleitung from public.kochbuch_rezepte where id = p_rezept
  returning id into neu;
  if neu is null then raise exception 'Rezept nicht gefunden'; end if;

  insert into public.produkte (haushalt_id, name, einheit, packung_anzahl, packung_einheit,
    kategorie_id, frisch, vorrat_fuehren)
  select distinct on (lower(z.produkt)) p_haushalt, z.produkt, z.produkt_einheit, z.packung_anzahl,
    z.packung_einheit, k.id, z.frisch, z.vorrat_fuehren
  from public.kochbuch_zutaten z
  left join public.kategorien k on k.haushalt_id = p_haushalt and k.name = z.kategorie
  where z.rezept_id = p_rezept
  on conflict (haushalt_id, lower(name)) do nothing;

  insert into public.rezept_zutaten (haushalt_id, rezept_id, produkt_id, anzahl, einheit, hinweis)
  select p_haushalt, neu, p.id, z.anzahl, z.einheit, z.hinweis
  from public.kochbuch_zutaten z
  join public.produkte p on p.haushalt_id = p_haushalt and lower(p.name) = lower(z.produkt)
  where z.rezept_id = p_rezept;
  return neu;
end $$;

revoke all on function public.bin_admin(), public.ins_kochbuch(uuid),
  public.kochbuch_uebernehmen(uuid, uuid) from public, anon;
grant execute on function public.bin_admin(), public.ins_kochbuch(uuid),
  public.kochbuch_uebernehmen(uuid, uuid) to authenticated;
