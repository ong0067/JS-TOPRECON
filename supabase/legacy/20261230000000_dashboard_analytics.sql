BEGIN;

DO $migration$
DECLARE
  v_vehicles regclass := pg_catalog.to_regclass('public.vehicles');
  v_vehicle_images regclass := pg_catalog.to_regclass('public.vehicle_images');
  v_admin_users regclass := pg_catalog.to_regclass('public.admin_users');
  v_id_attnum smallint;
  v_id_type_oid oid;
  v_id_typmod integer;
  v_id_type text;
  v_id_not_null boolean;
  v_brand_attnum smallint;
  v_brand_type_oid oid;
  v_brand_not_null boolean;
  v_model_attnum smallint;
  v_model_type_oid oid;
  v_model_not_null boolean;
  v_year_attnum smallint;
  v_year_type_oid oid;
  v_year_not_null boolean;
  v_image_vehicle_id_attnum smallint;
  v_image_vehicle_id_type_oid oid;
  v_image_vehicle_id_typmod integer;
  v_image_vehicle_id_not_null boolean;
  v_storage_path_attnum smallint;
  v_storage_path_type_oid oid;
  v_storage_path_not_null boolean;
  v_storage_path_unique boolean;
  v_is_main_type_oid oid;
  v_is_main_not_null boolean;
  v_display_order_type_oid oid;
  v_display_order_not_null boolean;
  v_admin_user_id_attnum smallint;
  v_admin_user_id_type_oid oid;
  v_admin_user_id_not_null boolean;
  v_admin_user_id_unique boolean;
  v_image_vehicle_id_foreign_key boolean;
  v_auth_uid_type_oid oid;
  v_page_events_sequence regclass;
  v_vehicle_events_sequence regclass;
BEGIN
  IF pg_catalog.to_regclass('public.page_view_events') IS NOT NULL
    OR pg_catalog.to_regclass('public.vehicle_view_events') IS NOT NULL THEN
    RAISE EXCEPTION 'Analytics event relations already exist; inspect them before applying this migration.';
  END IF;

  IF v_vehicles IS NULL OR v_vehicle_images IS NULL OR v_admin_users IS NULL THEN
    RAISE EXCEPTION 'Expected public.vehicles, public.vehicle_images, and public.admin_users relations.';
  END IF;

  SELECT attribute.attnum, attribute.atttypid,
    attribute.atttypmod,
    attribute.attnotnull,
    pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
  INTO v_id_attnum, v_id_type_oid, v_id_typmod, v_id_not_null, v_id_type
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicles
    AND attribute.attname = 'id'
    AND NOT attribute.attisdropped;

  IF v_id_attnum IS NULL OR v_id_type IS NULL OR NOT v_id_not_null THEN
    RAISE EXCEPTION 'public.vehicles.id must exist and be NOT NULL.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = v_vehicles
      AND constraint_row.contype = 'p'
      AND constraint_row.conkey = ARRAY[v_id_attnum]::smallint[]
  ) THEN
    RAISE EXCEPTION 'public.vehicles.id is not the sole primary key; inspect the vehicle schema.';
  END IF;

  SELECT attribute.attnum, attribute.atttypid, attribute.atttypmod, attribute.attnotnull
  INTO v_image_vehicle_id_attnum, v_image_vehicle_id_type_oid,
    v_image_vehicle_id_typmod, v_image_vehicle_id_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicle_images
    AND attribute.attname = 'vehicle_id'
    AND NOT attribute.attisdropped;

  IF v_image_vehicle_id_attnum IS NULL
    OR v_image_vehicle_id_type_oid <> v_id_type_oid
    OR v_image_vehicle_id_typmod <> v_id_typmod
    OR NOT v_image_vehicle_id_not_null THEN
    RAISE EXCEPTION 'public.vehicle_images.vehicle_id must be NOT NULL and exactly match public.vehicles.id.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = v_vehicle_images
      AND constraint_row.confrelid = v_vehicles
      AND constraint_row.contype = 'f'
      AND constraint_row.conkey = ARRAY[v_image_vehicle_id_attnum]::smallint[]
      AND constraint_row.confkey = ARRAY[v_id_attnum]::smallint[]
  )
  INTO v_image_vehicle_id_foreign_key;

  IF NOT v_image_vehicle_id_foreign_key THEN
    RAISE EXCEPTION 'public.vehicle_images.vehicle_id must reference public.vehicles(id).';
  END IF;

  SELECT attribute.attnum, attribute.atttypid, attribute.attnotnull
  INTO v_brand_attnum, v_brand_type_oid, v_brand_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicles
    AND attribute.attname = 'brand'
    AND NOT attribute.attisdropped;
  SELECT attribute.attnum, attribute.atttypid, attribute.attnotnull
  INTO v_model_attnum, v_model_type_oid, v_model_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicles
    AND attribute.attname = 'model'
    AND NOT attribute.attisdropped;
  SELECT attribute.attnum, attribute.atttypid, attribute.attnotnull
  INTO v_year_attnum, v_year_type_oid, v_year_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicles
    AND attribute.attname = 'year'
    AND NOT attribute.attisdropped;

  IF v_brand_attnum IS NULL
    OR NOT v_brand_not_null
    OR v_brand_type_oid NOT IN (
      'pg_catalog.text'::regtype,
      'pg_catalog.varchar'::regtype,
      'pg_catalog.bpchar'::regtype
    ) THEN
    RAISE EXCEPTION 'public.vehicles.brand must be NOT NULL and use a text-compatible type.';
  END IF;
  IF v_model_attnum IS NULL
    OR NOT v_model_not_null
    OR v_model_type_oid NOT IN (
      'pg_catalog.text'::regtype,
      'pg_catalog.varchar'::regtype,
      'pg_catalog.bpchar'::regtype
    ) THEN
    RAISE EXCEPTION 'public.vehicles.model must be NOT NULL and use a text-compatible type.';
  END IF;
  IF v_year_attnum IS NULL
    OR NOT v_year_not_null
    OR v_year_type_oid NOT IN (
      'pg_catalog.int2'::regtype,
      'pg_catalog.int4'::regtype,
      'pg_catalog.int8'::regtype
    ) THEN
    RAISE EXCEPTION 'public.vehicles.year must be NOT NULL and use a smallint, integer, or bigint type.';
  END IF;

  SELECT attribute.attnum, attribute.atttypid, attribute.attnotnull
  INTO v_storage_path_attnum, v_storage_path_type_oid, v_storage_path_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicle_images
    AND attribute.attname = 'storage_path'
    AND NOT attribute.attisdropped;
  IF v_storage_path_attnum IS NULL
    OR v_storage_path_type_oid NOT IN (
      'pg_catalog.text'::regtype,
      'pg_catalog.varchar'::regtype,
      'pg_catalog.bpchar'::regtype
    )
    OR NOT v_storage_path_not_null THEN
    RAISE EXCEPTION 'public.vehicle_images.storage_path must be NOT NULL and use a text-compatible type.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_row
    WHERE index_row.indrelid = v_vehicle_images
      AND index_row.indisunique
      AND index_row.indisvalid
      AND index_row.indpred IS NULL
      AND index_row.indexprs IS NULL
      AND index_row.indnkeyatts = 1
      AND index_row.indkey[0] = v_storage_path_attnum
  )
  INTO v_storage_path_unique;
  IF NOT v_storage_path_unique THEN
    RAISE EXCEPTION 'public.vehicle_images.storage_path must have a valid single-column UNIQUE constraint or index.';
  END IF;

  SELECT attribute.atttypid, attribute.attnotnull
  INTO v_is_main_type_oid, v_is_main_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicle_images
    AND attribute.attname = 'is_main'
    AND NOT attribute.attisdropped;
  IF v_is_main_type_oid IS DISTINCT FROM 'pg_catalog.bool'::regtype
    OR NOT v_is_main_not_null THEN
    RAISE EXCEPTION 'public.vehicle_images.is_main must be a NOT NULL boolean.';
  END IF;

  SELECT attribute.atttypid, attribute.attnotnull
  INTO v_display_order_type_oid, v_display_order_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_vehicle_images
    AND attribute.attname = 'display_order'
    AND NOT attribute.attisdropped;
  IF v_display_order_type_oid IS NULL
    OR v_display_order_type_oid NOT IN (
      'pg_catalog.int2'::regtype,
      'pg_catalog.int4'::regtype,
      'pg_catalog.int8'::regtype
    )
    OR NOT v_display_order_not_null THEN
    RAISE EXCEPTION 'public.vehicle_images.display_order must be a NOT NULL integer type.';
  END IF;

  SELECT attribute.attnum, attribute.atttypid, attribute.attnotnull
  INTO v_admin_user_id_attnum, v_admin_user_id_type_oid, v_admin_user_id_not_null
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = v_admin_users
    AND attribute.attname = 'user_id'
    AND NOT attribute.attisdropped;
  IF v_admin_user_id_attnum IS NULL
    OR v_admin_user_id_type_oid IS DISTINCT FROM 'pg_catalog.uuid'::regtype
    OR NOT v_admin_user_id_not_null THEN
    RAISE EXCEPTION 'public.admin_users.user_id must be a NOT NULL uuid matching auth.uid().';
  END IF;

  SELECT procedure_row.prorettype
  INTO v_auth_uid_type_oid
  FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid = pg_catalog.to_regprocedure('auth.uid()');
  IF v_auth_uid_type_oid IS DISTINCT FROM 'pg_catalog.uuid'::regtype THEN
    RAISE EXCEPTION 'auth.uid() must exist and return uuid.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_row
    WHERE index_row.indrelid = v_admin_users
      AND index_row.indisunique
      AND index_row.indisvalid
      AND index_row.indpred IS NULL
      AND index_row.indexprs IS NULL
      AND index_row.indnkeyatts = 1
      AND index_row.indkey[0] = v_admin_user_id_attnum
  )
  INTO v_admin_user_id_unique;
  IF NOT v_admin_user_id_unique THEN
    RAISE EXCEPTION 'public.admin_users.user_id must have a valid single-column UNIQUE constraint or index.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon')
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated')
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION 'Expected Supabase anon, authenticated, and service_role roles.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.vehicles
    WHERE brand IS NULL OR pg_catalog.btrim(brand::text) = ''
      OR model IS NULL OR pg_catalog.btrim(model::text) = ''
      OR year < 1900 OR year > 2100
  ) THEN
    RAISE EXCEPTION 'public.vehicles contains invalid brand, model, or year values.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.vehicle_images
    WHERE storage_path IS NULL OR pg_catalog.btrim(storage_path::text) = ''
      OR display_order < 0
  ) THEN
    RAISE EXCEPTION 'public.vehicle_images contains invalid storage_path or display_order values.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.vehicle_images
    GROUP BY vehicle_id
    HAVING pg_catalog.count(*) FILTER (WHERE is_main) <> 1
  ) THEN
    RAISE EXCEPTION 'Every non-empty vehicle gallery must have exactly one Main Picture.';
  END IF;

  CREATE TABLE public.page_view_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    page_type text NOT NULL CHECK (
      page_type IN ('home', 'inventory', 'about', 'contact', 'vehicle_detail')
    ),
    page_path text NOT NULL CHECK (
      page_path IN ('index.html', 'inventory.html', 'about.html', 'contact.html', 'car-details.html')
    ),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT page_view_events_page_route_check CHECK (
      (page_type = 'home' AND page_path = 'index.html')
      OR (page_type = 'inventory' AND page_path = 'inventory.html')
      OR (page_type = 'about' AND page_path = 'about.html')
      OR (page_type = 'contact' AND page_path = 'contact.html')
      OR (page_type = 'vehicle_detail' AND page_path = 'car-details.html')
    )
  );

  EXECUTE pg_catalog.format(
    'CREATE TABLE public.vehicle_view_events (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      vehicle_id %s REFERENCES public.vehicles(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )',
    v_id_type
  );

  v_page_events_sequence := pg_catalog.to_regclass(
    pg_catalog.pg_get_serial_sequence('public.page_view_events', 'id')
  );
  v_vehicle_events_sequence := pg_catalog.to_regclass(
    pg_catalog.pg_get_serial_sequence('public.vehicle_view_events', 'id')
  );

  IF v_page_events_sequence IS NULL OR v_vehicle_events_sequence IS NULL THEN
    RAISE EXCEPTION 'Could not identify the new analytics identity sequences.';
  END IF;

  EXECUTE pg_catalog.format(
    'REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated',
    v_page_events_sequence
  );
  EXECUTE pg_catalog.format(
    'REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated',
    v_vehicle_events_sequence
  );
END;
$migration$;

CREATE INDEX jstoprecon_page_view_events_created_at_idx
  ON public.page_view_events (created_at);
CREATE INDEX jstoprecon_vehicle_view_events_created_at_vehicle_id_idx
  ON public.vehicle_view_events (created_at, vehicle_id);
CREATE INDEX jstoprecon_vehicle_view_events_vehicle_id_created_at_idx
  ON public.vehicle_view_events (vehicle_id, created_at);

ALTER TABLE public.page_view_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_view_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.page_view_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.vehicle_view_events FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.record_page_view(p_page_type text, p_page_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_page_type IS NULL OR p_page_path IS NULL THEN
    RAISE EXCEPTION 'Page type and path are required.' USING ERRCODE = '22023';
  END IF;

  IF NOT (
    (p_page_type = 'home' AND p_page_path = 'index.html')
    OR (p_page_type = 'inventory' AND p_page_path = 'inventory.html')
    OR (p_page_type = 'about' AND p_page_path = 'about.html')
    OR (p_page_type = 'contact' AND p_page_path = 'contact.html')
    OR (p_page_type = 'vehicle_detail' AND p_page_path = 'car-details.html')
  ) THEN
    RAISE EXCEPTION 'Unsupported public page view.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.page_view_events (page_type, page_path)
  VALUES (p_page_type, p_page_path);
END;
$function$;

CREATE FUNCTION public.record_vehicle_view(p_vehicle_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_inserted_count bigint;
BEGIN
  IF p_vehicle_id IS NULL OR pg_catalog.btrim(p_vehicle_id) = '' THEN
    RAISE EXCEPTION 'A vehicle ID is required.' USING ERRCODE = '22023';
  END IF;

  EXECUTE
    'INSERT INTO public.vehicle_view_events (vehicle_id)
     SELECT vehicle.id
     FROM public.vehicles AS vehicle
     WHERE vehicle.id::text = $1'
  USING pg_catalog.btrim(p_vehicle_id);

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
  IF v_inserted_count <> 1 THEN
    RAISE EXCEPTION 'The requested vehicle does not exist.' USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

CREATE FUNCTION public.get_admin_traffic_analytics(p_from date, p_to date)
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
  v_previous_views bigint;
  v_total_views bigint;
  v_today_start timestamptz;
  v_tomorrow_start timestamptz;
  v_yesterday_start timestamptz;
  v_today_views bigint;
  v_yesterday_views bigint;
  v_daily_views jsonb;
  v_growth_percent numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS admin_user
    WHERE admin_user.user_id::text = auth.uid()::text
  ) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to > v_today THEN
    RAISE EXCEPTION 'The analytics date range is invalid.' USING ERRCODE = '22023';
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
  FROM public.page_view_events AS event
  WHERE event.created_at >= v_current_start
    AND event.created_at < v_current_end;

  SELECT pg_catalog.count(*)
  INTO v_previous_views
  FROM public.page_view_events AS event
  WHERE event.created_at >= v_previous_start
    AND event.created_at < v_current_start;

  SELECT
    pg_catalog.count(*) FILTER (
      WHERE event.created_at >= v_today_start AND event.created_at < v_tomorrow_start
    ),
    pg_catalog.count(*) FILTER (
      WHERE event.created_at >= v_yesterday_start AND event.created_at < v_today_start
    )
  INTO v_today_views, v_yesterday_views
  FROM public.page_view_events AS event;

  WITH daily_counts AS (
    SELECT
      (event.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS view_date,
      pg_catalog.count(*) AS views
    FROM public.page_view_events AS event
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
      pg_catalog.jsonb_build_object('date', dates.view_date, 'views', COALESCE(daily_counts.views, 0))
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

CREATE FUNCTION public.get_admin_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_today date := (pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_traffic jsonb;
  v_total_views bigint;
  v_total_vehicles bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS admin_user
    WHERE admin_user.user_id::text = auth.uid()::text
  ) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.count(*) INTO v_total_views
  FROM public.page_view_events;

  SELECT pg_catalog.count(*) INTO v_total_vehicles
  FROM public.vehicles;

  v_traffic := public.get_admin_traffic_analytics(v_today - 29, v_today);

  RETURN pg_catalog.jsonb_build_object(
    'total_website_views', v_total_views,
    'today_views', (v_traffic ->> 'today_views')::bigint,
    'total_vehicles', v_total_vehicles,
    'traffic_growth_percent', v_traffic -> 'growth_percent'
  );
END;
$function$;

CREATE FUNCTION public.get_admin_vehicle_rankings(p_period text)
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
    WHERE admin_user.user_id::text = auth.uid()::text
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
    FROM public.vehicle_view_events AS event
    WHERE event.vehicle_id IS NOT NULL
      AND (v_start IS NULL OR event.created_at >= v_start)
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
    pg_catalog.round((vehicle_counts.views::numeric * 100) / NULLIF(totals.views, 0), 1)
  FROM vehicle_counts
  JOIN public.vehicles AS vehicle ON vehicle.id = vehicle_counts.vehicle_id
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

REVOKE ALL ON FUNCTION public.record_page_view(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_vehicle_view(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_admin_traffic_analytics(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_admin_dashboard_summary() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_admin_vehicle_rankings(text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_page_view(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_vehicle_view(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_traffic_analytics(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_vehicle_rankings(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
