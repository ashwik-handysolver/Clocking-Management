-- The sign-in page shows which organization a join link (or older email invite) is for.
-- Anyone holding a working link may see that org's name; nothing else is returned.
create or replace function public.link_org_name(p_kind text, p_token text)
 returns text language sql stable security definer set search_path to ''
as $function$
  select o.name
  from public.organizations o
  where o.id = case p_kind
    when 'join' then (select l.org_id from private.org_join_links l where l.token = p_token)
    when 'invite' then (
      select i.org_id from public.org_invites i
      where i.token = p_token and i.accepted_at is null and i.expires_at > now())
  end
$function$;

revoke execute on function public.link_org_name(text, text) from public;
grant execute on function public.link_org_name(text, text) to anon, authenticated, service_role;
