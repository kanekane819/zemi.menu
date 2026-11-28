-- Apply this complete file in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.store_settings (
  id boolean primary key default true check (id),
  accepting_orders boolean not null default false,
  sale_day text not null default 'A' check (sale_day in ('A','B')),
  lease_owner uuid references auth.users(id),
  lease_expires_at timestamptz,
  last_heartbeat_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id, accepting_orders) values (true, false) on conflict (id) do nothing;

create table if not exists public.order_counters (
  sale_day text primary key check (sale_day in ('A','B')),
  last_number integer not null default 0 check (last_number >= 0)
);
insert into public.order_counters (sale_day) values ('A'),('B') on conflict do nothing;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  sale_day text not null check (sale_day in ('A','B')),
  order_number integer not null check (order_number > 0),
  device_id uuid not null,
  idempotency_key uuid not null unique,
  request_hash text not null,
  confirmation_token_hash text not null,
  confirmation_expires_at timestamptz not null default (now() + interval '7 days'),
  line_items jsonb not null,
  item_count integer not null check (item_count between 1 and 10),
  subtotal integer not null check (subtotal >= 0),
  discount integer not null check (discount >= 0),
  total integer not null check (total >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','paid','refunded')),
  fulfillment_status text not null default 'pending' check (fulfillment_status in ('pending','preparing','ready','completed','cancelled')),
  created_at timestamptz not null default now(),
  unique (sale_day, order_number)
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (fulfillment_status, created_at);
create index if not exists orders_device_unpaid_idx on public.orders (device_id, created_at desc) where payment_status = 'unpaid' and fulfillment_status not in ('cancelled','completed');

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid references public.orders(id),
  staff_user_id uuid references auth.users(id),
  event_type text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.store_settings enable row level security;
alter table public.order_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
alter table public.staff_members enable row level security;
revoke all on public.store_settings, public.order_counters, public.orders, public.order_events, public.staff_members from public, anon, authenticated, service_role;
grant select on public.store_settings, public.order_counters, public.orders, public.order_events, public.staff_members to service_role;
grant usage, select on sequence public.order_events_id_seq to service_role;

create or replace function public.create_order(
  p_idempotency_key uuid,
  p_request_hash text,
  p_confirmation_token_hash text,
  p_device_id uuid,
  p_allow_new_order boolean,
  p_line_items jsonb,
  p_item_count integer,
  p_subtotal integer,
  p_discount integer,
  p_total integer
) returns table(order_id uuid, sale_day text, order_number integer, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare v_existing public.orders%rowtype; v_day text; v_number integer; v_id uuid;
begin
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.request_hash <> p_request_hash or v_existing.confirmation_token_hash <> p_confirmation_token_hash then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '23505';
    end if;
    return query select v_existing.id, v_existing.sale_day, v_existing.order_number, true;
    return;
  end if;
  if not p_allow_new_order then raise exception 'ORDERING_DISABLED' using errcode = '55000'; end if;
  select s.sale_day into v_day from public.store_settings s where s.id = true and s.accepting_orders = true and s.lease_owner is not null and s.lease_expires_at > now() for update;
  if v_day is null then raise exception 'ORDERS_CLOSED' using errcode = '55000'; end if;
  -- The intake row serializes order creation. Recheck after waiting so concurrent retries
  -- with the same idempotency key return the committed result instead of allocating again.
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.request_hash <> p_request_hash or v_existing.confirmation_token_hash <> p_confirmation_token_hash then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '23505';
    end if;
    return query select v_existing.id, v_existing.sale_day, v_existing.order_number, true;
    return;
  end if;
  if (select count(*) from public.orders o where o.device_id = p_device_id and o.payment_status = 'unpaid' and o.fulfillment_status not in ('cancelled','completed')) >= 3 then
    raise exception 'DEVICE_UNPAID_LIMIT' using errcode = '55000';
  end if;
  if exists (select 1 from public.orders o where o.device_id = p_device_id and o.created_at > now() - interval '30 seconds') then
    raise exception 'DEVICE_COOLDOWN' using errcode = '55000';
  end if;
  if p_item_count < 1 or p_item_count > 10 or p_subtotal < 0 or p_discount < 0 or p_total <> p_subtotal - p_discount then
    raise exception 'INVALID_ORDER_TOTAL' using errcode = '22023';
  end if;
  update public.order_counters c set last_number = c.last_number + 1 where c.sale_day = v_day returning c.last_number into v_number;
  insert into public.orders(id, sale_day, order_number, device_id, idempotency_key, request_hash, confirmation_token_hash, line_items, item_count, subtotal, discount, total)
  values (gen_random_uuid(), v_day, v_number, p_device_id, p_idempotency_key, p_request_hash, p_confirmation_token_hash, p_line_items, p_item_count, p_subtotal, p_discount, p_total)
  returning id into v_id;
  insert into public.order_events(order_id, event_type, detail)
  values (v_id, 'order_created', jsonb_build_object('sale_day',v_day,'order_number',v_number));
  return query select v_id, v_day, v_number, false;
end $$;
revoke all on function public.create_order(uuid,text,text,uuid,boolean,jsonb,integer,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.create_order(uuid,text,text,uuid,boolean,jsonb,integer,integer,integer,integer) to service_role;

create or replace function public.change_order_status(p_order_id uuid, p_payment_status text, p_fulfillment_status text, p_staff_id uuid)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_old public.orders%rowtype; v_new public.orders%rowtype;
begin
  if not exists (select 1 from public.staff_members where user_id = p_staff_id and is_active) then raise exception 'NOT_STAFF' using errcode = '42501'; end if;
  select * into v_old from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002'; end if;
  if p_payment_status not in ('unpaid','paid','refunded') or p_fulfillment_status not in ('pending','preparing','ready','completed','cancelled') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  if p_fulfillment_status in ('preparing','ready','completed') and p_payment_status <> 'paid' then raise exception 'PAYMENT_REQUIRED' using errcode = '55000'; end if;
  if v_old.payment_status = 'unpaid' and p_payment_status = 'paid' and p_fulfillment_status <> v_old.fulfillment_status then raise exception 'PAYMENT_TRANSITION_ONLY' using errcode = '55000'; end if;
  if p_fulfillment_status <> v_old.fulfillment_status and v_old.payment_status <> 'paid' and p_fulfillment_status <> 'cancelled' then raise exception 'PAYMENT_REQUIRED' using errcode = '55000'; end if;
  if v_old.payment_status = 'paid' and p_fulfillment_status = 'cancelled' and p_payment_status <> 'refunded' then raise exception 'REFUND_REQUIRED' using errcode = '55000'; end if;
  if p_payment_status = 'refunded' and p_fulfillment_status <> 'cancelled' then raise exception 'CANCEL_REQUIRED' using errcode = '55000'; end if;
  if v_old.fulfillment_status in ('completed','cancelled') and (p_fulfillment_status <> v_old.fulfillment_status or p_payment_status <> v_old.payment_status) then raise exception 'FINAL_STATUS' using errcode = '55000'; end if;
  if v_old.payment_status = 'refunded' and p_payment_status <> 'refunded' then raise exception 'REFUND_FINAL' using errcode = '55000'; end if;
  if v_old.payment_status = 'paid' and p_payment_status = 'unpaid' then raise exception 'PAYMENT_FINAL' using errcode = '55000'; end if;
  if (v_old.fulfillment_status = 'pending' and p_fulfillment_status not in ('pending','preparing','cancelled'))
    or (v_old.fulfillment_status = 'preparing' and p_fulfillment_status not in ('preparing','ready','cancelled'))
    or (v_old.fulfillment_status = 'ready' and p_fulfillment_status not in ('ready','completed','cancelled')) then raise exception 'INVALID_TRANSITION' using errcode = '55000'; end if;
  update public.orders set payment_status = p_payment_status, fulfillment_status = p_fulfillment_status where id = p_order_id returning * into v_new;
  insert into public.order_events(order_id, staff_user_id, event_type, detail) values (p_order_id, p_staff_id, 'status_changed', jsonb_build_object('from_payment',v_old.payment_status,'to_payment',p_payment_status,'from_fulfillment',v_old.fulfillment_status,'to_fulfillment',p_fulfillment_status));
  return v_new;
end $$;
revoke all on function public.change_order_status(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.change_order_status(uuid,text,text,uuid) to service_role;

create or replace function public.set_order_intake(p_accepting boolean, p_sale_day text, p_staff_id uuid)
returns public.store_settings language plpgsql security definer set search_path = '' as $$
declare v_result public.store_settings%rowtype;
begin
  if not exists (select 1 from public.staff_members where user_id = p_staff_id and is_active) then raise exception 'NOT_STAFF' using errcode = '42501'; end if;
  if p_sale_day not in ('A','B') then raise exception 'INVALID_SALE_DAY' using errcode = '22023'; end if;
  if p_sale_day <> (select sale_day from public.store_settings where id = true)
    and not exists (select 1 from public.store_settings where id = true and lease_owner = p_staff_id and lease_expires_at > now()) then
    raise exception 'LEASE_REQUIRED' using errcode = '55000';
  end if;
  if p_accepting and not exists (select 1 from public.store_settings where id = true and lease_owner = p_staff_id and lease_expires_at > now()) then raise exception 'LEASE_REQUIRED' using errcode = '55000'; end if;
  update public.store_settings set accepting_orders = p_accepting, sale_day = p_sale_day, updated_at = now() where id = true returning * into v_result;
  insert into public.order_events(order_id, staff_user_id, event_type, detail)
  select null, p_staff_id, 'intake_changed', jsonb_build_object('accepting',p_accepting,'sale_day',p_sale_day);
  return v_result;
end $$;
revoke all on function public.set_order_intake(boolean,text,uuid) from public, anon, authenticated;
grant execute on function public.set_order_intake(boolean,text,uuid) to service_role;

create or replace function public.acquire_order_lease(p_staff_id uuid)
returns table(controlled boolean, expires_at timestamptz) language plpgsql security definer set search_path = '' as $$
declare v_settings public.store_settings%rowtype;
begin
  if not exists (select 1 from public.staff_members where user_id = p_staff_id and is_active) then raise exception 'NOT_STAFF' using errcode = '42501'; end if;
  select * into v_settings from public.store_settings where id = true for update;
  if v_settings.lease_expires_at > now() and v_settings.lease_owner <> p_staff_id then return query select false, v_settings.lease_expires_at; return; end if;
  update public.store_settings set accepting_orders = case when lease_owner = p_staff_id and lease_expires_at > now() then accepting_orders else false end,
    lease_owner = p_staff_id, lease_expires_at = now() + interval '120 seconds', last_heartbeat_at = now(), updated_at = now()
    where id = true returning * into v_settings;
  return query select true, v_settings.lease_expires_at;
end $$;
revoke all on function public.acquire_order_lease(uuid) from public, anon, authenticated;
grant execute on function public.acquire_order_lease(uuid) to service_role;

create or replace function public.heartbeat_order_lease(p_staff_id uuid)
returns table(controlled boolean, expires_at timestamptz) language plpgsql security definer set search_path = '' as $$
declare v_settings public.store_settings%rowtype;
begin
  if not exists (select 1 from public.staff_members where user_id = p_staff_id and is_active) then raise exception 'NOT_STAFF' using errcode = '42501'; end if;
  select * into v_settings from public.store_settings where id = true for update;
  if v_settings.lease_owner is distinct from p_staff_id then
    return query select false, null::timestamptz; return;
  end if;
  if v_settings.lease_expires_at is null or v_settings.lease_expires_at <= now() then
    update public.store_settings set accepting_orders = false, lease_owner = null, lease_expires_at = null, last_heartbeat_at = null, updated_at = now() where id = true;
    return query select false, null::timestamptz; return;
  end if;
  update public.store_settings set lease_expires_at = now() + interval '120 seconds', last_heartbeat_at = now(), updated_at = now() where id = true returning * into v_settings;
  return query select true, v_settings.lease_expires_at;
end $$;
revoke all on function public.heartbeat_order_lease(uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_order_lease(uuid) to service_role;

create or replace function public.release_order_lease(p_staff_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff_members where user_id = p_staff_id and is_active) then raise exception 'NOT_STAFF' using errcode = '42501'; end if;
  update public.store_settings set accepting_orders = false, lease_owner = null, lease_expires_at = null, last_heartbeat_at = null, updated_at = now() where id = true and lease_owner = p_staff_id;
  return found;
end $$;
revoke all on function public.release_order_lease(uuid) from public, anon, authenticated;
grant execute on function public.release_order_lease(uuid) to service_role;
