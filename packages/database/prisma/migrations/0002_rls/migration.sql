-- Constraints, triggers and Row Level Security that Prisma cannot describe.
-- Requires a Supabase database: schema auth, auth.uid(), roles anon / authenticated / service_role.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

-- ---------- Data rules ----------
ALTER TABLE profiles ADD CONSTRAINT profiles_auth_user FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE;
ALTER TABLE reviews ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE countries ADD CONSTRAINT countries_position CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE cities ADD CONSTRAINT cities_position CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE destinations ADD CONSTRAINT destinations_position CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE destinations ADD CONSTRAINT destinations_has_english_name CHECK (names ? 'en');
ALTER TABLE destinations ADD CONSTRAINT destinations_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
-- These addresses become links and images on the site, so nothing but the web is allowed.
ALTER TABLE destination_images ADD CONSTRAINT images_web CHECK (url ~ '^https://' AND (source_url = '' OR source_url ~ '^https?://') AND width > 0 AND height > 0);
ALTER TABLE advertisements ADD CONSTRAINT ads_web CHECK (target_url ~ '^https?://' AND (image_url IS NULL OR image_url ~ '^https://'));
ALTER TABLE panorama_locations ADD CONSTRAINT panorama_position CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180);
ALTER TABLE payment_transactions ADD CONSTRAINT payment_amounts CHECK (amount_minor >= 0 AND refunded_minor BETWEEN 0 AND amount_minor);
ALTER TABLE subscriptions ADD CONSTRAINT subscription_period CHECK (current_period_end > current_period_start);

-- ---------- Helpers ----------
CREATE FUNCTION private.is_active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND suspended_at IS NULL AND deleted_at IS NULL)
$$;

CREATE FUNCTION private.collection_visible(collection uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection AND c.deleted_at IS NULL AND (c.is_public OR c.user_id = auth.uid()))
$$;

CREATE FUNCTION private.collection_owned(collection uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection AND c.deleted_at IS NULL AND c.user_id = auth.uid())
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO anon, authenticated, service_role;

-- ---------- Triggers ----------
CREATE FUNCTION private.on_auth_user_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, locale, country_id)
  VALUES (
    NEW.id,
    left(coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'display_name'), ''), 'Traveller'), 80),
    left(coalesce(nullif(NEW.raw_user_meta_data ->> 'locale', ''), 'en'), 5),
    (SELECT c.id FROM public.countries c WHERE c.id = upper(NEW.raw_user_meta_data ->> 'country_id'))
  );
  -- Sign-up metadata is written by the client, so the role never comes from it.
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'USER');
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION private.on_auth_user_created();

CREATE FUNCTION private.refresh_rating() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target uuid := coalesce(NEW.destination_id, OLD.destination_id);
BEGIN
  UPDATE public.destinations d
  SET (rating_avg, rating_count) = (
    SELECT coalesce(round(avg(r.rating), 2), 0), count(*) FROM public.reviews r
    WHERE r.destination_id = target AND r.status = 'VISIBLE' AND r.deleted_at IS NULL)
  WHERE d.id = target;
  RETURN NULL;
END $$;
CREATE TRIGGER reviews_refresh_rating AFTER INSERT OR UPDATE OR DELETE ON reviews FOR EACH ROW EXECUTE FUNCTION private.refresh_rating();

CREATE FUNCTION private.reject_change() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only';
END $$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION private.reject_change();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON admin_audit_logs FOR EACH STATEMENT EXECUTE FUNCTION private.reject_change();

-- ---------- Privileges: nothing by default, then only what clients need ----------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT SELECT ON countries, cities, destination_categories, destinations, destination_images, panorama_locations, collections, collection_items, advertisements, platform_settings TO anon, authenticated;
-- Reviews are public, but moderation state is not writable by clients.
GRANT SELECT ON reviews TO anon, authenticated;
GRANT INSERT (user_id, destination_id, rating, body), UPDATE (rating, body, updated_at), DELETE ON reviews TO authenticated;

GRANT SELECT, UPDATE (display_name, avatar_path, country_id, locale, currency, updated_at) ON profiles TO authenticated;
GRANT SELECT ON user_roles, subscriptions, payment_transactions TO authenticated;
GRANT SELECT, INSERT, DELETE ON favorites, travel_history TO authenticated;
GRANT USAGE ON SEQUENCE travel_history_id_seq TO authenticated;
GRANT INSERT (user_id, name, description, is_public), UPDATE (name, description, is_public, updated_at), DELETE ON collections TO authenticated;
GRANT INSERT, UPDATE (note, sort_order), DELETE ON collection_items TO authenticated;
GRANT SELECT, UPDATE (read_at) ON notifications TO authenticated;
GRANT SELECT, INSERT (reporter_id, target_type, target_id, reason) ON reports TO authenticated;

-- ---------- Row Level Security on every table ----------
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Public catalogue
CREATE POLICY read_all ON countries FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY read_all ON cities FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY read_all ON destination_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY read_published ON destinations FOR SELECT TO anon, authenticated USING (status = 'PUBLISHED' AND deleted_at IS NULL);
-- The subqueries below are themselves filtered by the destinations policy.
CREATE POLICY read_published ON destination_images FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM destinations d WHERE d.id = destination_id));
CREATE POLICY read_published ON panorama_locations FOR SELECT TO anon, authenticated USING (destination_id IS NULL OR EXISTS (SELECT 1 FROM destinations d WHERE d.id = destination_id));
CREATE POLICY read_running ON advertisements FOR SELECT TO anon, authenticated USING (is_active AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now()));
CREATE POLICY read_public ON platform_settings FOR SELECT TO anon, authenticated USING (is_public);

-- Own account
CREATE POLICY read_own ON profiles FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY update_own ON profiles FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()) AND suspended_at IS NULL AND deleted_at IS NULL) WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY read_own ON user_roles FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY read_own ON subscriptions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY read_own ON payment_transactions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY read_own ON notifications FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY update_own ON notifications FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY read_own ON favorites FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY insert_own ON favorites FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY delete_own ON favorites FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY read_own ON travel_history FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY insert_own ON travel_history FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY delete_own ON travel_history FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- Collections: owner always, everyone else only when public
CREATE POLICY read_visible ON collections FOR SELECT TO anon, authenticated USING (deleted_at IS NULL AND (is_public OR user_id = (SELECT auth.uid())));
CREATE POLICY insert_own ON collections FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY update_own ON collections FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) AND (SELECT private.is_active())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY delete_own ON collections FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY read_visible ON collection_items FOR SELECT TO anon, authenticated USING (private.collection_visible(collection_id));
CREATE POLICY insert_own ON collection_items FOR INSERT TO authenticated WITH CHECK (private.collection_owned(collection_id) AND (SELECT private.is_active()));
CREATE POLICY update_own ON collection_items FOR UPDATE TO authenticated USING (private.collection_owned(collection_id)) WITH CHECK (private.collection_owned(collection_id));
CREATE POLICY delete_own ON collection_items FOR DELETE TO authenticated USING (private.collection_owned(collection_id));

-- Reviews
CREATE POLICY read_visible ON reviews FOR SELECT TO anon, authenticated USING (deleted_at IS NULL AND (status = 'VISIBLE' OR user_id = (SELECT auth.uid())));
CREATE POLICY insert_own ON reviews FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_active()));
CREATE POLICY update_own ON reviews FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) AND (SELECT private.is_active())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY delete_own ON reviews FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- Reports: people file and see their own
CREATE POLICY read_own ON reports FOR SELECT TO authenticated USING (reporter_id = (SELECT auth.uid()));
CREATE POLICY insert_own ON reports FOR INSERT TO authenticated WITH CHECK (reporter_id = (SELECT auth.uid()) AND (SELECT private.is_active()));

-- admin_audit_logs has no policy on purpose: only the server (service_role) can touch it.
