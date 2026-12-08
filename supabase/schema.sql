-- Claims-Book shared database. Run this once in Supabase SQL Editor.
create extension if not exists pgcrypto;
create sequence if not exists public.receipt_number_seq;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Staff member',
  role text not null default 'staff' check (role in ('admin','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text not null default 'Corporate',
  contact text,
  phone text,
  email text,
  currency text not null default 'GHS',
  opening_balance numeric(14,2) not null default 0,
  credit_days integer not null default 30,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  claim_month date not null,
  reference text not null,
  submitted_at date not null,
  amount numeric(14,2) not null check(amount > 0),
  status text not null default 'Submitted' check(status in ('Submitted','Under review','Approved','Part-approved','Rejected','Paid')),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(customer_id, reference)
);
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  received_at date not null,
  amount numeric(14,2) not null check(amount > 0),
  method text not null default 'BANK_TRANSFER',
  reference text,
  receipt_no text unique,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  table_name text not null,
  record_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,full_name,role) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','Staff member'),'staff') on conflict(id) do nothing;
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.make_receipt_number() returns trigger language plpgsql as $$
begin
 if new.receipt_no is null or new.receipt_no = '' then
   new.receipt_no := 'CB-' || to_char(new.received_at,'YYYY') || '-' || lpad(nextval('public.receipt_number_seq')::text,6,'0');
 end if;
 return new;
end; $$;
drop trigger if exists collections_receipt_number on public.collections;
create trigger collections_receipt_number before insert on public.collections for each row execute procedure public.make_receipt_number();

create or replace function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;
drop trigger if exists customers_updated_at on public.customers;
create trigger customers_updated_at before update on public.customers for each row execute procedure public.set_updated_at();

create or replace function public.write_audit_log() returns trigger language plpgsql security definer set search_path=public as $$
declare rid text; payload jsonb;
begin
 rid := coalesce(new.id::text,old.id::text);
 if tg_op='DELETE' then payload:=to_jsonb(old); else payload:=to_jsonb(new); end if;
 insert into public.audit_logs(actor_id,action,table_name,record_id,details)
 values(auth.uid(),tg_op,tg_table_name,rid,jsonb_build_object('record',payload));
 if tg_op='DELETE' then return old; else return new; end if;
end; $$;
drop trigger if exists audit_customers on public.customers;
create trigger audit_customers after insert or update or delete on public.customers for each row execute procedure public.write_audit_log();
drop trigger if exists audit_claims on public.claims;
create trigger audit_claims after insert or update or delete on public.claims for each row execute procedure public.write_audit_log();
drop trigger if exists audit_collections on public.collections;
create trigger audit_collections after insert or update or delete on public.collections for each row execute procedure public.write_audit_log();

alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.claims enable row level security;
alter table public.collections enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and active=true);
$$;
create or replace function public.is_active_user() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and active=true);
$$;

-- All active staff see the same customer, claim and collection records.
drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists customers_shared_read on public.customers;
create policy customers_shared_read on public.customers for select to authenticated using(public.is_active_user());
drop policy if exists customers_shared_write on public.customers;
create policy customers_shared_write on public.customers for insert to authenticated with check(public.is_active_user());
drop policy if exists customers_shared_update on public.customers;
create policy customers_shared_update on public.customers for update to authenticated using(public.is_active_user()) with check(public.is_active_user());
drop policy if exists claims_shared_read on public.claims;
create policy claims_shared_read on public.claims for select to authenticated using(public.is_active_user());
drop policy if exists claims_shared_write on public.claims;
create policy claims_shared_write on public.claims for insert to authenticated with check(public.is_active_user());
drop policy if exists claims_shared_update on public.claims;
create policy claims_shared_update on public.claims for update to authenticated using(public.is_active_user()) with check(public.is_active_user());
drop policy if exists collections_shared_read on public.collections;
create policy collections_shared_read on public.collections for select to authenticated using(public.is_active_user());
drop policy if exists collections_shared_write on public.collections;
create policy collections_shared_write on public.collections for insert to authenticated with check(public.is_active_user());
drop policy if exists collections_shared_update on public.collections;
create policy collections_shared_update on public.collections for update to authenticated using(public.is_active_user()) with check(public.is_active_user());
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select to authenticated using(public.is_admin());

-- Do not expose audit log writes to browser clients; the database trigger writes them.
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;
grant usage, select on sequence public.receipt_number_seq to authenticated;
grant select, insert, update, delete on public.customers, public.claims, public.collections to authenticated;
grant select, update on public.profiles to authenticated;
