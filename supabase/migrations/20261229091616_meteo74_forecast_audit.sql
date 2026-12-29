-- Public reference instruments only. A retry may add missing stations but
-- neither the client nor the job can revise an existing forecast or score.
create table public.meteo74_audit_forecasts (
    cycle timestamptz not null,
    station text not null check (station ~ '^74[0-9]{6}$'),
    issued_at timestamptz not null default clock_timestamp() check (issued_at >= cycle),
    lat double precision not null check (lat between 45.5 and 46.6),
    lon double precision not null check (lon between 5.7 and 7.2),
    z integer not null check (z between 200 and 4900),
    version text not null,
    digest text not null check (digest ~ '^[0-9a-f]{64}$'),
    start_at bigint not null check (to_timestamp(start_at) = cycle),
    profile_day date check (profile_day < (cycle at time zone 'UTC')::date),
    profile_station text check (profile_station ~ '^74[0-9]{6}$'),
    hours jsonb not null check (jsonb_typeof(hours) = 'array' and jsonb_array_length(hours) between 210 and 241),
    primary key (cycle, station)
);

create table public.meteo74_audit_scores (
    day date primary key,
    created_at timestamptz not null default clock_timestamp(),
    scores jsonb not null check (jsonb_typeof(scores) = 'array' and jsonb_array_length(scores) > 0)
);

alter table public.meteo74_audit_forecasts enable row level security;
alter table public.meteo74_audit_scores enable row level security;
revoke all on public.meteo74_audit_forecasts, public.meteo74_audit_scores from public, anon, authenticated, service_role;
grant select, delete on public.meteo74_audit_forecasts, public.meteo74_audit_scores to service_role;
grant insert (cycle,station,lat,lon,z,version,digest,start_at,profile_day,profile_station,hours)
    on public.meteo74_audit_forecasts to service_role;
grant insert (day,scores) on public.meteo74_audit_scores to service_role;

-- Filter before transfer. At most 24 valid UTC hours per stored run.
create function public.meteo74_audit_for_day(target date)
returns table (cycle timestamptz, issued_at timestamptz, station text, lat double precision,
    lon double precision, z integer, version text, start_at bigint, hours jsonb)
language sql stable security invoker set search_path = '' as $$
    with bounds as (select target::timestamp at time zone 'UTC' as first)
    select f.cycle, f.issued_at, f.station, f.lat, f.lon, f.z, f.version, f.start_at, selected.hours
    from public.meteo74_audit_forecasts f cross join bounds b
    cross join lateral (
        select jsonb_agg(v) as hours
        from jsonb_array_elements(f.hours) v
        where (v->>0)::bigint >= extract(epoch from b.first)
          and (v->>0)::bigint < extract(epoch from b.first) + 86400
    ) selected
    where f.cycle >= b.first - interval '264 hours' and f.cycle < b.first + interval '24 hours'
      and selected.hours is not null;
$$;
revoke all on function public.meteo74_audit_for_day(date) from public, anon, authenticated;
grant execute on function public.meteo74_audit_for_day(date) to service_role;
notify pgrst, 'reload schema';

-- Two UTC starts plus a retry, authenticating the worker at execution time.
select cron.schedule('meteo74_verify_forecasts', '10,40 5,17 * * *', $job$
    select net.http_post(
        url := 'https://bepcgggpdtxwaifiyrah.supabase.co/functions/v1/meteo74-audit',
        headers := jsonb_build_object(
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJlcGNnZ2dwZHR4d2FpZml5cmFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1OTg5NTksImV4cCI6MjExMTE3NDk1OX0.qRCXb7lLdpZT6seIgmQ7jTRCgaPirbHSorYvrxnebwk',
            'Content-Type', 'application/json',
            'x-learning-key', token::text
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 90000
    )
    from public.meteo74_skill where id = 1;
$job$);
