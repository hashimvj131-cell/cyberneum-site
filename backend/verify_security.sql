-- Run with psql as database owner on a disposable Supabase TEST project only.
-- Requires schema.sql already applied. No customer records are created.
-- Fail closed on missing RLS, policies or excessive client privileges.
begin;
do $$
declare t text; p text; role_name text;
begin
  foreach t in array array['member_profiles','member_entitlements','member_tool_data'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'RLS missing: %',t;
    end if;
    foreach p in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege('anon','public.'||t,p) then
        raise exception 'Anonymous privilege: % %',t,p;
      end if;
      if t='member_entitlements' and p<>'SELECT' and has_table_privilege('authenticated','public.'||t,p) then
        raise exception 'Client entitlement privilege: %',p;
      end if;
    end loop;
    foreach p in array array['INSERT','UPDATE','REFERENCES'] loop
      if has_any_column_privilege('anon','public.'||t,p) then
        raise exception 'Anonymous column privilege: % %',t,p;
      end if;
      if t='member_entitlements' and has_any_column_privilege('authenticated','public.'||t,p) then
        raise exception 'Client entitlement column privilege: %',p;
      end if;
    end loop;
  end loop;
  if has_any_column_privilege('anon','public.member_entitlements','SELECT') or
     has_any_column_privilege('anon','public.member_profiles','SELECT') or
     has_any_column_privilege('anon','public.member_tool_data','SELECT') then
    raise exception 'Anonymous column read';
  end if;
  if not has_table_privilege('authenticated','public.member_entitlements','SELECT') then
    raise exception 'Missing member entitlement read';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='member_entitlements')<>1 or
     not exists(select 1 from pg_policies where schemaname='public' and tablename='member_entitlements' and policyname='own_entitlement_read' and cmd='SELECT' and roles=array['authenticated']::name[]) then
    raise exception 'Unexpected entitlement policy set';
  end if;
  raise notice 'PASS: baseline RLS and client privilege checks';
end $$;
rollback;
