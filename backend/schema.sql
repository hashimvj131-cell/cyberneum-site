-- Cyberneum Plus hosted data foundation. Apply only to a test Supabase project first.
-- No payment provider is connected. Service-role credentials must stay server-side.
begin;
create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_language text not null default 'en' check (preferred_language in ('en','ar')),
  created_at timestamptz not null default now()
);
create table if not exists public.member_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'inactive' check (status in ('inactive','active','cancelled','expired')),
  valid_until timestamptz,
  updated_at timestamptz not null default now(),
  check (status <> 'active' or valid_until is not null)
);
create table if not exists public.member_tool_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('shopping','savings','budget','learning','languages','travel','reminders')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=65536),
  updated_at timestamptz not null default now(),
  primary key (user_id,tool)
);
alter table public.member_profiles enable row level security;
alter table public.member_entitlements enable row level security;
alter table public.member_tool_data enable row level security;
revoke all on public.member_profiles,public.member_entitlements,public.member_tool_data from anon,authenticated;
grant select,insert,update on public.member_profiles to authenticated;
grant select on public.member_entitlements to authenticated;
grant select,insert,update,delete on public.member_tool_data to authenticated;
drop policy if exists own_profile_read on public.member_profiles;
create policy own_profile_read on public.member_profiles for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists own_profile_insert on public.member_profiles;
create policy own_profile_insert on public.member_profiles for insert to authenticated with check ((select auth.uid())=user_id);
drop policy if exists own_profile_update on public.member_profiles;
create policy own_profile_update on public.member_profiles for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
drop policy if exists own_entitlement_read on public.member_entitlements;
create policy own_entitlement_read on public.member_entitlements for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists own_tool_data on public.member_tool_data;
create policy own_tool_data on public.member_tool_data for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
-- No authenticated INSERT/UPDATE policy or grant for entitlements.
-- A future verified payment webhook must be the only entitlement writer.
-- Customer sync is intentionally not wired until privacy and retention rules are approved.
commit;
