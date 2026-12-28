-- Eigene Rezepte mit Zutaten (vorerst ohne Oberfläche in der App)
create table public.rezepte (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  portionen int check (portionen > 0),
  anleitung text,
  erstellt_am timestamptz not null default now(),
  unique (haushalt_id, id)
);
create unique index rezepte_name on public.rezepte (haushalt_id, lower(name));

create table public.rezept_zutaten (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  rezept_id uuid not null,
  produkt_id uuid not null,
  anzahl numeric(8,2) check (anzahl > 0),  -- leer = nach Geschmack
  einheit text check (einheit in ('Stk','Pkg','g','kg','ml','l','EL','TL','Prise')),
  hinweis text,
  foreign key (haushalt_id, rezept_id) references public.rezepte (haushalt_id, id) on delete cascade,
  foreign key (haushalt_id, produkt_id) references public.produkte (haushalt_id, id)
);
create index on public.rezept_zutaten (haushalt_id, rezept_id);
create index on public.rezept_zutaten (haushalt_id, produkt_id);

revoke all on public.rezepte, public.rezept_zutaten from anon, authenticated;
grant select, insert, update, delete on public.rezepte, public.rezept_zutaten to authenticated;
alter table public.rezepte enable row level security;
alter table public.rezept_zutaten enable row level security;
create policy rezepte_mitglieder on public.rezepte for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));
create policy rezept_zutaten_mitglieder on public.rezept_zutaten for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));

-- Zutaten dürfen beim Umbenennen eines Artikels nicht aus dem Stamm fallen
create or replace function private.raeume_produkt_auf() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.produkte p
  where p.id = old.produkt_id
    and not exists (select 1 from public.artikel a where a.produkt_id = p.id)
    and not exists (select 1 from public.vorrat v where v.produkt_id = p.id)
    and not exists (select 1 from public.rezept_zutaten z where z.produkt_id = p.id);
  return null;
end $$;
