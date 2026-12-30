-- Portionen je geplantem Tag, in halben Schritten. Leer = wie im Rezept.
alter table public.essensplan
  add column portionen numeric(3,1) check (portionen > 0 and portionen * 2 = trunc(portionen * 2));
