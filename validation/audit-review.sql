-- Read-only. Run each query separately with project access, never on a phone.
-- Include scheduled slots even when the forecast table has no corresponding row.
with clock as (select now() at time zone 'UTC' as utc),
slots as (
    select (d + h * interval '1 hour') at time zone 'UTC' as cycle
    from clock, generate_series(date_trunc('day',utc) - interval '7 days',
        date_trunc('day',utc),interval '1 day') d cross join (values (5),(17)) t(h)
    where d+h*interval '1 hour'+interval '45 minutes' <= utc
      and d+h*interval '1 hour' >= timestamp '2026-12-29 17:00'
)
select s.cycle, count(f.station) as postes, sum(jsonb_array_length(f.hours)) as heures,
       min(f.issued_at) as debut, max(f.issued_at) as fin,
       count(f.profile_day) as avec_profil, min(f.profile_day) as profil_le_plus_ancien,
       array_agg(distinct f.version) as versions, array_agg(distinct f.digest) as moteurs
from slots s left join public.meteo74_audit_forecasts f using (cycle)
group by s.cycle order by s.cycle desc;

-- A missing score is distinct from a day without a weather event.
with clock as (select (now() at time zone 'UTC')::date as today)
select today-d as jour, s.created_at, jsonb_array_length(s.scores) as groupes
from clock cross join generate_series(2,8) d
left join public.meteo74_audit_scores s on s.day=today-d
where today-d >= date '2026-12-29' order by 1 desc;

-- The sums retain full n-weighting. Never average pre-averaged station errors.
-- Compare forecasts with their original response on exactly the same samples.
with groups as (
    select day, g->>'version' as version, g->>'station' as poste, g->>'lead' as echeance,
        field as mesure, g->field as m
    from public.meteo74_audit_scores cross join lateral jsonb_array_elements(scores) g
    cross join unnest(array['temp','precip','wind','gust','humidity']) field
    where day between (now() at time zone 'UTC')::date-29 and (now() at time zone 'UTC')::date-2
      and g ? field
)
select version, poste, echeance, mesure, count(distinct day) as jours,
    sum((m->>'n')::int) as n,
    round(sum((m->>'rawAbs')::numeric)/sum((m->>'n')::int),3) as erreur_reference,
    round(sum((m->>'abs')::numeric)/sum((m->>'n')::int),3) as erreur_moteur,
    round(sum((m->>'bias')::numeric)/sum((m->>'n')::int),3) as biais_moteur,
    sum((m->>'better')::int) as ameliorees, sum((m->>'worse')::int) as aggravees,
    sum(coalesce(m->>'wet',m->>'frost')::int) as evenements_observes,
    sum((m->>'rawMiss')::int) as manques_reference,
    sum((m->>'miss')::int) as manques_moteur,
    sum(coalesce(m->>'rawFalseWet',m->>'rawFalseFrost')::int) as fausses_alertes_reference,
    sum(coalesce(m->>'falseWet',m->>'falseFrost')::int) as fausses_alertes_moteur
from groups group by version, poste, echeance, mesure order by 1,2,3,4;
