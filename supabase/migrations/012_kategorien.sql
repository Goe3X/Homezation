-- Kategorie, "vegetarisch" und Dauer je Rezept, bei den eigenen und im Kochbuch.
do $$
declare t text;
begin
  foreach t in array array['rezepte','kochbuch_rezepte'] loop
    execute format($f$alter table public.%I
      add column art text check (art in ('Nudeln','Fisch','Pfanne','Eintopf & Curry',
        'Aus dem Ofen','Süßes & Frühstück')),
      add column vegetarisch boolean not null default false,
      add column dauer smallint check (dauer > 0)$f$, t);
  end loop;
end $$;

create or replace function public.ins_kochbuch(p_rezept uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  r public.rezepte;
  ziel uuid;
begin
  if not private.ist_admin() then raise exception 'Nur für Admins'; end if;
  select * into r from public.rezepte where id = p_rezept;
  if not found then raise exception 'Rezept nicht gefunden'; end if;

  insert into public.kochbuch_rezepte as k (name, portionen, anleitung, art, vegetarisch, dauer)
  values (r.name, r.portionen, r.anleitung, r.art, r.vegetarisch, r.dauer)
  on conflict (lower(name)) do update
    set name = excluded.name, portionen = excluded.portionen,
        anleitung = excluded.anleitung, art = excluded.art,
        vegetarisch = excluded.vegetarisch, dauer = excluded.dauer, geaendert_am = now()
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
create or replace function public.kochbuch_uebernehmen(p_rezept uuid, p_haushalt uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  neu uuid;
begin
  insert into public.rezepte (haushalt_id, name, portionen, anleitung, art, vegetarisch, dauer)
  select p_haushalt, name, portionen, anleitung, art, vegetarisch, dauer from public.kochbuch_rezepte where id = p_rezept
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

