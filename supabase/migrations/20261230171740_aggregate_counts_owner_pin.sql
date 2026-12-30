-- No identifier is accepted by the new counters. Check that the retired
-- collection contains no live registrations before retiring its procedures.
lock table meteo74_private.installations in access exclusive mode;
do $$
begin
    if exists(select from meteo74_private.installations) then
        raise exception 'Unexpected legacy participation, review before retiring';
    end if;
end $$;
drop function public.meteo74_private_report(text);
drop function public.meteo74_participate(text,text,boolean);
revoke all on meteo74_private.installations, meteo74_private.activity,
    meteo74_private.withdrawn from service_role;

alter table meteo74_private.owner_access
    add column verifier text,
    add column failures integer not null default 0,
    add column blocked_until timestamptz;
grant update(failures,blocked_until) on meteo74_private.owner_access to service_role;
create table meteo74_private.daily (
    day date primary key,
    active bigint not null check(active>=0),
    firsts bigint not null check(firsts>=0 and firsts<=active)
);
-- One count per (date, version). A return moves a unit to the current
-- bucket. Neither the interval nor the two versions are stored as a pair.
create table meteo74_private.recent (
    day date not null,
    version text not null,
    n bigint not null check(n>=0),
    primary key(day,version)
);
alter table meteo74_private.daily enable row level security;
alter table meteo74_private.recent enable row level security;
revoke all on meteo74_private.daily,meteo74_private.recent from public,anon,authenticated,service_role;
grant select,insert,update on meteo74_private.daily,meteo74_private.recent to service_role;

create function public.meteo74_count(p_day date,p_version text,p_gap integer,p_previous text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
    d date := (now() at time zone 'Europe/Paris')::date;
    pattern constant text := '^[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,5}$';
begin
    if p_day is distinct from d or p_gap is null or p_gap not between 0 and 31 or
       p_version is null or p_version !~ pattern or
       (p_gap<30 and (p_previous is null or p_previous !~ pattern)) or
       (p_gap>=30 and p_previous is not null) or (p_gap=0 and p_version=p_previous)
       then return false; end if;
    insert into meteo74_private.admissions as a(bucket,n)
    values(floor(extract(epoch from now()) / 3600)::bigint,1)
    on conflict(bucket) do update set n=a.n+1 where a.n<30000;
    if not found then return false; end if;

    if p_gap<30 then
        update meteo74_private.recent set n=n-1
        where day=d-p_gap and version=p_previous and n>0;
        -- A same-day change of version must never mint an extra active unit.
        if not found and p_gap=0 then return true; end if;
    end if;
    insert into meteo74_private.recent as r(day,version,n) values(d,p_version,1)
        on conflict(day,version) do update set n=r.n+1;
    if p_gap>0 then
        insert into meteo74_private.daily as s(day,active,firsts)
        values(d,1,(p_gap=31)::int)
        on conflict(day) do update set active=s.active+1,firsts=s.firsts+excluded.firsts;
    end if;
    return true;
end;
$$;
revoke all on function public.meteo74_count(date,text,integer,text) from public,anon,authenticated;
grant execute on function public.meteo74_count(date,text,integer,text) to service_role;

-- The activation key selects the sole owner. A wrong key cannot lock
-- the owner out. Serialize failures for the correct key and require both
-- credentials even when the caller uses biometric unlock on the phone.
create function public.meteo74_owner_report(p_key text,p_proof text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    d date := (now() at time zone 'Europe/Paris')::date;
    u meteo74_private.owner_access%rowtype;
begin
    select * into u from meteo74_private.owner_access
    where singleton and code_hash=p_key and verifier is not null for update;
    if not found then return null; end if;
    if u.blocked_until>now() then return '{"limited":true}'::jsonb; end if;
    if p_proof is null or p_proof !~ '^[0-9a-f]{64}$' or
        extensions.crypt(p_proof,u.verifier) is distinct from u.verifier then
        update meteo74_private.owner_access set
            failures=case when failures>=4 then 0 else failures+1 end,
            blocked_until=case when failures>=4 then now()+interval '15 minutes' else null end
        where singleton;
        if u.failures>=4 then return '{"limited":true}'::jsonb; end if;
        return null;
    end if;
    update meteo74_private.owner_access set failures=0, blocked_until=null where singleton;
    return (
        with totals as (
            select coalesce(sum(n) filter(where day=d),0) as today,
                coalesce(sum(n) filter(where day>=d-6),0) as week,
                coalesce(sum(n),0) as month
            from meteo74_private.recent where day between d-29 and d
        ), curve as (
            select jsonb_agg(jsonb_build_object('day',day,'active',coalesce(active,0),
                'new',coalesce(firsts,0)) order by day) as days
            from (select d-n as day from generate_series(0,29) as g(n)) as calendar
            left join meteo74_private.daily using(day)
        ), versions as (
            select version, sum(n) as n from meteo74_private.recent
            where day between d-29 and d and n>0 group by version
        )
        select jsonb_build_object('date',d,'since',u.started,
            'total',(select coalesce(sum(firsts),0) from meteo74_private.daily),
            'today',today,'week',week,'month',month,'days',days,'versions',
            coalesce((select jsonb_agg(jsonb_build_object('version',version,'count',n)
                order by n desc,version) from versions),'[]'::jsonb))
        from totals cross join curve
    );
end;
$$;
revoke all on function public.meteo74_owner_report(text,text) from public,anon,authenticated;
grant execute on function public.meteo74_owner_report(text,text) to service_role;

select cron.schedule('meteo74_audience_retention','*/30 * * * *',$job$
    delete from meteo74_private.withdrawn where expires<=now();
    delete from meteo74_private.admissions where bucket<floor(extract(epoch from now()) / 3600)::bigint;
    delete from meteo74_private.recent where day<(now() at time zone 'Europe/Paris')::date-29;
    delete from meteo74_private.daily where day<((now() at time zone 'Europe/Paris')::date-interval '25 months')::date;
$job$);
