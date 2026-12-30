-- READ ONLY. Run AFTER v2 has been successfully applied.
-- Expect two rows, both RLS enabled, with no browser direct table privileges.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled,
       pg_catalog.has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
       pg_catalog.has_any_column_privilege('anon', c.oid, 'INSERT') AS anon_insert,
       pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select,
       pg_catalog.has_any_column_privilege('authenticated', c.oid, 'INSERT') AS authenticated_insert,
       pg_catalog.has_table_privilege('service_role', c.oid, 'SELECT') AS service_select,
       pg_catalog.has_column_privilege('service_role', c.oid, 'created_at', 'INSERT') AS service_insert_timestamp
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('analytics_page_views','analytics_vehicle_views');

-- Expect service-role INSERT true only on the event columns.
SELECT table_name, column_name,
       pg_catalog.has_column_privilege('service_role',
         pg_catalog.format('public.%I', table_name), column_name, 'INSERT') AS service_insert
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('analytics_page_views','analytics_vehicle_views')
ORDER BY table_name, ordinal_position;

-- Expect exactly the three RPC signatures, security_definer true,
-- anon/service_role false, authenticated true, and empty search_path.
SELECT p.proname AS function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer, p.proconfig AS settings,
       pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') AS service_execute
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN (
  'get_admin_dashboard_summary','get_admin_traffic_analytics','get_admin_vehicle_rankings')
ORDER BY p.proname, arguments;

-- Counts only: no customer or vehicle data returned.
SELECT 'page_views' AS event_type, count(*) AS event_count FROM public.analytics_page_views
UNION ALL
SELECT 'vehicle_views', count(*) FROM public.analytics_vehicle_views;
