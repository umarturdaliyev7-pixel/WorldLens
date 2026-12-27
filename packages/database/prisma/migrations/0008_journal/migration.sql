-- The travel journal: places somebody has been to, with their own photos and notes. Nobody but the owner can see any of it.

CREATE TABLE visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  -- Wikidata id or slug of a place in the catalogue; empty for any other spot. The name and position are kept here, so an entry survives changes of the catalogue.
  place varchar(80),
  name varchar(120) NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  visited_on date,
  note varchar(4000) NOT NULL DEFAULT '',
  photos jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT visits_name CHECK (length(trim(name)) > 0),
  CONSTRAINT visits_position CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180),
  CONSTRAINT visits_date CHECK (visited_on >= '1900-01-01'),
  CONSTRAINT visits_photos CHECK (CASE WHEN jsonb_typeof(photos) = 'array' THEN jsonb_array_length(photos) <= 12 ELSE false END AND length(photos::text) <= 4000)
);
CREATE INDEX visits_user_id_visited_on_idx ON visits (user_id, visited_on DESC);

ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON visits FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON visits TO authenticated;
GRANT ALL ON visits TO service_role;
CREATE POLICY visits_read ON visits FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY visits_add ON visits FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY visits_change ON visits FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) AND (SELECT private.is_active())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY visits_remove ON visits FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION private.limit_visits() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.visits v WHERE v.user_id = NEW.user_id) >= 1000 THEN RAISE EXCEPTION 'visit_limit'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER visits_limit BEFORE INSERT ON visits FOR EACH ROW EXECUTE FUNCTION private.limit_visits();

/* An account with payments is emptied instead of deleted: its journal goes too. */
CREATE FUNCTION private.forget_visits() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.visits WHERE user_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER profiles_forget_visits AFTER UPDATE OF deleted_at ON profiles FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION private.forget_visits();

-- ---------- Photos ----------
INSERT INTO platform_settings (key, value, is_public) VALUES ('free_photos', '60', true), ('pro_photos', '2000', true) ON CONFLICT (key) DO NOTHING;

/* Whether the signed-in person may keep one more photo */
CREATE FUNCTION private.photo_room() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT count(*) FROM storage.objects o WHERE o.bucket_id = 'journal' AND o.name LIKE auth.uid()::text || '/%')
    < (SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = CASE WHEN private.has_pro(auth.uid()) THEN 'pro_photos' ELSE 'free_photos' END)
$$;
REVOKE ALL ON FUNCTION private.limit_visits(), private.forget_visits() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.photo_room() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.photo_room() TO authenticated;

-- Not public: a photo opens only through a link that the owner asks for and that ends after an hour.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('journal', 'journal', false, 3145728, ARRAY['image/webp', 'image/png', 'image/jpeg']) ON CONFLICT (id) DO NOTHING;
CREATE POLICY journal_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'journal' AND name ~ ('^' || (SELECT auth.uid())::text || '/[0-9a-f-]{36}\.(webp|png|jpg)$') AND (SELECT private.is_active()) AND (SELECT private.photo_room()));
CREATE POLICY journal_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'journal' AND name LIKE (SELECT auth.uid())::text || '/%');
CREATE POLICY journal_remove ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'journal' AND name LIKE (SELECT auth.uid())::text || '/%');
