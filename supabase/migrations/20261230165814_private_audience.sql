-- Only the gateway's server role may call these functions. The APK holds
-- neither the report credential nor an account with database privileges.
create schema meteo74_private;
revoke all on schema meteo74_private from public, anon, authenticated;
grant usage on schema meteo74_private to service_role;

create table meteo74_private.owner_access (
    singleton boolean primary key default true check(singleton),
    started date not null default (now() at time zone 'Europe/Paris')::date,
    code_hash text check(code_hash ~ '^[0-9a-f]{64}$')
);
-- No report is accessible until a private credential is provisioned out of band.
insert into meteo74_private.owner_access default values;

create table meteo74_private.installations (
    id text primary key check(id ~ '^[0-9a-f]{64}$'),
    first_seen date not null,
    last_seen date not null check(last_seen>=first_seen),
    version text not null check(version ~ '^[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,5}$')
);
create index meteo74_last_seen on meteo74_private.installations(last_seen);
create table meteo74_private.activity (
    id text not null references meteo74_private.installations(id) on delete cascade,
    day date not null,
    primary key (id,day)
);
create index meteo74_daily on meteo74_private.activity(day);
-- Short-lived, separate digest to ignore requests still in flight at withdrawal.
create table meteo74_private.withdrawn (
    marker text primary key,
    expires timestamptz not null
);
-- Bound the amount of new state that a public client can cause in one hour.
create table meteo74_private.admissions (
    bucket bigint primary key,
    n integer not null
);
alter table meteo74_private.owner_access enable row level security;
alter table meteo74_private.installations enable row level security;
alter table meteo74_private.activity enable row level security;
alter table meteo74_private.withdrawn enable row level security;
alter table meteo74_private.admissions enable row level security;
revoke all on all tables in schema meteo74_private from public, anon, authenticated, service_role;
grant select on meteo74_private.owner_access to service_role;
grant select,insert,update,delete on meteo74_private.installations to service_role;
grant select,insert on meteo74_private.activity to service_role;
grant select,insert,update on meteo74_private.withdrawn,meteo74_private.admissions to service_role;

create function public.meteo74_participate(p_id text, p_version text, p_erase boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
    d date := (now() at time zone 'Europe/Paris')::date;
    m text;
    known boolean;
begin
    if p_id is null or p_id !~ '^[0-9a-f]{64}$' or p_erase is null or
       (not p_erase and (p_version is null or p_version !~ '^[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,5}$'))
       then return false; end if;
    m:=encode(sha256(convert_to('withdraw:'||p_id,'UTF8')),'hex');
    perform pg_advisory_xact_lock(hashtextextended(p_id,74));
    if exists(select from meteo74_private.withdrawn where marker=m and expires>now()) then
        return true;
    end if;
    known:=exists(select from meteo74_private.installations where id=p_id);
    if not known then
        insert into meteo74_private.admissions as a(bucket,n)
        values(floor(extract(epoch from now()) / 3600)::bigint,1)
        on conflict(bucket) do update set n=a.n+1 where a.n<3000;
        if not found then return false; end if;
    end if;
    if p_erase then
        delete from meteo74_private.installations where id=p_id;
        insert into meteo74_private.withdrawn(marker,expires)
        values(m,now()+interval '15 minutes')
        on conflict(marker) do update set expires=excluded.expires;
        return true;
    end if;
    insert into meteo74_private.installations as i(id, first_seen, last_seen, version)
    values(p_id,d,d,p_version)
    on conflict(id) do update set last_seen=d, version=p_version
        where i.last_seen<=d and (i.last_seen<>d or i.version<>p_version);
    insert into meteo74_private.activity(id,day) values(p_id,d) on conflict do nothing;
    return true;
end;
$$;
revoke all on function public.meteo74_participate(text,text,boolean) from public,anon,authenticated;
grant execute on function public.meteo74_participate(text,text,boolean) to service_role;

create function public.meteo74_private_report(p_hash text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
    d date := (now() at time zone 'Europe/Paris')::date;
    inception date;
begin
    select started into inception from meteo74_private.owner_access
    where singleton and code_hash=p_hash;
    if not found then return null; end if;
    return (
        with totals as (
            select count(*) as total, count(*) filter(where last_seen=d) as today,
                count(*) filter(where last_seen>=d-6) as week,
                count(*) filter(where last_seen>=d-29) as month
            from meteo74_private.installations
        ), events as (
            select day,count(*) as active from meteo74_private.activity where day between d-29 and d group by day
        ), arrivals as (
            select first_seen as day,count(*) as arrivals from meteo74_private.installations
            where first_seen>=d-29 group by first_seen
        ), curve as (
            select jsonb_agg(jsonb_build_object('day',day,'active',coalesce(active,0),
                'new',coalesce(arrivals,0)) order by day) as days
            from (select d-n as day from generate_series(0,29) as g(n)) as calendar
            left join events using(day) left join arrivals using(day)
        ), versions as (
            select version, count(*) as n from meteo74_private.installations where last_seen>=d-29
            group by version
        )
        select jsonb_build_object('date',d,'since',inception,'total',total,
            'today',today,'week',week,'month',month,'days',days,'versions',
            coalesce((select jsonb_agg(jsonb_build_object('version',version,'count',n)
                order by n desc,version) from versions),'[]'::jsonb))
        from totals cross join curve
    );
end;
$$;
revoke all on function public.meteo74_private_report(text) from public,anon,authenticated;
grant execute on function public.meteo74_private_report(text) to service_role;

select cron.schedule('meteo74_audience_retention','*/30 * * * *',$job$
    delete from meteo74_private.withdrawn where expires<=now();
    delete from meteo74_private.admissions where bucket<floor(extract(epoch from now()) / 3600)::bigint;
    delete from meteo74_private.activity where day<(now() at time zone 'Europe/Paris')::date-29;
    delete from meteo74_private.installations
        where last_seen<=((now() at time zone 'Europe/Paris')::date-interval '12 months')::date;
$job$);
