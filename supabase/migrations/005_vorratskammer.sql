-- Vorratskammer: Bestand je Artikel, gerechnet in Stk, Pkg, g oder ml

-- false = dieser Artikel wird nicht im Vorrat geführt
alter table public.produkte add column vorrat_fuehren boolean not null default true;

create table public.vorrat (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  produkt_id uuid not null,
  anzahl numeric(10,2) not null check (anzahl > 0),
  einheit text not null check (einheit in ('Stk','Pkg','g','ml')),
  unique (haushalt_id, produkt_id, einheit),
  foreign key (haushalt_id, produkt_id) references public.produkte (haushalt_id, id) on delete cascade
);

revoke all on public.vorrat from anon, authenticated;
grant select, insert, update, delete on public.vorrat to authenticated;
alter table public.vorrat enable row level security;
create policy vorrat_mitglieder on public.vorrat for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));
alter publication supabase_realtime add table public.vorrat;

-- Gekauftes wird zugebucht
create function private.buche_vorrat() returns trigger
language plpgsql set search_path = '' as $$
declare
  p public.produkte;
  menge numeric := new.anzahl;
  e text := new.einheit;
begin
  select * into p from public.produkte where id = new.produkt_id;
  if not found or not p.vorrat_fuehren then return null; end if;

  if menge is null or e is null then  -- ohne Mengenangabe: eine Packung bzw. ein Stück
    menge := 1;
    e := case when p.packung_anzahl is null then 'Stk' else 'Pkg' end;
  end if;
  if e = 'Pkg' and p.packung_anzahl is not null and p.packung_einheit is not null then
    menge := menge * p.packung_anzahl;
    e := p.packung_einheit;
  end if;
  if e = 'kg' then menge := menge * 1000; e := 'g'; end if;
  if e = 'l' then menge := menge * 1000; e := 'ml'; end if;

  insert into public.vorrat as v (haushalt_id, produkt_id, anzahl, einheit)
  values (new.haushalt_id, p.id, menge, e)
  on conflict (haushalt_id, produkt_id, einheit) do update set anzahl = v.anzahl + excluded.anzahl;
  return null;
end $$;

create trigger artikel_buche_vorrat
  after update of erledigt_am on public.artikel
  for each row when (old.erledigt_am is null and new.erledigt_am is not null)
  execute function private.buche_vorrat();

-- Artikelstamm mit Bestand darf beim Umbenennen nicht wegfallen
create or replace function private.raeume_produkt_auf() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.produkte p
  where p.id = old.produkt_id
    and not exists (select 1 from public.artikel a where a.produkt_id = p.id)
    and not exists (select 1 from public.vorrat v where v.produkt_id = p.id);
  return null;
end $$;
