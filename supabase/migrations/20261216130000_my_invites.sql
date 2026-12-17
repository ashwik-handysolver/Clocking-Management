-- Open invites for the signed-in person's own (confirmed) email, so they can join without the link.
create or replace function public.my_invites()
 returns table(token text, org_id uuid, org_name text, is_admin boolean)
 language sql stable security definer set search_path to ''
as $function$
  select i.token, o.id, o.name, i.is_admin
  from public.org_invites i
  join public.organizations o on o.id = i.org_id
  join auth.users u on u.id = (select auth.uid())
  where i.email = lower(u.email) and u.email_confirmed_at is not null
    and i.accepted_at is null and i.expires_at > now()
    and not exists (select 1 from public.members m where m.org_id = i.org_id and m.auth_user_id = u.id)
  order by i.created_at
$function$;
revoke execute on function public.my_invites() from public, anon;
grant execute on function public.my_invites() to authenticated, service_role;
