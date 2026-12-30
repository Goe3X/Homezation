-- Frisches wird erst zum Kochen gekauft
alter table public.kategorien add column frisch boolean not null default false;
update public.kategorien set frisch = true where name in ('Obst & Gemüse', 'Fleisch & Fisch');
alter table public.produkte add column frisch boolean;  -- leer = wie die Kategorie
alter table public.einstellungen add column frisch_vortag boolean not null default false;
