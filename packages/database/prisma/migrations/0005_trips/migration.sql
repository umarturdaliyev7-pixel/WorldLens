-- Travel plans, and one way to read, save, share and delete plans and collections.
-- The functions run with the rights of the person who calls them, so the policies below always apply.

CREATE TABLE trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  name varchar(80) NOT NULL,
  start_date date,
  days integer NOT NULL DEFAULT 3,
  is_public boolean NOT NULL DEFAULT false,
  share_slug text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT trips_days CHECK (days BETWEEN 1 AND 60)
);
CREATE UNIQUE INDEX trips_share_slug_key ON trips (share_slug);
CREATE INDEX trips_user_id_created_at_idx ON trips (user_id, created_at DESC);

CREATE TABLE trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id) ON DELETE CASCADE ON UPDATE CASCADE,
  destination_id uuid NOT NULL REFERENCES destinations (id) ON DELETE CASCADE ON UPDATE CASCADE,
  day integer NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  note varchar(500),
  CONSTRAINT trip_stops_day CHECK (day BETWEEN 1 AND 60)
);
CREATE INDEX trip_stops_trip_id_day_sort_order_idx ON trip_stops (trip_id, day, sort_order);
CREATE INDEX trip_stops_destination_id_idx ON trip_stops (destination_id);

-- ---------- Who may do what ----------
CREATE FUNCTION private.trip_owned(trip uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip AND t.user_id = auth.uid())
$$;

REVOKE ALL ON trips, trip_stops FROM anon, authenticated;
GRANT ALL ON trips, trip_stops TO service_role;
GRANT SELECT, INSERT (user_id, name, start_date, days, is_public), UPDATE (name, start_date, days, is_public, updated_at), DELETE ON trips TO authenticated;
GRANT SELECT, INSERT (trip_id, destination_id, day, sort_order, note), UPDATE (day, sort_order, note), DELETE ON trip_stops TO authenticated;

ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_stops ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own ON trips FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY insert_own ON trips FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY update_own ON trips FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) AND (SELECT private.is_active())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY delete_own ON trips FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY read_own ON trip_stops FOR SELECT TO authenticated USING (private.trip_owned(trip_id));
CREATE POLICY insert_own ON trip_stops FOR INSERT TO authenticated WITH CHECK (private.trip_owned(trip_id) AND (SELECT private.is_active()));
CREATE POLICY update_own ON trip_stops FOR UPDATE TO authenticated USING (private.trip_owned(trip_id)) WITH CHECK (private.trip_owned(trip_id));
CREATE POLICY delete_own ON trip_stops FOR DELETE TO authenticated USING (private.trip_owned(trip_id));

-- A shared collection is for people who have its link. Until now anyone could list every shared one.
DROP POLICY read_visible ON collections;
DROP POLICY read_visible ON collection_items;
CREATE POLICY read_own ON collections FOR SELECT TO authenticated USING (deleted_at IS NULL AND user_id = (SELECT auth.uid()));
CREATE POLICY read_own ON collection_items FOR SELECT TO authenticated USING (private.collection_owned(collection_id));
REVOKE SELECT ON collections, collection_items FROM anon;
DROP FUNCTION private.collection_visible(uuid);

-- ---------- Limits ----------
INSERT INTO platform_settings (key, value, is_public) VALUES ('free_trips', '3', true), ('free_trip_days', '7', true);

CREATE FUNCTION private.limit_trips() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.has_pro(NEW.user_id) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND (SELECT count(*) FROM public.trips WHERE user_id = NEW.user_id) >=
    (SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'free_trips')
  THEN RAISE EXCEPTION 'trip_limit'; END IF;
  -- A longer plan made with PRO can still be edited after PRO has ended.
  IF (TG_OP = 'INSERT' OR NEW.days > OLD.days) AND NEW.days > (SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'free_trip_days')
  THEN RAISE EXCEPTION 'day_limit'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trips_limit BEFORE INSERT OR UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION private.limit_trips();

/* Keeps one list from filling the database, whatever the plan. */
CREATE FUNCTION private.limit_places() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'trip_stops' THEN
    IF (SELECT count(*) FROM public.trip_stops WHERE trip_id = NEW.trip_id) >= 200 THEN RAISE EXCEPTION 'too_many_places'; END IF;
  ELSIF (SELECT count(*) FROM public.collection_items WHERE collection_id = NEW.collection_id) >= 200 THEN RAISE EXCEPTION 'too_many_places'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trip_stops_limit BEFORE INSERT ON trip_stops FOR EACH ROW EXECUTE FUNCTION private.limit_places();
CREATE TRIGGER collection_items_limit BEFORE INSERT ON collection_items FOR EACH ROW EXECUTE FUNCTION private.limit_places();

CREATE OR REPLACE FUNCTION public.admin_save_setting(p_key text, p_value jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF NOT coalesce(CASE
    WHEN p_key = 'prices' THEN p_value ->> 'currency' ~ '^[A-Z]{3}$' AND (p_value ->> 'month') ~ '^[1-9][0-9]{0,8}$' AND (p_value ->> 'year') ~ '^[1-9][0-9]{0,8}$'
    WHEN p_key IN ('free_collections', 'free_trips') THEN p_value #>> '{}' ~ '^[1-9][0-9]?$'
    WHEN p_key = 'free_trip_days' THEN p_value #>> '{}' ~ '^([1-9]|[1-5][0-9]|60)$'
  END, false) THEN RAISE EXCEPTION 'invalid_setting'; END IF;
  INSERT INTO public.platform_settings (key, value, is_public) VALUES (p_key, p_value, true)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  PERFORM private.log('setting.save', 'setting', p_key, p_value);
END $$;

-- ---------- Reading ----------
/* The site knows a place by the same key everywhere; see private.place_id. Places that were hidden later are left out. */
CREATE FUNCTION private.trip_json(t public.trips) RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object('kind', 'trip', 'id', t.id, 'name', t.name, 'start_date', t.start_date, 'days', t.days, 'is_public', t.is_public, 'slug', t.share_slug, 'version', t.updated_at,
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('place', coalesce(d.wikidata_id, d.slug), 'day', s.day, 'note', coalesce(s.note, '')) ORDER BY s.day, s.sort_order), '[]')
      FROM public.trip_stops s JOIN public.destinations d ON d.id = s.destination_id WHERE s.trip_id = t.id AND d.status = 'PUBLISHED' AND d.deleted_at IS NULL))
$$;
CREATE FUNCTION private.collection_json(c public.collections) RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object('kind', 'collection', 'id', c.id, 'name', c.name, 'is_public', c.is_public, 'slug', c.share_slug, 'version', c.updated_at,
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('place', coalesce(d.wikidata_id, d.slug), 'note', coalesce(i.note, '')) ORDER BY i.sort_order, i.created_at), '[]')
      FROM public.collection_items i JOIN public.destinations d ON d.id = i.destination_id WHERE i.collection_id = c.id AND d.status = 'PUBLISHED' AND d.deleted_at IS NULL))
$$;

/* Every plan and collection of the signed-in person, newest first. */
CREATE FUNCTION public.my_lists() RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((SELECT jsonb_agg(private.trip_json(t) ORDER BY t.created_at DESC) FROM public.trips t WHERE t.user_id = auth.uid()), '[]')
    || coalesce((SELECT jsonb_agg(private.collection_json(c) ORDER BY c.created_at DESC) FROM public.collections c WHERE c.user_id = auth.uid() AND c.deleted_at IS NULL), '[]')
$$;

/* What the owner of a link shares: no account id, only the name they chose. Empty when sharing is off. */
CREATE FUNCTION public.shared_list(p_slug text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT x.list - 'id' - 'version' - 'is_public' || jsonb_build_object('by', p.display_name) FROM (
    SELECT private.trip_json(t) AS list, t.user_id FROM public.trips t WHERE t.share_slug = p_slug AND t.is_public
    UNION ALL SELECT private.collection_json(c), c.user_id FROM public.collections c WHERE c.share_slug = p_slug AND c.is_public AND c.deleted_at IS NULL
  ) x JOIN public.profiles p ON p.id = x.user_id WHERE p.suspended_at IS NULL AND p.deleted_at IS NULL
$$;

-- ---------- Writing ----------
/* Saves a whole plan or collection, or makes one when there is no id. "version" is the one that was read:
   when another device has saved since, nothing is written. Returns the list as it is now. */
CREATE FUNCTION public.save_list(p jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  list uuid := nullif(p ->> 'id', '')::uuid;
  me uuid := auth.uid();
  title text := left(trim(p ->> 'name'), 80);
  shared boolean := coalesce((p ->> 'is_public')::boolean, false);
  items jsonb := coalesce(p -> 'items', '[]');
  seen timestamptz := (p ->> 'version')::timestamptz;
  length_ int := (p ->> 'days')::int;
  found_ boolean;
BEGIN
  IF coalesce(title, '') = '' THEN RAISE EXCEPTION 'name_required'; END IF;
  IF jsonb_array_length(items) > 200 THEN RAISE EXCEPTION 'too_many_places'; END IF;

  IF p ->> 'kind' = 'trip' THEN
    IF list IS NULL THEN
      INSERT INTO public.trips (user_id, name, start_date, days, is_public) VALUES (me, title, (p ->> 'start_date')::date, length_, shared) RETURNING id INTO list;
    ELSE
      UPDATE public.trips SET name = title, start_date = (p ->> 'start_date')::date, days = length_, is_public = shared, updated_at = clock_timestamp()
        WHERE id = list AND user_id = me AND updated_at = seen;
      IF NOT FOUND THEN
        SELECT EXISTS (SELECT 1 FROM public.trips WHERE id = list AND user_id = me) INTO found_;
        RAISE EXCEPTION '%', CASE WHEN found_ THEN 'changed_elsewhere' ELSE 'not_found' END;
      END IF;
    END IF;
    -- Stops at places that are hidden at the moment stay, and come back when the place does.
    DELETE FROM public.trip_stops s USING public.destinations d WHERE s.trip_id = list AND d.id = s.destination_id AND d.status = 'PUBLISHED' AND d.deleted_at IS NULL;
    INSERT INTO public.trip_stops (trip_id, destination_id, day, sort_order, note)
      SELECT list, x.place, least(greatest(coalesce((x.item ->> 'day')::int, 1), 1), length_), x.n, nullif(left(trim(x.item ->> 'note'), 500), '')
      FROM (SELECT private.place_id(e.item ->> 'place') AS place, e.item, e.n FROM jsonb_array_elements(items) WITH ORDINALITY AS e (item, n)) x WHERE x.place IS NOT NULL;
    UPDATE public.trip_stops SET day = length_ WHERE trip_id = list AND day > length_;
    RETURN (SELECT private.trip_json(t) FROM public.trips t WHERE t.id = list);
  END IF;

  IF list IS NULL THEN
    INSERT INTO public.collections (user_id, name, is_public) VALUES (me, title, shared) RETURNING id INTO list;
  ELSE
    UPDATE public.collections SET name = title, is_public = shared, updated_at = clock_timestamp() WHERE id = list AND user_id = me AND deleted_at IS NULL AND updated_at = seen;
    IF NOT FOUND THEN
      SELECT EXISTS (SELECT 1 FROM public.collections WHERE id = list AND user_id = me AND deleted_at IS NULL) INTO found_;
      RAISE EXCEPTION '%', CASE WHEN found_ THEN 'changed_elsewhere' ELSE 'not_found' END;
    END IF;
  END IF;
  DELETE FROM public.collection_items i USING public.destinations d WHERE i.collection_id = list AND d.id = i.destination_id AND d.status = 'PUBLISHED' AND d.deleted_at IS NULL;
  INSERT INTO public.collection_items (collection_id, destination_id, sort_order, note)
    SELECT list, x.place, x.n, nullif(left(trim(x.item ->> 'note'), 500), '')
    FROM (SELECT private.place_id(e.item ->> 'place') AS place, e.item, e.n FROM jsonb_array_elements(items) WITH ORDINALITY AS e (item, n)) x WHERE x.place IS NOT NULL
    ON CONFLICT DO NOTHING;
  RETURN (SELECT private.collection_json(c) FROM public.collections c WHERE c.id = list);
END $$;

CREATE FUNCTION public.delete_list(p_id uuid) RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.trips WHERE id = p_id AND user_id = auth.uid();
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM public.collections WHERE id = p_id AND user_id = auth.uid();
  RETURN FOUND;
END $$;

-- ---------- Execute rights ----------
REVOKE ALL ON FUNCTION private.trip_owned(uuid), private.limit_trips(), private.limit_places(), private.trip_json(public.trips), private.collection_json(public.collections) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.trip_owned(uuid), private.trip_json(public.trips), private.collection_json(public.collections) TO authenticated;
REVOKE ALL ON FUNCTION public.my_lists(), public.save_list(jsonb), public.delete_list(uuid), public.shared_list(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_lists(), public.save_list(jsonb), public.delete_list(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.shared_list(text) TO anon, authenticated, service_role;

-- ---------- Profile photos: one small file for each member, in a folder named after the account ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('avatars', 'avatars', true, 524288, ARRAY['image/webp', 'image/png']) ON CONFLICT (id) DO NOTHING;
CREATE POLICY avatars_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '/avatar' AND (SELECT private.is_active()));
CREATE POLICY avatars_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '/avatar');
CREATE POLICY avatars_replace ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '/avatar' AND (SELECT private.is_active()))
  WITH CHECK (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '/avatar');
CREATE POLICY avatars_remove ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND name = (SELECT auth.uid())::text || '/avatar');
-- Members write avatar_path themselves, so it may only point at their own file. The number changes with every new photo.
ALTER TABLE profiles ADD CONSTRAINT profiles_avatar CHECK (avatar_path IS NULL OR avatar_path ~ ('^' || id::text || '/avatar\?v=[0-9]{1,16}$'));

CREATE OR REPLACE FUNCTION public.my_access() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'name', p.display_name,
    'avatar', p.avatar_path,
    'roles', CASE WHEN p.suspended_at IS NULL THEN (SELECT coalesce(jsonb_agg(r.role ORDER BY r.role), '[]') FROM public.user_roles r WHERE r.user_id = p.id) ELSE '[]' END,
    'pro', private.has_pro(p.id),
    'pro_until', private.pro_until(p.id),
    'suspended', p.suspended_at IS NOT NULL)
  FROM public.profiles p WHERE p.id = auth.uid() AND p.deleted_at IS NULL
$$;
