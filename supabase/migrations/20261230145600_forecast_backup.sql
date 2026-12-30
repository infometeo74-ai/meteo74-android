-- A single private regional forecast, independent of user locations.
create table public.meteo74_forecast_backup (
    id integer primary key check (id=1),
    payload jsonb,
    lease_id uuid,
    lease_until timestamptz not null default 'epoch',
    next_attempt timestamptz not null default 'epoch'
);
alter table public.meteo74_forecast_backup enable row level security;
revoke all on public.meteo74_forecast_backup from public, anon, authenticated;
grant select, update on public.meteo74_forecast_backup to service_role;
insert into public.meteo74_forecast_backup(id) values(1);
