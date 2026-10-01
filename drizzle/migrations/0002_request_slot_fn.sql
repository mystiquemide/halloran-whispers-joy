create or replace function public.request_slot(p_request_id uuid, p_start timestamptz, p_end timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('halloran_slots'));
  if exists (
    select 1 from public.bookings b join public.requests r on r.id = b.request_id
    where r.status not in ('declined','cancelled') and b.start_at < p_end and b.end_at > p_start
  ) or exists (
    select 1 from public.requests r
    where r.id <> p_request_id and r.status in ('requested','approved')
      and r.requested_start < p_end and r.requested_end > p_start
  ) then
    return 'taken';
  end if;
  update public.requests
    set requested_start = p_start, requested_end = p_end, status = 'requested'
    where id = p_request_id;
  return 'ok';
end;
$$;
revoke all on function public.request_slot(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.request_slot(uuid, timestamptz, timestamptz) to service_role;