BEGIN;

-- Fail before creating anything if the confirmed business schema or new object
-- names do not match this migration's assumptions. Existing business tables are
-- inspected only; this migration never changes them.
DO $preflight$
DECLARE
  v_vehicle_id_attnum smallint;
  v_admin_user_id_attnum smallint;
  v_auth_uid_type oid;
BEGIN
  IF pg_catalog.to_regclass('public.vehicles') IS NULL
    OR pg_catalog.to_regclass('public.vehicle_images') IS NULL
    OR pg_catalog.to_regclass('public.admin_users') IS NULL THEN
    RAISE EXCEPTION 'Expected public.vehicles, public.vehicle_images, and public.admin_users.';
  END IF;

  IF pg_catalog.to_regclass('public.analytics_page_views') IS NOT NULL
    OR pg_catalog.to_regclass('public.analytics_vehicle_views') IS NOT NULL THEN
    RAISE EXCEPTION 'A v2 Analytics table already exists; inspect it before applying this migration.';
  END IF;

  IF pg_catalog.to_regclass('public.analytics_page_views_id_seq') IS NOT NULL
    OR pg_catalog.to_regclass('public.analytics_vehicle_views_id_seq') IS NOT NULL
    OR pg_catalog.to_regclass('public.jstoprecon_analytics_page_views_created_at_idx') IS NOT NULL
    OR pg_catalog.to_regclass('public.jstoprecon_analytics_vehicle_views_created_at_vehicle_id_idx') IS NOT NULL
    OR pg_catalog.to_regclass('public.jstoprecon_analytics_vehicle_views_vehicle_id_created_at_idx') IS NOT NULL THEN
    RAISE EXCEPTION 'A v2 Analytics sequence or index name is already in use.';
  END IF;

  SELECT attribute.attnum
  INTO v_vehicle_id_attnum
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicles')
    AND attribute.attname = 'id'
    AND attribute.atttypid = 'pg_catalog.text'::regtype
    AND attribute.attnotnull
    AND NOT attribute.attisdropped;

  IF v_vehicle_id_attnum IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = pg_catalog.to_regclass('public.vehicles')
      AND constraint_row.contype = 'p'
      AND constraint_row.conkey = ARRAY[v_vehicle_id_attnum]::smallint[]
  ) THEN
    RAISE EXCEPTION 'public.vehicles.id must remain a NOT NULL TEXT primary key.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicles')
      AND attribute.attname = 'brand'
      AND attribute.atttypid = 'pg_catalog.text'::regtype
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicles')
      AND attribute.attname = 'model'
      AND attribute.atttypid = 'pg_catalog.text'::regtype
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicles')
      AND attribute.attname = 'year'
      AND attribute.atttypid = 'pg_catalog.int4'::regtype
      AND NOT attribute.attisdropped
  ) THEN
    RAISE EXCEPTION 'public.vehicles.brand, model, and year do not match the confirmed Analytics contract.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicle_images')
      AND attribute.attname = 'vehicle_id'
      AND attribute.atttypid = 'pg_catalog.text'::regtype
      AND attribute.attnotnull
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicle_images')
      AND attribute.attname = 'storage_path'
      AND attribute.atttypid = 'pg_catalog.text'::regtype
      AND attribute.attnotnull
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicle_images')
      AND attribute.attname = 'display_order'
      AND attribute.atttypid = 'pg_catalog.int4'::regtype
      AND attribute.attnotnull
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = pg_catalog.to_regclass('public.vehicle_images')
      AND attribute.attname = 'is_main'
      AND attribute.atttypid = 'pg_catalog.bool'::regtype
      AND attribute.attnotnull
      AND NOT attribute.attisdropped
  ) THEN
    RAISE EXCEPTION 'public.vehicle_images columns do not match the confirmed Analytics contract.';
  END IF;

  SELECT attribute.attnum
  INTO v_admin_user_id_attnum
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = pg_catalog.to_regclass('public.admin_users')
    AND attribute.attname = 'user_id'
    AND attribute.atttypid = 'pg_catalog.uuid'::regtype
    AND attribute.attnotnull
    AND NOT attribute.attisdropped;

  IF v_admin_user_id_attnum IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = pg_catalog.to_regclass('public.admin_users')
      AND constraint_row.contype = 'p'
      AND constraint_row.conkey = ARRAY[v_admin_user_id_attnum]::smallint[]
  ) THEN
    RAISE EXCEPTION 'public.admin_users.user_id must remain a NOT NULL UUID primary key.';
  END IF;

  SELECT procedure_row.prorettype
  INTO v_auth_uid_type
  FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid = pg_catalog.to_regprocedure('auth.uid()');

  IF v_auth_uid_type IS DISTINCT FROM 'pg_catalog.uuid'::regtype THEN
    RAISE EXCEPTION 'auth.uid() must exist and return UUID.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon')
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated')
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION 'Expected Supabase anon, authenticated, and service_role roles.';
  END IF;
END;
$preflight$;

-- General qualified public page views. Detail-page views are stored separately.
CREATE TABLE public.analytics_page_views (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_type text NOT NULL
    CONSTRAINT analytics_page_views_page_type_check
    CHECK (page_type IN ('home', 'inventory', 'about', 'contact')),
  -- Edge Function normalization: "/" becomes "index.html"; "/index.html"
  -- remains "index.html". Other supported pages must use their exact allowed
  -- filenames: "inventory.html", "about.html", or "contact.html".
  page_path text NOT NULL
    CONSTRAINT analytics_page_views_page_path_check
    CHECK (page_path IN ('index.html', 'inventory.html', 'about.html', 'contact.html')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT analytics_page_views_type_path_check CHECK (
    (page_type = 'home' AND page_path = 'index.html')
    OR (page_type = 'inventory' AND page_path = 'inventory.html')
    OR (page_type = 'about' AND page_path = 'about.html')
    OR (page_type = 'contact' AND page_path = 'contact.html')
  )
);

-- Keep event rows when a vehicle is removed. The nullable FK becomes NULL;
-- historical events remain, but are no longer attributed to a current vehicle.
CREATE TABLE public.analytics_vehicle_views (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_id text NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT analytics_vehicle_views_vehicle_id_fkey
    FOREIGN KEY (vehicle_id)
    REFERENCES public.vehicles(id)
    ON DELETE SET NULL
);

-- Date filtering for page traffic and period-filtered vehicle rankings.
CREATE INDEX jstoprecon_analytics_page_views_created_at_idx
  ON public.analytics_page_views (created_at);
CREATE INDEX jstoprecon_analytics_vehicle_views_created_at_vehicle_id_idx
  ON public.analytics_vehicle_views (created_at, vehicle_id);

-- Vehicle-first ordering also supports All Time grouping by vehicle.
CREATE INDEX jstoprecon_analytics_vehicle_views_vehicle_id_created_at_idx
  ON public.analytics_vehicle_views (vehicle_id, created_at);

-- No policies are created. Browser roles receive no direct table access.
ALTER TABLE public.analytics_page_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_vehicle_views ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.analytics_page_views, public.analytics_vehicle_views
  FROM PUBLIC, anon, authenticated, service_role;

-- A future server-side Edge Function may insert only event data. It cannot
-- supply ids or timestamps through these column-level grants.
GRANT INSERT (page_type, page_path)
  ON TABLE public.analytics_page_views TO service_role;
GRANT INSERT (vehicle_id)
  ON TABLE public.analytics_vehicle_views TO service_role;

-- Identity defaults need sequence usage for server-side inserts.
REVOKE ALL ON SEQUENCE
  public.analytics_page_views_id_seq,
  public.analytics_vehicle_views_id_seq
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SEQUENCE
  public.analytics_page_views_id_seq,
  public.analytics_vehicle_views_id_seq
  TO service_role;

-- These Admin RPC names also exist in the legacy migration. Their argument and
-- return signatures are retained so this replaces only their implementations
-- if the legacy migration was applied; incompatible remote signatures fail.
-- Traffic statistics cover qualified general page views only.
CREATE OR REPLACE FUNCTION public.get_admin_traffic_analytics(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_today date := (pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_period_days integer;
  v_current_start timestamptz;
  v_current_end timestamptz;
  v_previous_start timestamptz;
  v_today_start timestamptz;
  v_tomorrow_start timestamptz;
  v_yesterday_start timestamptz;
  v_total_views bigint;
  v_previous_views bigint;
  v_today_views bigint;
  v_yesterday_views bigint;
  v_daily_views jsonb;
  v_growth_percent numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS admin_user
    WHERE admin_user.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  IF p_from IS NULL OR p_to IS NULL
    OR NOT pg_catalog.isfinite(p_from) OR NOT pg_catalog.isfinite(p_to)
    OR p_to < p_from OR p_to > v_today THEN
    RAISE EXCEPTION 'The analytics date range is invalid.' USING ERRCODE = '22023';
  END IF;

  -- Bound the chart and response size even if the RPC is called directly.
  IF (p_to - p_from) > 365 THEN
    RAISE EXCEPTION 'Choose a date range of at most 366 days.' USING ERRCODE = '22023';
  END IF;
  v_period_days := p_to - p_from + 1;
  v_current_start := p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_current_end := (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_previous_start := (p_from - v_period_days)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_today_start := v_today::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_tomorrow_start := (v_today + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_yesterday_start := (v_today - 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';

  SELECT pg_catalog.count(*)
  INTO v_total_views
  FROM public.analytics_page_views AS event
  WHERE event.created_at >= v_current_start
    AND event.created_at < v_current_end;

  SELECT pg_catalog.count(*)
  INTO v_previous_views
  FROM public.analytics_page_views AS event
  WHERE event.created_at >= v_previous_start
    AND event.created_at < v_current_start;

  SELECT pg_catalog.count(*)
  INTO v_today_views
  FROM public.analytics_page_views AS event
  WHERE event.created_at >= v_today_start
    AND event.created_at < v_tomorrow_start;

  SELECT pg_catalog.count(*)
  INTO v_yesterday_views
  FROM public.analytics_page_views AS event
  WHERE event.created_at >= v_yesterday_start
    AND event.created_at < v_today_start;

  WITH daily_counts AS (
    SELECT
      (event.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS view_date,
      pg_catalog.count(*) AS views
    FROM public.analytics_page_views AS event
    WHERE event.created_at >= v_current_start
      AND event.created_at < v_current_end
    GROUP BY 1
  ),
  dates AS (
    SELECT pg_catalog.generate_series(
      p_from::timestamp,
      p_to::timestamp,
      interval '1 day'
    )::date AS view_date
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'date', dates.view_date,
        'views', COALESCE(daily_counts.views, 0)
      )
      ORDER BY dates.view_date
    ),
    '[]'::jsonb
  )
  INTO v_daily_views
  FROM dates
  LEFT JOIN daily_counts USING (view_date);

  IF v_previous_views = 0 THEN
    v_growth_percent := CASE WHEN v_total_views = 0 THEN 0::numeric ELSE NULL END;
  ELSE
    v_growth_percent := pg_catalog.round(
      ((v_total_views - v_previous_views)::numeric / v_previous_views) * 100,
      1
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'total_views', v_total_views,
    'today_views', v_today_views,
    'yesterday_views', v_yesterday_views,
    'average_daily_views', pg_catalog.round(v_total_views::numeric / v_period_days, 1),
    'previous_total_views', v_previous_views,
    'growth_percent', v_growth_percent,
    'daily_views', v_daily_views
  );
END;
$function$;

-- The total and traffic figures are page-view counts only. total_vehicles is
-- retained for the existing Dashboard client during the staged frontend rebuild.
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_today date := (pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_total_page_views bigint;
  v_total_vehicles bigint;
  v_traffic jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS admin_user
    WHERE admin_user.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.count(*)
  INTO v_total_page_views
  FROM public.analytics_page_views;

  SELECT pg_catalog.count(*)
  INTO v_total_vehicles
  FROM public.vehicles;

  v_traffic := public.get_admin_traffic_analytics(v_today - 29, v_today);

  RETURN pg_catalog.jsonb_build_object(
    'total_website_views', v_total_page_views,
    'today_views', v_traffic -> 'today_views',
    'yesterday_views', v_traffic -> 'yesterday_views',
    'average_daily_views', v_traffic -> 'average_daily_views',
    'traffic_growth_percent', v_traffic -> 'growth_percent',
    'total_vehicles', v_total_vehicles
  );
END;
$function$;

-- Percentages use only events joined to vehicles that still exist.
CREATE OR REPLACE FUNCTION public.get_admin_vehicle_rankings(p_period text)
RETURNS TABLE (
  vehicle_id text,
  brand text,
  model text,
  vehicle_year integer,
  image_path text,
  total_views bigint,
  percentage_of_total numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_today date := (pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_start timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS admin_user
    WHERE admin_user.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  CASE p_period
    WHEN 'today' THEN
      v_start := v_today::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
    WHEN '7_days' THEN
      v_start := (v_today - 6)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
    WHEN '30_days' THEN
      v_start := (v_today - 29)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
    WHEN 'all_time' THEN
      v_start := NULL;
    ELSE
      RAISE EXCEPTION 'Unsupported vehicle ranking period.' USING ERRCODE = '22023';
  END CASE;

  RETURN QUERY
  WITH vehicle_counts AS (
    SELECT event.vehicle_id, pg_catalog.count(*) AS views
    FROM public.analytics_vehicle_views AS event
    JOIN public.vehicles AS existing_vehicle
      ON existing_vehicle.id = event.vehicle_id
    WHERE v_start IS NULL OR event.created_at >= v_start
    GROUP BY event.vehicle_id
  ),
  totals AS (
    SELECT COALESCE(pg_catalog.sum(vehicle_counts.views), 0)::numeric AS views
    FROM vehicle_counts
  )
  SELECT
    vehicle.id::text,
    vehicle.brand::text,
    vehicle.model::text,
    vehicle.year::integer,
    main_image.storage_path::text,
    vehicle_counts.views,
    pg_catalog.round(
      (vehicle_counts.views::numeric * 100) / NULLIF(totals.views, 0),
      1
    )
  FROM vehicle_counts
  JOIN public.vehicles AS vehicle
    ON vehicle.id = vehicle_counts.vehicle_id
  CROSS JOIN totals
  LEFT JOIN LATERAL (
    SELECT image.storage_path
    FROM public.vehicle_images AS image
    WHERE image.vehicle_id = vehicle.id
    ORDER BY image.is_main DESC, image.display_order ASC, image.storage_path ASC
    LIMIT 1
  ) AS main_image ON true
  WHERE vehicle_counts.views > 0
  ORDER BY vehicle_counts.views DESC, vehicle.brand ASC, vehicle.model ASC, vehicle.id ASC;
END;
$function$;

-- Admin data is available only through the authenticated, in-function Admin check.
REVOKE ALL ON FUNCTION public.get_admin_dashboard_summary()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_admin_traffic_analytics(date, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_admin_vehicle_rankings(text)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_traffic_analytics(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_vehicle_rankings(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
