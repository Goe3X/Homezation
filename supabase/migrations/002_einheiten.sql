-- Menge als Zahl mit Einheit. Die alte Spalte "menge" bleibt vorerst bestehen.
alter table public.artikel
  add column anzahl numeric(8,2) check (anzahl > 0),
  add column einheit text check (einheit in ('Stk','Pkg','g','kg','ml','l'));

-- Vorhandene Angaben wie "500g" oder "2 Pkg" übernehmen
update public.artikel a
set anzahl = replace(t.m[1], ',', '.')::numeric,
    einheit = case lower(t.m[2])
      when 'pkg' then 'Pkg' when 'g' then 'g' when 'kg' then 'kg'
      when 'ml' then 'ml' when 'l' then 'l' else 'Stk' end
from (select id, regexp_match(trim(menge), '^(\d{1,6}(?:[.,]\d{1,2})?)\s*(stk|pkg|g|kg|ml|l)?$', 'i') as m
      from public.artikel) t
where a.id = t.id and t.m is not null and replace(t.m[1], ',', '.')::numeric > 0;
