-- Facturación por ítems, pagos atómicos con caja y reserva al aprobar.
-- Las tres funciones solo las ejecuta el servidor (service_role).

-- Los montos de caja están en centavos: integer se desborda desde $21.474.836
alter table public.cash_movement alter column amount type bigint;
alter table public.cash_session
  alter column opening_amount   type bigint,
  alter column closing_expected type bigint,
  alter column closing_counted  type bigint,
  alter column closing_diff     type bigint;

-- Crea una factura con los ítems aprobados que se elijan. Cada ítem se factura una sola vez.
create or replace function public.create_invoice_from_items(
  p_tenant_id     uuid,
  p_user_id       uuid,
  p_work_order_id uuid,
  p_item_ids      uuid[],
  p_due_at        timestamptz,
  p_notes         text
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_requested int;
  v_valid     int;
  v_invoice   uuid;
begin
  -- El bloqueo de la orden evita que un doble envío facture dos veces
  perform 1 from work_order where id = p_work_order_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'order_not_found'; end if;

  select count(distinct i) into v_requested from unnest(p_item_ids) i;
  if coalesce(v_requested, 0) = 0 then raise exception 'no_items'; end if;

  select count(*) into v_valid
  from quotation_item qi
  join quotation q on q.id = qi.quotation_id
  where qi.id = any(p_item_ids)
    and q.work_order_id = p_work_order_id
    and q.tenant_id = p_tenant_id
    and q.status = 'approved'
    and coalesce(qi.customer_response, '') <> 'rejected'
    and coalesce(qi.authorization_status, '') <> 'rejected'
    and not exists (
      select 1 from invoice_line il
      join invoice inv on inv.id = il.invoice_id
      where il.quotation_item_id = qi.id and inv.status not in ('void', 'cancelled')
    );
  if v_valid <> v_requested then raise exception 'items_not_billable'; end if;

  insert into invoice (tenant_id, work_order_id, number, status, subtotal, tax_amount,
                       discount_amount, total, paid_amount, issued_at, due_at, notes, created_by)
  select p_tenant_id, p_work_order_id, next_document_number(p_tenant_id, 'FAC'), 'issued',
         round(sum(base), 2), round(sum(line_total - base), 2), round(sum(gross - base), 2),
         round(sum(line_total), 2), 0, now(), p_due_at, p_notes, p_user_id
  from (
    select qi.quantity * qi.unit_price as gross,
           qi.quantity * qi.unit_price * (1 - coalesce(qi.discount_pct, 0) / 100) as base,
           coalesce(qi.subtotal,
             qi.quantity * qi.unit_price * (1 - coalesce(qi.discount_pct, 0) / 100)
               * (1 + coalesce(qi.tax_rate_snapshot, 0) / 100)) as line_total
    from quotation_item qi where qi.id = any(p_item_ids)
  ) s
  returning id into v_invoice;

  insert into invoice_line (invoice_id, quotation_item_id, description, quantity, unit_price,
                            tax_rate_snapshot, discount_pct, subtotal)
  select v_invoice, qi.id, qi.description, qi.quantity, qi.unit_price,
         qi.tax_rate_snapshot, qi.discount_pct, qi.subtotal
  from quotation_item qi
  join quotation q on q.id = qi.quotation_id
  where qi.id = any(p_item_ids)
  order by q.created_at, qi.id;

  return v_invoice;
end $$;

-- Registra el pago, actualiza la factura y lo lleva a la caja abierta, todo o nada.
create or replace function public.register_invoice_payment(
  p_tenant_id         uuid,
  p_user_id           uuid,
  p_invoice_id        uuid,
  p_amount            numeric,
  p_payment_method_id uuid,
  p_cash_register_id  uuid,
  p_reference         text,
  p_notes             text
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_invoice  invoice%rowtype;
  v_method   payment_method%rowtype;
  v_session  cash_session%rowtype;
  v_payment  uuid;
  v_movement uuid;
  v_paid     numeric;
  v_cents    bigint;
  v_concept  text;
begin
  select * into v_invoice from invoice
   where id = p_invoice_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v_invoice.status not in ('issued', 'partially_paid') then raise exception 'invoice_not_payable'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  if p_amount > v_invoice.total - coalesce(v_invoice.paid_amount, 0) + 0.01 then
    raise exception 'amount_over_balance';
  end if;

  select * into v_method from payment_method
   where id = p_payment_method_id and tenant_id = p_tenant_id;
  if not found then raise exception 'method_required'; end if;

  -- Caja: la que se elija; si no, la sesión activa del usuario
  if p_cash_register_id is not null then
    if not exists (select 1 from cash_register where id = p_cash_register_id and tenant_id = p_tenant_id) then
      raise exception 'register_not_found';
    end if;
    select * into v_session from cash_session
     where register_id = p_cash_register_id and tenant_id = p_tenant_id and status = 'open'
     limit 1 for update;
  else
    select s.* into v_session from cash_session s
     join user_profile u on u.active_cash_session_id = s.id
     where u.id = p_user_id and s.tenant_id = p_tenant_id and s.status = 'open'
     for update of s;
  end if;

  insert into payment (tenant_id, invoice_id, work_order_id, payment_method_id, cash_register_id,
                       amount, reference, notes, received_by, payment_date, is_advance)
  values (p_tenant_id, p_invoice_id, v_invoice.work_order_id, p_payment_method_id,
          coalesce(v_session.register_id, p_cash_register_id),
          p_amount, p_reference, p_notes, p_user_id, now(), false)
  returning id into v_payment;

  v_paid := coalesce(v_invoice.paid_amount, 0) + p_amount;
  update invoice set
    paid_amount = v_paid,
    status      = case when v_paid >= v_invoice.total - 0.01 then 'paid' else 'partially_paid' end,
    closed_at   = case when v_paid >= v_invoice.total - 0.01 then now() else closed_at end
  where id = p_invoice_id;

  if v_session.id is not null then
    v_cents := round(p_amount * 100);
    v_concept := 'Pago factura ' || v_invoice.number;

    insert into cash_movement (session_id, tenant_id, movement_type, amount, concept,
                               work_order_id, payment_method_id, created_by)
    values (v_session.id, p_tenant_id, 'income', v_cents, v_concept,
            v_invoice.work_order_id, p_payment_method_id, p_user_id)
    returning id into v_movement;

    insert into cash_event_log (session_id, tenant_id, event_type, description, performed_by, metadata)
    values (v_session.id, p_tenant_id, 'movement_added',
            'Ingreso (' || v_method.name || '): ' || v_concept, p_user_id,
            jsonb_build_object(
              'movement_id', v_movement, 'movement_type', 'income', 'amount', v_cents,
              'concept', v_concept, 'work_order_id', v_invoice.work_order_id,
              'payment_id', v_payment, 'payment_method_id', p_payment_method_id,
              'payment_method_name', v_method.name, 'payment_method_type', v_method.type,
              'affects_cash_balance', coalesce(v_method.type, 'cash') = 'cash'));
  end if;

  return jsonb_build_object('payment_id', v_payment, 'in_cash', v_session.id is not null);
end $$;

-- Reserva los repuestos aprobados que aún no tienen reserva. Se puede llamar varias veces.
create or replace function public.reserve_approved_items(p_work_order_id uuid, p_user_id uuid)
returns int
language plpgsql
set search_path = public
as $$
declare
  v_tenant    uuid;
  v_location  uuid;
  v_item      record;
  v_stock     inventory_stock%rowtype;
  v_available numeric;
  v_reserva   uuid;
  v_count     int := 0;
begin
  select tenant_id into v_tenant from work_order
   where id = p_work_order_id and status not in ('cancelled', 'closed', 'delivered_with_balance')
   for update;
  if not found then return 0; end if;

  select id into v_location from inventory_location
   where tenant_id = v_tenant and coalesce(is_active, true)
   order by created_at limit 1;
  if v_location is null then return 0; end if;

  for v_item in
    select qi.id, qi.inventory_item_id, qi.quantity, ii.name
    from quotation_item qi
    join quotation q on q.id = qi.quotation_id
    join inventory_item ii on ii.id = qi.inventory_item_id and ii.tenant_id = v_tenant
    where q.work_order_id = p_work_order_id
      and q.status = 'approved'
      and coalesce(qi.customer_response, '') <> 'rejected'
      and coalesce(qi.authorization_status, '') <> 'rejected'
      and not exists (select 1 from inventory_reservation r where r.quotation_item_id = qi.id)
  loop
    select * into v_stock from inventory_stock
     where item_id = v_item.inventory_item_id and tenant_id = v_tenant and location_id = v_location
     limit 1 for update;
    v_available := case when v_stock.id is null then 0
                        else coalesce(v_stock.quantity_on_hand, 0) - coalesce(v_stock.quantity_reserved, 0) end;

    insert into inventory_reservation (tenant_id, item_id, location_id, work_order_id,
                                       quotation_item_id, quantity_reserved, forced, status)
    values (v_tenant, v_item.inventory_item_id, v_location, p_work_order_id,
            v_item.id, v_item.quantity, v_available < v_item.quantity, 'active')
    returning id into v_reserva;

    if v_stock.id is not null then
      update inventory_stock set quantity_reserved = coalesce(quantity_reserved, 0) + v_item.quantity
       where id = v_stock.id;
    end if;

    insert into work_order_event_log (tenant_id, work_order_id, event_type, description, performed_by, metadata)
    values (v_tenant, p_work_order_id,
      case when v_available < v_item.quantity then 'reservation_forced' else 'reservation_created' end,
      case when v_available < v_item.quantity
        then 'Reserva forzada (sin stock suficiente): ' || v_item.name || ' × ' || v_item.quantity
             || ' (disponible: ' || greatest(v_available, 0) || ')'
        else 'Repuesto reservado: ' || v_item.name || ' × ' || v_item.quantity end,
      p_user_id,
      jsonb_build_object('reservation_id', v_reserva, 'item_id', v_item.inventory_item_id,
        'quantity_reserved', v_item.quantity, 'quantity_available', greatest(v_available, 0),
        'forced', v_available < v_item.quantity));

    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

revoke execute on function public.create_invoice_from_items(uuid, uuid, uuid, uuid[], timestamptz, text) from public, anon, authenticated;
revoke execute on function public.register_invoice_payment(uuid, uuid, uuid, numeric, uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.reserve_approved_items(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_invoice_from_items(uuid, uuid, uuid, uuid[], timestamptz, text) to service_role;
grant execute on function public.register_invoice_payment(uuid, uuid, uuid, numeric, uuid, uuid, text, text) to service_role;
grant execute on function public.reserve_approved_items(uuid, uuid) to service_role;
