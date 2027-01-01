-- Which finding a quotation item answers to, so the quotation shows what is still missing
alter table public.quotation_item
  add column if not exists finding_id uuid references public.work_order_finding(id) on delete set null;

create index if not exists quotation_item_finding_id_idx
  on public.quotation_item (finding_id) where finding_id is not null;
