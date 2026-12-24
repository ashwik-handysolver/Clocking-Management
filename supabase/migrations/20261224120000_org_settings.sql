-- Which clients and projects show the daily averages. Set by the admin on the Settings screen; all off until then.
-- Safe to run again.
create table if not exists public.org_settings (
  org_id uuid primary key default private.current_org() references public.organizations(id) on delete cascade,
  client_average_ids text[] not null default '{}', -- clients whose client hours show the daily averages
  project_average_ids text[] not null default '{}' -- projects that show them inside
);
-- For a database that already has an earlier version of this table.
alter table public.org_settings
  add column if not exists client_average_ids text[] not null default '{}',
  add column if not exists project_average_ids text[] not null default '{}';
alter table public.org_settings enable row level security;
grant select, insert, update on public.org_settings to authenticated, service_role;

drop policy if exists org_fence on public.org_settings;
create policy org_fence on public.org_settings as restrictive for all to authenticated
  using (org_id = (select private.current_org())) with check (org_id = (select private.current_org()));
drop policy if exists settings_read on public.org_settings;
create policy settings_read on public.org_settings for select to authenticated using (not (select private.is_client()));
drop policy if exists settings_admin_insert on public.org_settings;
create policy settings_admin_insert on public.org_settings for insert to authenticated with check (private.is_admin());
drop policy if exists settings_admin_update on public.org_settings;
create policy settings_admin_update on public.org_settings for update to authenticated using (private.is_admin()) with check (private.is_admin());

-- Open apps pick up a change straight away.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'org_settings') then
    alter publication supabase_realtime add table public.org_settings;
  end if;
end $$;
