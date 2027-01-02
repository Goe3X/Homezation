-- Rezept samt Zutaten in einem Schritt speichern (anlegen oder ändern).
-- Läuft mit den Rechten des Aufrufers, also nur im eigenen Haushalt.
-- p_rezept: { name, portionen, art, vegetarisch, dauer, anleitung }
-- p_zutaten: [{ name, anzahl, einheit, hinweis }]
create function public.rezept_speichern(p_haushalt uuid, p_id uuid, p_rezept jsonb, p_zutaten jsonb)
returns uuid
language plpgsql set search_path = '' as $$
declare
  ziel uuid := p_id;
  r public.rezepte := jsonb_populate_record(null::public.rezepte, p_rezept);
begin
  if p_id is null then
    insert into public.rezepte (haushalt_id, name, portionen, art, vegetarisch, dauer, anleitung)
    values (p_haushalt, trim(r.name), r.portionen, r.art, coalesce(r.vegetarisch, false), r.dauer, r.anleitung)
    returning id into ziel;
  else
    update public.rezepte set name = trim(r.name), portionen = r.portionen, art = r.art,
      vegetarisch = coalesce(r.vegetarisch, false), dauer = r.dauer, anleitung = r.anleitung
    where id = p_id and haushalt_id = p_haushalt;
    if not found then raise exception 'Rezept nicht gefunden'; end if;
  end if;

  -- unbekannte Artikel anlegen, vorhandene bleiben, wie sie sind
  insert into public.produkte (haushalt_id, name, einheit)
  select distinct on (lower(trim(z->>'name'))) p_haushalt, trim(z->>'name'),
    case when z->>'einheit' in ('Stk','Pkg','g','kg','ml','l') then z->>'einheit' end
  from jsonb_array_elements(p_zutaten) z
  on conflict (haushalt_id, lower(name)) do nothing;

  delete from public.rezept_zutaten where rezept_id = ziel;
  insert into public.rezept_zutaten (haushalt_id, rezept_id, produkt_id, anzahl, einheit, hinweis)
  select p_haushalt, ziel, p.id, (z.wert->>'anzahl')::numeric, z.wert->>'einheit', z.wert->>'hinweis'
  from jsonb_array_elements(p_zutaten) with ordinality z(wert, nr)
  join public.produkte p on p.haushalt_id = p_haushalt and lower(p.name) = lower(trim(z.wert->>'name'))
  order by z.nr;
  return ziel;
end $$;

revoke all on function public.rezept_speichern(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.rezept_speichern(uuid, uuid, jsonb, jsonb) to authenticated;
