-- An opening update cannot change the date of the archived depth observation.
create or replace function public.meteo74_archive_ski_depths() returns trigger
language plpgsql set search_path = '' as $$
declare
    observation text := coalesce(new.bulletin->>'snowDate',new.bulletin->>'date');
begin
    if observation ~ '^\d{4}-\d{2}-\d{2}$' and jsonb_array_length(coalesce(new.bulletin->'snow','[]'::jsonb)) > 0 then
        insert into public.meteo74_ski_depths (day, station_id, snow)
        values (observation::date, new.station_id, new.bulletin->'snow')
        on conflict (day, station_id) do update set snow = excluded.snow;
    end if;
    return new;
end;
$$;
revoke all on function public.meteo74_archive_ski_depths() from public, anon, authenticated;

-- A slow directory request may finish after a more recent single-station visit.
create or replace function public.meteo74_keep_recent_bulletin() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.checked_at < old.checked_at then return null; end if;
    return new;
end;
$$;
revoke all on function public.meteo74_keep_recent_bulletin() from public, anon, authenticated;
create trigger keep_recent_ski_bulletin before update on public.meteo74_ski_bulletins
for each row execute function public.meteo74_keep_recent_bulletin();

select cron.alter_job(job_id := (select jobid from cron.job where jobname='meteo74_refresh_ski_bulletins'),
    schedule := '7,37 * * * *');
