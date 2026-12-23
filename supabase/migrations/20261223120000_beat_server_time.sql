-- Check-ins are timed by the server, not by the computer that sends them.
-- The clean-up job stops a timer with no check-in for 3 minutes, so a computer whose clock was behind
-- (or an app that had measured the difference wrongly) could be clocked out while still checking in.
-- Safe to run again.
create or replace function private.stamp_beat()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  new.beat_at := now();
  return new;
end $function$;

create or replace trigger stamp_beat before insert or update on public.clock_beats
  for each row execute function private.stamp_beat();
