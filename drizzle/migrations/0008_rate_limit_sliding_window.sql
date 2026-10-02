CREATE OR REPLACE FUNCTION public.hit_rate_limit(p_key text, p_window_seconds integer, p_max integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
declare
  e double precision := extract(epoch from now());
  w timestamptz := to_timestamp(floor(e / p_window_seconds) * p_window_seconds);
  frac double precision := (e - extract(epoch from w)) / p_window_seconds;
  c integer;
  prev integer;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, w, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into c;
  -- Global daily caps reset on the UTC day; per-visitor limits use a sliding window.
  if p_key like 'ai:global%' then
    return c <= p_max;
  end if;
  select count into prev from public.rate_limits
    where key = p_key and window_start = w - make_interval(secs => p_window_seconds);
  delete from public.rate_limits where window_start < now() - interval '3 days' and random() < 0.01;
  return (coalesce(prev, 0) * (1 - frac) + c) <= p_max;
end $$;
REVOKE ALL ON FUNCTION public.hit_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, integer, integer) TO service_role;