-- A finding has its own lifecycle, derived in the database so every path that
-- touches a quotation keeps it up to date. customer_response stays as history.
alter table public.work_order_finding
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references auth.users(id);

create or replace function public.set_finding_status()
returns trigger language plpgsql set search_path = public as $$
declare
  best text;
begin
  if new.resolved_at is not null then
    new.status := 'resolved';
    return new;
  end if;

  -- The most advanced live quotation wins; a rejection only counts if nothing else is alive
  select case
      when bool_or(not dead and q_status = 'approved') then 'approved'
      when bool_or(not dead and q_status = 'sent')     then 'quote_sent'
      when bool_or(not dead)                           then 'quoted'
      when bool_or(refused)                            then 'rejected'
    end
  into best
  from (
    select q.status::text as q_status,
           coalesce(q.status::text = 'rejected' or i.customer_response::text = 'rejected' or i.authorization_status::text = 'rejected', false) as refused,
           coalesce(q.status::text in ('rejected','expired') or i.customer_response::text = 'rejected' or i.authorization_status::text = 'rejected', false) as dead
    from quotation_item i
    join quotation q on q.id = i.quotation_id
    where i.finding_id = new.id
  ) linked;

  new.status := coalesce(best, case
    when new.customer_response = 'approve_quote' then 'to_quote'
    when new.customer_response = 'note_only'     then 'noted'
    when new.notified_at is not null             then 'notified'
    else 'pending'
  end);
  return new;
end $$;

drop trigger if exists finding_status on public.work_order_finding;
create trigger finding_status before insert or update on public.work_order_finding
  for each row execute function public.set_finding_status();

create or replace function public.refresh_findings_from_item()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op <> 'INSERT' and old.finding_id is not null then
    update work_order_finding set status = status where id = old.finding_id;
  end if;
  if tg_op <> 'DELETE' and new.finding_id is not null then
    update work_order_finding set status = status where id = new.finding_id;
  end if;
  return null;
end $$;

drop trigger if exists quotation_item_finding_status on public.quotation_item;
create trigger quotation_item_finding_status after insert or update or delete on public.quotation_item
  for each row execute function public.refresh_findings_from_item();

create or replace function public.refresh_findings_from_quotation()
returns trigger language plpgsql set search_path = public as $$
begin
  update work_order_finding f set status = f.status
  where f.id in (select finding_id from quotation_item where quotation_id = new.id and finding_id is not null);
  return null;
end $$;

drop trigger if exists quotation_finding_status on public.quotation;
create trigger quotation_finding_status after update of status on public.quotation
  for each row when (old.status is distinct from new.status)
  execute function public.refresh_findings_from_quotation();

-- Approved work is resolved once the order is ready to be delivered
create or replace function public.resolve_findings_on_ready()
returns trigger language plpgsql set search_path = public as $$
begin
  update work_order_finding set resolved_at = now()
  where work_order_id = new.id and status = 'approved';
  return null;
end $$;

drop trigger if exists work_order_resolve_findings on public.work_order;
create trigger work_order_resolve_findings after update of status on public.work_order
  for each row when (old.status is distinct from new.status
    and new.status::text in ('ready_for_delivery','delivered_with_balance','closed'))
  execute function public.resolve_findings_on_ready();

-- Existing rows
update public.work_order_finding set status = status;

alter table public.work_order_finding drop constraint if exists work_order_finding_status_check;
alter table public.work_order_finding add constraint work_order_finding_status_check
  check (status in ('pending','notified','to_quote','noted','quoted','quote_sent','approved','rejected','resolved'));
