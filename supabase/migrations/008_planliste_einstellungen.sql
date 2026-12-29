-- Merkt, was der Essensplan auf die Einkaufsliste gesetzt hat
alter table public.artikel
  add column plan_anzahl numeric(8,2) check (plan_anzahl > 0),  -- Anteil aus dem Plan
  add column aus_plan boolean not null default false;           -- vom Plan angelegt

create function private.pflege_planmenge() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Gekauftes verliert die Herkunft
  if new.erledigt_am is not null then
    new.plan_anzahl := null;
    new.aus_plan := false;
  elsif tg_op = 'UPDATE' then
    if new.einheit is distinct from old.einheit then
      new.plan_anzahl := null;
      new.aus_plan := false;
    elsif new.plan_anzahl > new.anzahl then
      new.plan_anzahl := new.anzahl;
    end if;
  end if;
  return new;
end $$;
create trigger artikel_planmenge before insert or update on public.artikel
  for each row execute function private.pflege_planmenge();

-- Einstellungen je Haushalt
create table public.einstellungen (
  haushalt_id uuid primary key references public.haushalte(id) on delete cascade,
  einkaufstag smallint check (einkaufstag between 0 and 6)  -- 0 = Sonntag, leer = keiner
);
revoke all on public.einstellungen from anon, authenticated;
grant select, insert, update, delete on public.einstellungen to authenticated;
alter table public.einstellungen enable row level security;
create policy einstellungen_mitglieder on public.einstellungen for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));
