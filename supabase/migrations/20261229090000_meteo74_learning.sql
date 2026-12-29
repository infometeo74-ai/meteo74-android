-- Only aggregated station/model scores are made available via the Edge function.
create table public.meteo74_learning (
    day date primary key,
    samples jsonb not null check (jsonb_typeof(samples) = 'array' and jsonb_array_length(samples) >= 24)
);

create table public.meteo74_skill (
    id integer primary key default 1 check (id = 1),
    report jsonb,
    token uuid not null default gen_random_uuid(),
    through_day text generated always as (report->>'through') stored,
    check (report is null or (
        report @> '{"version": 1, "sites": []}'::jsonb
        and through_day is not null and through_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    ))
);
alter table public.meteo74_learning enable row level security;
alter table public.meteo74_skill enable row level security;
revoke all on table public.meteo74_learning, public.meteo74_skill from public, anon, authenticated, service_role;
grant select, insert, delete on table public.meteo74_learning to service_role;
grant select, update (report) on table public.meteo74_skill to service_role;
insert into public.meteo74_skill default values;

-- The second run retries an incomplete collection or publication. Read the
-- private key at execution time so the scheduled SQL contains no secret.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('meteo74_learn_forecasts', '30 7,15 * * *', $job$
    select net.http_post(
        url := 'https://bepcgggpdtxwaifiyrah.supabase.co/functions/v1/meteo74-learning',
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
