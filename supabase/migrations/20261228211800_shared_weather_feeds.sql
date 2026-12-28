-- Reuse the service-only observation cache and its existing SQL lease.
-- The old keys, rows, permissions and RLS policies are unchanged.
alter table public.meteo74_map_cache
    drop constraint meteo74_map_cache_name_check,
    add constraint meteo74_map_cache_name_check check (name in ('model','stations','ski-sync','live-feeds'));
