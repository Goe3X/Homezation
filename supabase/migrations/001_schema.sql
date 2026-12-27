-- Homezation: Datenmodell und Row Level Security

create table public.haushalte (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  erstellt_am timestamptz not null default now()
);

create table public.mitglieder (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  unique (haushalt_id, user_id),
  unique (haushalt_id, id)
);

create table public.geschaefte (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  name text not null,
  unique (haushalt_id, name),
  unique (haushalt_id, id)
);

create table public.kategorien (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  name text not null,
  unique (haushalt_id, name),
  unique (haushalt_id, id)
);

-- Reihenfolge der Kategorien je Geschäft (Weg durch den Laden)
create table public.kategorie_reihenfolge (
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  geschaeft_id uuid not null,
  kategorie_id uuid not null,
  position int not null,
  primary key (geschaeft_id, kategorie_id),
  foreign key (haushalt_id, geschaeft_id) references public.geschaefte (haushalt_id, id) on delete cascade,
  foreign key (haushalt_id, kategorie_id) references public.kategorien (haushalt_id, id) on delete cascade
);

create table public.artikel (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  menge text,
  geschaeft_id uuid,
  kategorie_id uuid,
  erledigt_am timestamptz,
  erstellt_am timestamptz not null default now(),
  foreign key (haushalt_id, geschaeft_id) references public.geschaefte (haushalt_id, id) on delete set null (geschaeft_id),
  foreign key (haushalt_id, kategorie_id) references public.kategorien (haushalt_id, id) on delete set null (kategorie_id)
);

create table public.aufgaben (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  titel text not null check (length(trim(titel)) > 0),
  intervall_tage int check (intervall_tage > 0),  -- leer = einmalig
  faellig_am date,
  zustaendig_id uuid,
  erledigt_am timestamptz,
  erledigt_von_id uuid,
  erstellt_am timestamptz not null default now(),
  foreign key (haushalt_id, zustaendig_id) references public.mitglieder (haushalt_id, id) on delete set null (zustaendig_id),
  foreign key (haushalt_id, erledigt_von_id) references public.mitglieder (haushalt_id, id) on delete set null (erledigt_von_id)
);

create table public.ausgaben (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  betrag numeric(10,2) not null check (betrag <> 0),  -- negativ = Rückerstattung
  kategorie text not null,
  datum date not null default current_date,
  notiz text,
  erstellt_am timestamptz not null default now()
);

create index on public.mitglieder (user_id);
create index on public.artikel (haushalt_id, erledigt_am);
create index on public.aufgaben (haushalt_id, faellig_am);
create index on public.ausgaben (haushalt_id, datum);

-- Haushalte des angemeldeten Benutzers (liegt außerhalb der API)
create schema if not exists private;

create function private.meine_haushalte() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select haushalt_id from public.mitglieder where user_id = (select auth.uid()) $$;

revoke all on function private.meine_haushalte() from public;
grant usage on schema private to authenticated;
grant execute on function private.meine_haushalte() to authenticated;

-- Rechte: anonym nichts, angemeldet nur das Nötige
revoke all on public.haushalte, public.mitglieder, public.geschaefte, public.kategorien,
  public.kategorie_reihenfolge, public.artikel, public.aufgaben, public.ausgaben
  from anon, authenticated;

grant select, update on public.haushalte to authenticated;
grant select on public.mitglieder to authenticated;
grant select, insert, update, delete on public.geschaefte, public.kategorien,
  public.kategorie_reihenfolge, public.artikel, public.aufgaben, public.ausgaben
  to authenticated;

alter table public.haushalte enable row level security;
alter table public.mitglieder enable row level security;

create policy haushalte_lesen on public.haushalte for select to authenticated
  using (id in (select private.meine_haushalte()));
create policy haushalte_aendern on public.haushalte for update to authenticated
  using (id in (select private.meine_haushalte()))
  with check (id in (select private.meine_haushalte()));
create policy mitglieder_lesen on public.mitglieder for select to authenticated
  using (haushalt_id in (select private.meine_haushalte()));

do $$
declare t text;
begin
  foreach t in array array['geschaefte','kategorien','kategorie_reihenfolge','artikel','aufgaben','ausgaben']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (haushalt_id in (select private.meine_haushalte()))
         with check (haushalt_id in (select private.meine_haushalte()))',
      t || '_mitglieder', t);
  end loop;
end $$;

-- Live-Sync für die Einkaufsliste
alter publication supabase_realtime add table public.artikel;
