-- READ ONLY. For checking the deployment state; v2 is already applied on js-toprecon.
-- No business rows, credentials, or mutations. Review every result.
SELECT current_database() AS database_name, current_user AS executing_role;

SELECT name, pg_catalog.to_regclass(name) IS NOT NULL AS exists
FROM (VALUES
  ('public.vehicles'), ('public.vehicle_images'), ('public.admin_users'),
  ('public.page_view_events'), ('public.vehicle_view_events'),
  ('public.analytics_page_views'), ('public.analytics_vehicle_views'),
  ('supabase_migrations.schema_migrations')
) AS objects(name)
ORDER BY name;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('vehicles','vehicle_images','admin_users',
                    'analytics_page_views','analytics_vehicle_views')
ORDER BY table_name, ordinal_position;

SELECT c.relname AS table_name, con.conname AS constraint_name,
       pg_catalog.pg_get_constraintdef(con.oid) AS definition
FROM pg_catalog.pg_constraint AS con
JOIN pg_catalog.pg_class AS c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('vehicles','vehicle_images','admin_users',
                    'analytics_page_views','analytics_vehicle_views')
ORDER BY c.relname, con.conname;

SELECT p.proname AS function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       pg_catalog.pg_get_function_result(p.oid) AS result_type,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN (
  'get_admin_dashboard_summary','get_admin_traffic_analytics','get_admin_vehicle_rankings',
  'record_page_view','record_vehicle_view'))
  OR (n.nspname = 'auth' AND p.proname = 'uid')
ORDER BY n.nspname, p.proname, identity_arguments;

-- If supabase_migrations.schema_migrations is visible, inspect migration history
-- separately with:
-- SELECT version FROM supabase_migrations.schema_migrations
-- WHERE version IN ('20261230000000','20261230152056');
