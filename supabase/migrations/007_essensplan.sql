-- Essensplan: je Tag ein Rezept oder ein eigener Eintrag
create table public.essensplan (
  id uuid primary key default gen_random_uuid(),
  haushalt_id uuid not null references public.haushalte(id) on delete cascade,
  datum date not null,
  rezept_id uuid,
  notiz text check (length(trim(notiz)) > 0),
  gekocht_am timestamptz,
  unique (haushalt_id, datum),
  check ((rezept_id is null) <> (notiz is null)),
  foreign key (haushalt_id, rezept_id) references public.rezepte (haushalt_id, id) on delete cascade
);
create index on public.essensplan (haushalt_id, rezept_id);

revoke all on public.essensplan from anon, authenticated;
grant select, insert, update, delete on public.essensplan to authenticated;
alter table public.essensplan enable row level security;
create policy essensplan_mitglieder on public.essensplan for all to authenticated
  using (haushalt_id in (select private.meine_haushalte()))
  with check (haushalt_id in (select private.meine_haushalte()));

alter publication supabase_realtime add table public.essensplan;
