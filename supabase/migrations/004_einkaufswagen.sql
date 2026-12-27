-- Einkaufswagen: merkt, in welchem Geschäft ein Artikel im Wagen liegt (leer = nicht im Wagen)
alter table public.artikel
  add column wagen_geschaeft_id uuid,
  add foreign key (haushalt_id, wagen_geschaeft_id)
    references public.geschaefte (haushalt_id, id) on delete set null (wagen_geschaeft_id);
