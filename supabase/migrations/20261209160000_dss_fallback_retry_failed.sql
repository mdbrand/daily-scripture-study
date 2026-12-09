-- A failed Lamp no longer blocks the overnight writer. Before this, any dss_reflections row for the
-- morning (including status 'failed') excluded the reader, so a Lamp that failed once (Dec 9 2026:
-- Anthropic key went dead) was never retried. Now a failed row is retried, at most once per hourly
-- run (last attempt 50+ minutes ago), inside the same 2-4 AM window.
create or replace function public.dss_fallback_candidates(p_gate text, p_limit integer)
returns json
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.dss_check_gate(p_gate);
  return coalesce((
    select json_agg(r) from (
      select x.email, x.local_date as for_date,
             case when x.season_at > now() - interval '30 days' then x.season end as season,
             x.season_at,
             n.reply as last_note, n.for_date as last_note_date, n.updated_at as last_note_at
      from (
        select s.email, s.season, s.season_at, s.memory_off,
               (now() at time zone coalesce(s.timezone, 'America/Los_Angeles')) as local_now,
               (now() at time zone coalesce(s.timezone, 'America/Los_Angeles'))::date as local_date
        from public.dss_subscribers s
        where public.dss_is_mailable(s) and public.dss_has_premium(s)
      ) x
      left join lateral (
        select rf.reply, rf.for_date, rf.updated_at from public.dss_reflections rf
        where rf.email = x.email and rf.for_date < x.local_date and rf.for_date >= x.local_date - 21
          and rf.status = 'ready' and coalesce(rf.content->'meta'->>'source', 'reply') = 'reply'
          and not rf.no_memory
        order by rf.for_date desc limit 1
      ) n on not x.memory_off
        -- Only the latest note is ever picked up, and only twice; an older note never takes its place.
        and (
          select count(*) from public.dss_reflections f
          where f.email = x.email and f.content->'meta'->>'source' = 'followup'
            and f.content->'meta'->>'from_date' = n.for_date::text
        ) < 2
      where extract(hour from x.local_now) between 2 and 4
        and not exists (
          select 1 from public.dss_reflections rf
          where rf.email = x.email and rf.for_date = x.local_date
            and not (rf.status = 'failed' and rf.updated_at < now() - interval '50 minutes')
        )
        and (n.reply is not null or (x.season is not null and x.season_at > now() - interval '30 days'))
      order by x.email
      limit greatest(1, least(p_limit, 50))
    ) r
  ), '[]'::json);
end;
$$;
