-- Staff rights, the functions of the admin panel, PRO access, and saved places that follow the account.
-- Staff get no write access to tables. Every change goes through a function below, which checks the role and writes the audit log.

-- ---------- Who may do what ----------
CREATE FUNCTION private.has_role(VARIADIC wanted public.role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.is_active() AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = ANY (wanted))
$$;

CREATE FUNCTION private.require_role(VARIADIC wanted public.role[]) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.has_role(VARIADIC wanted) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
END $$;

CREATE FUNCTION private.is_staff(person uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = person AND r.role <> 'USER')
$$;

/* PRO comes from a live subscription, or with a staff role. */
CREATE FUNCTION private.has_pro(person uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = person AND p.suspended_at IS NULL AND p.deleted_at IS NULL AND (
    private.is_staff(p.id) OR
    EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = p.id AND s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND s.current_period_end > now())))
$$;

CREATE FUNCTION private.pro_until(person uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT max(s.current_period_end) FROM public.subscriptions s WHERE s.user_id = person AND s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND s.current_period_end > now()
$$;

CREATE FUNCTION private.log(action text, target_type text, target_id text, details jsonb DEFAULT '{}') RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.admin_audit_logs (actor_id, action, target_type, target_id, details) VALUES (auth.uid(), action, target_type, target_id, details)
$$;

/* What the signed-in person may see. The site shows menus from it; the functions below never rely on it. */
CREATE FUNCTION public.my_access() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'name', p.display_name,
    'roles', CASE WHEN p.suspended_at IS NULL THEN (SELECT coalesce(jsonb_agg(r.role ORDER BY r.role), '[]') FROM public.user_roles r WHERE r.user_id = p.id) ELSE '[]' END,
    'pro', private.has_pro(p.id),
    'pro_until', private.pro_until(p.id),
    'suspended', p.suspended_at IS NOT NULL)
  FROM public.profiles p WHERE p.id = auth.uid() AND p.deleted_at IS NULL
$$;

-- Editors also see drafts and hidden places
CREATE POLICY read_staff ON destinations FOR SELECT TO authenticated USING (deleted_at IS NULL AND (SELECT private.has_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN')));
CREATE POLICY read_staff ON advertisements FOR SELECT TO authenticated USING ((SELECT private.has_role('ADMIN', 'SUPER_ADMIN')));

-- ---------- Dashboard ----------
CREATE FUNCTION public.admin_stats() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'MODERATOR', 'CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL),
    'new_users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL AND created_at > now() - interval '7 days'),
    'active_users', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '30 days'),
    'suspended', (SELECT count(*) FROM public.profiles WHERE suspended_at IS NOT NULL),
    'pro', (SELECT count(DISTINCT user_id) FROM public.subscriptions WHERE status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND current_period_end > now()),
    'published', (SELECT count(*) FROM public.destinations WHERE status = 'PUBLISHED' AND deleted_at IS NULL),
    'drafts', (SELECT count(*) FROM public.destinations WHERE status <> 'PUBLISHED' AND deleted_at IS NULL),
    'saved', (SELECT count(*) FROM public.favorites),
    'revenue', CASE WHEN private.has_role('ADMIN', 'SUPER_ADMIN') THEN (
      SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT currency, sum(amount_minor - refunded_minor) AS minor FROM public.payment_transactions
        WHERE status IN ('SUCCEEDED', 'PARTIALLY_REFUNDED') GROUP BY currency ORDER BY currency) x) END,
    'top_places', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT d.names, count(*) AS visits FROM public.travel_history h JOIN public.destinations d ON d.id = h.destination_id
      WHERE h.viewed_at > now() - interval '30 days' GROUP BY d.id ORDER BY visits DESC, d.id LIMIT 5) x));
END $$;

CREATE FUNCTION public.admin_list_log(p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS TABLE (id bigint, actor text, action text, target_type text, target_id text, target_name text, details jsonb, created_at timestamptz, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT l.id, p.display_name::text, l.action::text, l.target_type::text, l.target_id,
      (SELECT t.display_name::text FROM public.profiles t WHERE l.target_type = 'user' AND t.id::text = l.target_id), l.details, l.created_at, count(*) OVER ()
    FROM public.admin_audit_logs l LEFT JOIN public.profiles p ON p.id = l.actor_id
    ORDER BY l.id DESC LIMIT least(p_limit, 200) OFFSET greatest(p_offset, 0);
END $$;

-- ---------- Users ----------
CREATE FUNCTION public.admin_list_users(p_search text DEFAULT '', p_filter text DEFAULT 'all', p_limit int DEFAULT 25, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, email text, name text, country_id text, locale text, roles text[], pro boolean, pro_until timestamptz, confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz, suspended_at timestamptz, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT p.id, u.email::text, p.display_name::text, p.country_id::text, p.locale::text,
      ARRAY(SELECT r.role::text FROM public.user_roles r WHERE r.user_id = p.id ORDER BY r.role),
      private.has_pro(p.id), private.pro_until(p.id), u.email_confirmed_at IS NOT NULL, p.created_at, u.last_sign_in_at, p.suspended_at, count(*) OVER ()
    FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.deleted_at IS NULL
      AND strpos(lower(coalesce(u.email, '') || ' ' || p.display_name), lower(trim(coalesce(p_search, '')))) > 0
      AND CASE p_filter
        WHEN 'staff' THEN private.is_staff(p.id)
        WHEN 'pro' THEN private.pro_until(p.id) IS NOT NULL
        WHEN 'suspended' THEN p.suspended_at IS NOT NULL
        ELSE true END
    ORDER BY p.created_at DESC, p.id LIMIT least(p_limit, 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE FUNCTION public.admin_set_suspended(p_user uuid, p_suspended boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF p_user = auth.uid() THEN RAISE EXCEPTION 'own_account'; END IF;
  IF private.is_staff(p_user) THEN PERFORM private.require_role('SUPER_ADMIN'); END IF;
  UPDATE public.profiles SET suspended_at = CASE WHEN p_suspended THEN coalesce(suspended_at, now()) END, updated_at = now() WHERE id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  -- Supabase Auth refuses a banned account at login, and without a session the open one ends too.
  UPDATE auth.users SET banned_until = CASE WHEN p_suspended THEN now() + interval '100 years' END WHERE id = p_user;
  IF p_suspended THEN DELETE FROM auth.sessions WHERE user_id = p_user; END IF;
  PERFORM private.log(CASE WHEN p_suspended THEN 'user.suspend' ELSE 'user.restore' END, 'user', p_user::text);
END $$;

CREATE FUNCTION public.admin_set_role(p_user uuid, p_role public.role, p_granted boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPER_ADMIN');
  IF p_role = 'USER' THEN RAISE EXCEPTION 'fixed_role'; END IF;
  -- Nobody can lock themselves out, so there is always a super admin left.
  IF p_user = auth.uid() AND p_role = 'SUPER_ADMIN' AND NOT p_granted THEN RAISE EXCEPTION 'own_account'; END IF;
  IF p_granted THEN INSERT INTO public.user_roles (user_id, role, granted_by) VALUES (p_user, p_role, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.user_roles WHERE user_id = p_user AND role = p_role; END IF;
  IF FOUND THEN PERFORM private.log(CASE WHEN p_granted THEN 'role.grant' ELSE 'role.revoke' END, 'user', p_user::text, jsonb_build_object('role', p_role)); END IF;
END $$;

-- ---------- PRO ----------
/* PRO given by staff. It never touches subscriptions paid through a payment provider. */
CREATE FUNCTION public.admin_grant_pro(p_user uuid, p_months int) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ends timestamptz;
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 36 THEN RAISE EXCEPTION 'invalid_months'; END IF;
  UPDATE public.subscriptions SET current_period_end = current_period_end + make_interval(months => p_months), updated_at = now()
    WHERE user_id = p_user AND provider = 'manual' AND status = 'ACTIVE' AND current_period_end > now() RETURNING current_period_end INTO ends;
  IF ends IS NULL THEN
    INSERT INTO public.subscriptions (user_id, provider, provider_ref, interval, status, current_period_start, current_period_end, cancel_at_period_end)
    VALUES (p_user, 'manual', gen_random_uuid()::text, CASE WHEN p_months < 12 THEN 'MONTH' ELSE 'YEAR' END::public.billing_interval, 'ACTIVE', now(), now() + make_interval(months => p_months), true)
    RETURNING current_period_end INTO ends;
  END IF;
  PERFORM private.log('pro.grant', 'user', p_user::text, jsonb_build_object('months', p_months, 'until', ends));
  RETURN ends;
END $$;

CREATE FUNCTION public.admin_revoke_pro(p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  UPDATE public.subscriptions SET status = 'CANCELED', current_period_end = greatest(now(), current_period_start + interval '1 second'), updated_at = now()
    WHERE user_id = p_user AND provider = 'manual' AND status = 'ACTIVE' AND current_period_end > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'paid_subscription'; END IF;
  PERFORM private.log('pro.revoke', 'user', p_user::text);
END $$;

CREATE FUNCTION public.admin_list_subscriptions(p_limit int DEFAULT 25, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, user_id uuid, email text, name text, provider text, status public.subscription_status, period_start timestamptz, period_end timestamptz, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT s.id, s.user_id, u.email::text, p.display_name::text, s.provider::text,
      CASE WHEN s.status IN ('TRIALING', 'ACTIVE') AND s.current_period_end <= now() THEN 'EXPIRED' ELSE s.status END, s.current_period_start, s.current_period_end, count(*) OVER ()
    FROM public.subscriptions s JOIN public.profiles p ON p.id = s.user_id JOIN auth.users u ON u.id = s.user_id
    ORDER BY s.created_at DESC, s.id LIMIT least(p_limit, 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE FUNCTION public.admin_save_setting(p_key text, p_value jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF NOT coalesce(CASE p_key
    WHEN 'prices' THEN p_value ->> 'currency' ~ '^[A-Z]{3}$' AND (p_value ->> 'month') ~ '^[1-9][0-9]{0,8}$' AND (p_value ->> 'year') ~ '^[1-9][0-9]{0,8}$'
    WHEN 'free_collections' THEN p_value #>> '{}' ~ '^[1-9][0-9]?$'
  END, false) THEN RAISE EXCEPTION 'invalid_setting'; END IF;
  INSERT INTO public.platform_settings (key, value, is_public) VALUES (p_key, p_value, true)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  PERFORM private.log('setting.save', 'setting', p_key, p_value);
END $$;

INSERT INTO platform_settings (key, value, is_public) VALUES ('free_collections', '3', true);

CREATE FUNCTION private.limit_collections() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.has_pro(NEW.user_id) AND
    (SELECT count(*) FROM public.collections WHERE user_id = NEW.user_id AND deleted_at IS NULL) >=
    (SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'free_collections')
  THEN RAISE EXCEPTION 'collection_limit'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER collections_limit BEFORE INSERT ON collections FOR EACH ROW EXECUTE FUNCTION private.limit_collections();

-- ---------- Places ----------
CREATE FUNCTION private.slugify(title text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(nullif(trim(BOTH '-' FROM left(regexp_replace(regexp_replace(lower(normalize(title, NFD)), '[\u0300-\u036f''’‘ʻʼ]', '', 'g'), '[^a-z0-9]+', '-', 'g'), 80)), ''), 'place')
$$;

/* Keeps the languages of the site and drops empty texts. */
CREATE FUNCTION private.clean_texts(texts jsonb, max_length int) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(t.key, left(trim(t.value), max_length)), '{}') FROM jsonb_each_text(coalesce(texts, '{}')) t
  WHERE t.key IN ('en', 'uz', 'ru', 'es', 'fr', 'de', 'ar', 'zh', 'ja') AND trim(t.value) <> ''
$$;

/* Adds a place, or changes the one with the given id. A photo in p replaces the current one. */
CREATE FUNCTION public.admin_save_place(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  place uuid := nullif(p ->> 'id', '')::uuid;
  title jsonb := private.clean_texts(p -> 'names', 200);
  about jsonb := private.clean_texts(p -> 'descriptions', 5000);
  photo jsonb := nullif(p -> 'image', 'null');
  state public.publish_status := (p ->> 'status')::public.publish_status;
  base text; wanted text; n int := 1;
BEGIN
  PERFORM private.require_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  IF NOT title ? 'en' THEN RAISE EXCEPTION 'name_required'; END IF;
  IF state = 'PUBLISHED' AND photo IS NULL AND NOT EXISTS (SELECT 1 FROM public.destination_images i WHERE i.destination_id = place) THEN RAISE EXCEPTION 'photo_required'; END IF;

  IF place IS NULL THEN
    base := private.slugify(title ->> 'en'); wanted := base;
    WHILE EXISTS (SELECT 1 FROM public.destinations d WHERE d.slug = wanted) LOOP n := n + 1; wanted := base || '-' || n; END LOOP;
    INSERT INTO public.destinations (slug, category_id, country_id, names, descriptions, latitude, longitude, is_unesco, is_featured, status)
    VALUES (wanted, p ->> 'category_id', p ->> 'country_id', title, about, (p ->> 'latitude')::float8, (p ->> 'longitude')::float8, coalesce((p ->> 'is_unesco')::boolean, false), coalesce((p ->> 'is_featured')::boolean, false), state)
    RETURNING id INTO place;
    PERFORM private.log('place.add', 'place', place::text, jsonb_build_object('name', title ->> 'en', 'status', state));
  ELSE
    UPDATE public.destinations SET category_id = p ->> 'category_id', country_id = p ->> 'country_id', names = title, descriptions = about,
      latitude = (p ->> 'latitude')::float8, longitude = (p ->> 'longitude')::float8, is_unesco = coalesce((p ->> 'is_unesco')::boolean, false),
      is_featured = coalesce((p ->> 'is_featured')::boolean, false), status = state, updated_at = now()
    WHERE id = place AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
    PERFORM private.log('place.edit', 'place', place::text, jsonb_build_object('name', title ->> 'en', 'status', state));
  END IF;

  IF photo IS NOT NULL THEN
    IF coalesce(trim(photo ->> 'author'), '') = '' THEN RAISE EXCEPTION 'author_required'; END IF;
    DELETE FROM public.destination_images WHERE destination_id = place;
    INSERT INTO public.destination_images (destination_id, url, width, height, author, license, source_url)
    VALUES (place, photo ->> 'url', (photo ->> 'width')::int, (photo ->> 'height')::int, left(trim(photo ->> 'author'), 200), left(trim(photo ->> 'license'), 100), coalesce(trim(photo ->> 'source_url'), ''));
  END IF;
  RETURN place;
END $$;

CREATE FUNCTION public.admin_delete_place(p_place uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE title text;
BEGIN
  PERFORM private.require_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  UPDATE public.destinations SET deleted_at = now(), status = 'ARCHIVED', is_featured = false, updated_at = now() WHERE id = p_place AND deleted_at IS NULL RETURNING names ->> 'en' INTO title;
  IF title IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  PERFORM private.log('place.delete', 'place', p_place::text, jsonb_build_object('name', title));
END $$;

/* Adds the starting catalogue. Places that are already here, edited or deleted, stay as they are. */
CREATE FUNCTION public.admin_import_places(p_items jsonb) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE added int;
BEGIN
  PERFORM private.require_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  WITH items AS (
    SELECT * FROM jsonb_to_recordset(p_items) AS x (wikidata_id text, category_id text, country_id text, names jsonb, wiki jsonb, latitude float8, longitude float8,
      is_unesco boolean, popularity int, trend int, has_panorama boolean, image jsonb)
    WHERE x.wikidata_id ~ '^Q[0-9]+$'
  ), new AS (
    INSERT INTO public.destinations (slug, wikidata_id, category_id, country_id, names, wiki, latitude, longitude, is_unesco, popularity, trend, has_panorama, status)
    SELECT private.slugify(i.names ->> 'en') || '-' || lower(i.wikidata_id), i.wikidata_id, i.category_id, i.country_id, i.names, i.wiki, i.latitude, i.longitude, i.is_unesco, i.popularity, i.trend, i.has_panorama, 'PUBLISHED'
    FROM items i ON CONFLICT DO NOTHING RETURNING id, wikidata_id
  ), photos AS (
    INSERT INTO public.destination_images (destination_id, url, width, height, author, license, source_url)
    SELECT n.id, i.image ->> 'url', (i.image ->> 'width')::int, (i.image ->> 'height')::int, i.image ->> 'author', i.image ->> 'license', i.image ->> 'source_url'
    FROM new n JOIN items i USING (wikidata_id)
  ) SELECT count(*) INTO added FROM new;
  IF added > 0 THEN PERFORM private.log('place.import', 'place', NULL, jsonb_build_object('count', added)); END IF;
  RETURN added;
END $$;

-- ---------- Advertisements ----------
CREATE FUNCTION public.admin_save_ad(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ad uuid := nullif(p ->> 'id', '')::uuid;
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF coalesce(trim(p ->> 'title'), '') = '' THEN RAISE EXCEPTION 'name_required'; END IF;
  IF ad IS NULL THEN
    INSERT INTO public.advertisements (title, image_url, target_url, placement, is_active, ends_at)
    VALUES (left(trim(p ->> 'title'), 120), nullif(p ->> 'image_url', ''), p ->> 'target_url', 'lists', coalesce((p ->> 'is_active')::boolean, false), nullif(p ->> 'ends_at', '')::timestamptz) RETURNING id INTO ad;
  ELSE
    UPDATE public.advertisements SET title = left(trim(p ->> 'title'), 120), image_url = nullif(p ->> 'image_url', ''), target_url = p ->> 'target_url',
      is_active = coalesce((p ->> 'is_active')::boolean, false), ends_at = nullif(p ->> 'ends_at', '')::timestamptz, updated_at = now() WHERE id = ad;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  END IF;
  PERFORM private.log('ad.save', 'ad', ad::text, jsonb_build_object('name', p ->> 'title', 'active', p -> 'is_active'));
  RETURN ad;
END $$;

CREATE FUNCTION public.admin_delete_ad(p_ad uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE title text;
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  DELETE FROM public.advertisements a WHERE a.id = p_ad RETURNING a.title INTO title;
  IF title IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  PERFORM private.log('ad.delete', 'ad', p_ad::text, jsonb_build_object('name', title));
END $$;

-- ---------- Saved and visited places of the signed-in person (their own rights apply) ----------
/* The site knows a place by its Wikidata id, or by its slug when it was added in the admin panel. */
CREATE FUNCTION private.place_id(key text) RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT d.id FROM public.destinations d WHERE (d.wikidata_id = key OR (d.slug = key AND d.wikidata_id IS NULL)) AND d.status = 'PUBLISHED' AND d.deleted_at IS NULL
$$;

CREATE FUNCTION public.save_place(p_place text, p_saved boolean) RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE place uuid := private.place_id(p_place);
BEGIN
  IF place IS NULL THEN RETURN false; END IF;
  IF p_saved THEN INSERT INTO public.favorites (user_id, destination_id) VALUES (auth.uid(), place) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.favorites WHERE user_id = auth.uid() AND destination_id = place; END IF;
  RETURN true;
END $$;

CREATE FUNCTION public.record_visit(p_place text) RETURNS void LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.travel_history (user_id, destination_id) SELECT auth.uid(), x.place FROM (SELECT private.place_id(p_place) AS place) x
  WHERE x.place IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.travel_history h WHERE h.user_id = auth.uid() AND h.destination_id = x.place AND h.viewed_at > now() - interval '30 minutes')
$$;

/* Returns what the account holds. With p_merge, places kept in the browser are added first. */
CREATE FUNCTION public.sync_places(p_saved text[], p_recent text[], p_merge boolean) RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF p_merge THEN
    INSERT INTO public.favorites (user_id, destination_id, created_at)
      SELECT me, private.place_id(s.key), now() - s.n * interval '1 millisecond' FROM unnest(p_saved[1:500]) WITH ORDINALITY AS s (key, n)
      WHERE private.place_id(s.key) IS NOT NULL ON CONFLICT DO NOTHING;
    INSERT INTO public.travel_history (user_id, destination_id, viewed_at)
      SELECT me, private.place_id(r.key), now() - r.n * interval '1 millisecond' FROM unnest(p_recent[1:24]) WITH ORDINALITY AS r (key, n)
      WHERE private.place_id(r.key) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.travel_history h WHERE h.user_id = me AND h.destination_id = private.place_id(r.key));
  END IF;
  RETURN jsonb_build_object(
    -- Keys the database does not know yet are returned too, so nothing saved in the browser is lost.
    'saved', (SELECT coalesce(jsonb_agg(x.key ORDER BY x.at DESC NULLS LAST), '[]') FROM (
      SELECT coalesce(d.wikidata_id, d.slug) AS key, f.created_at AS at FROM public.favorites f JOIN public.destinations d ON d.id = f.destination_id WHERE f.user_id = me
      UNION ALL SELECT s.key, NULL FROM unnest(p_saved[1:500]) AS s (key) WHERE NOT EXISTS (SELECT 1 FROM public.destinations d WHERE d.wikidata_id = s.key OR d.slug = s.key)) x),
    'recent', (SELECT coalesce(jsonb_agg(x.key ORDER BY x.at DESC), '[]') FROM (
      SELECT coalesce(d.wikidata_id, d.slug) AS key, max(h.viewed_at) AS at FROM public.travel_history h JOIN public.destinations d ON d.id = h.destination_id
      WHERE h.user_id = me GROUP BY d.id ORDER BY at DESC LIMIT 24) x));
END $$;

-- ---------- Making the first super admin: only from the SQL editor, never through the site ----------
/* p_login is an email, or a plain name such as 'Owner'. An existing account keeps everything and gets the new password. */
CREATE FUNCTION private.create_admin(p_login text, p_password text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  -- apps/web/src/lib/auth.ts, loginEmail(), builds the same address
  address text := lower(trim(p_login)) || CASE WHEN strpos(p_login, '@') > 0 THEN '' ELSE '@users.worldlens.invalid' END;
  person uuid;
BEGIN
  IF length(p_password) < 6 THEN RAISE EXCEPTION 'The password needs at least 6 characters.'; END IF;
  SELECT id INTO person FROM auth.users WHERE email = address;
  IF person IS NULL THEN
    person := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    VALUES ('00000000-0000-0000-0000-000000000000', person, 'authenticated', 'authenticated', address, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', trim(p_login)), now(), now(), '', '', '', '');
    INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), person, person::text, 'email', jsonb_build_object('sub', person::text, 'email', address, 'email_verified', true), now(), now(), now());
  ELSE
    UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() WHERE id = person;
  END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (person, 'SUPER_ADMIN') ON CONFLICT DO NOTHING;
  INSERT INTO public.admin_audit_logs (actor_id, action, target_type, target_id) VALUES (person, 'role.grant', 'user', person::text);
  RETURN trim(p_login) || ' is a super admin now.';
END $$;

-- ---------- Accounts opened before this script ran ----------
INSERT INTO profiles (id, display_name, locale)
  SELECT u.id, left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), 'Traveller'), 80), left(coalesce(nullif(u.raw_user_meta_data ->> 'locale', ''), 'en'), 5) FROM auth.users u
  ON CONFLICT DO NOTHING;
INSERT INTO user_roles (user_id, role) SELECT id, 'USER' FROM profiles ON CONFLICT DO NOTHING;

-- ---------- Photos uploaded by staff ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('places', 'places', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']) ON CONFLICT (id) DO NOTHING;
CREATE POLICY places_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'places' AND (SELECT private.has_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN')));

-- ---------- Execute rights: nothing for visitors, checked functions for members ----------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND (p.proname LIKE 'admin\_%' OR p.proname IN ('my_access', 'save_place', 'record_visit', 'sync_places')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
REVOKE ALL ON FUNCTION private.create_admin(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_role(public.role[]), private.place_id(text) TO authenticated;
