-- Artikelstamm: merkt je Artikel Einheit, Kategorie, Geschäft und Packungsgröße
create table public.produkte (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  einheit text check (einheit in ('Stk','Pkg','g','kg','ml','l')),
  kategorie_id uuid,
  geschaeft_id uuid,
  packung_anzahl numeric(8,2) check (packung_anzahl > 0),
  packung_einheit text check (packung_einheit in ('Stk','g','kg','ml','l')),
  unique (haushalt_id, id),
  foreign key (haushalt_id, kategorie_id) references public.kategorien (haushalt_id, id) on delete set null (kategorie_id),
  foreign key (haushalt_id, geschaeft_id) references public.geschaefte (haushalt_id, id) on delete set null (geschaeft_id)
);
create unique index produkte_name on public.produkte (haushalt_id, lower(name));

revoke all on public.produkte from anon, authenticated;
grant select, insert, update, delete on public.produkte to authenticated;
alter table public.produkte enable row level security;
create policy produkte_mitglieder on public.produkte for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));

alter table public.artikel
  add column produkt_id uuid,
  add foreign key (haushalt_id, produkt_id) references public.produkte (haushalt_id, id) on delete set null (produkt_id);
create index on public.artikel (haushalt_id, produkt_id);

-- Der Stamm pflegt sich selbst, sobald ein Artikel angelegt oder geändert wird
create function private.merke_produkt() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.produkte as p (haushalt_id, name, einheit, kategorie_id, geschaeft_id)
  values (new.haushalt_id, trim(new.name), new.einheit, new.kategorie_id, new.geschaeft_id)
  on conflict (haushalt_id, lower(name)) do update set
    einheit = coalesce(excluded.einheit, p.einheit),
    -- beim Bearbeiten darf man Kategorie und Geschäft auch wieder leeren
    kategorie_id = case when tg_op = 'UPDATE' then excluded.kategorie_id
                        else coalesce(excluded.kategorie_id, p.kategorie_id) end,
    geschaeft_id = case when tg_op = 'UPDATE' then excluded.geschaeft_id
                        else coalesce(excluded.geschaeft_id, p.geschaeft_id) end
  returning p.id into new.produkt_id;
  return new;
end $$;

-- Nach dem Umbenennen: ungenutzten alten Eintrag (z. B. Tippfehler) entfernen
create function private.raeume_produkt_auf() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.produkte p
  where p.id = old.produkt_id
    and not exists (select 1 from public.artikel a where a.produkt_id = p.id);
  return null;
end $$;

create trigger artikel_merke_produkt
  before insert or update of name, einheit, kategorie_id, geschaeft_id on public.artikel
  for each row execute function private.merke_produkt();
create trigger artikel_raeume_produkt_auf
  after update on public.artikel
  for each row when (old.produkt_id is distinct from new.produkt_id)
  execute function private.raeume_produkt_auf();

-- Vorhandene Artikel in den Stamm übernehmen
update public.artikel set name = name;
