-- Reviews, reports and their moderation, notifications (also to phones), the daily questions of the travel assistant,
-- figures about the platform's health, and deleting an account.

CREATE TABLE push_tokens (
  token varchar(200) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX push_tokens_user_id_idx ON push_tokens (user_id);
CREATE TABLE ai_usage (
  user_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  day date NOT NULL,
  questions integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE api_usage (
  day date NOT NULL,
  service varchar(30) NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  total_ms bigint NOT NULL DEFAULT 0,
  units_in bigint NOT NULL DEFAULT 0,
  units_out bigint NOT NULL DEFAULT 0,
  last_error varchar(300),
  last_error_at timestamptz(6),
  PRIMARY KEY (day, service)
);
CREATE TABLE app_errors (
  key varchar(64) PRIMARY KEY,
  source varchar(10) NOT NULL,
  message varchar(500) NOT NULL,
  path varchar(200) NOT NULL DEFAULT '',
  count integer NOT NULL DEFAULT 0,
  first_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_at timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT app_errors_source CHECK (source IN ('server', 'browser', 'mobile'))
);
CREATE INDEX app_errors_last_at_idx ON app_errors (last_at DESC);
-- Nobody reads or writes these directly: only the functions below do.
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_errors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON push_tokens, ai_usage, api_usage, app_errors FROM anon, authenticated;
GRANT ALL ON push_tokens, ai_usage, api_usage, app_errors TO service_role;

ALTER TABLE notifications ADD COLUMN pushed_at timestamptz(6);
CREATE INDEX notifications_to_push ON notifications (created_at) WHERE pushed_at IS NULL;

ALTER TABLE reports ADD COLUMN category varchar(20) NOT NULL DEFAULT 'other',
  ADD CONSTRAINT reports_category CHECK (category IN ('spam', 'offensive', 'wrong', 'copyright', 'other')),
  ADD CONSTRAINT reports_target CHECK (target_type IN ('review', 'destination', 'list')) NOT VALID;
CREATE UNIQUE INDEX reports_one_open ON reports (reporter_id, target_type, target_id) WHERE status = 'OPEN';
CREATE INDEX reports_target_type_target_id_idx ON reports (target_type, target_id);

-- ---------- Notifications ----------
/* The words are written by the site and the app, in the language of the reader. Here is only what happened. */
CREATE FUNCTION private.notify(person uuid, kind text, payload jsonb DEFAULT '{}') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF person IS NULL THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, type, payload) VALUES (person, kind, notify.payload);
  DELETE FROM public.notifications n WHERE n.user_id = person AND n.created_at < now() - interval '180 days';
END $$;

/* What a notification needs to name a place and link to it */
CREATE FUNCTION private.place_ref(place uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('place', coalesce(d.wikidata_id, d.slug), 'names', d.names) FROM public.destinations d WHERE d.id = place_ref.place
$$;

CREATE FUNCTION private.notify_subscription() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  live CONSTANT public.subscription_status[] := ARRAY['TRIALING', 'ACTIVE', 'PAST_DUE'];
  was public.subscriptions;
  body jsonb := jsonb_build_object('until', NEW.current_period_end);
BEGIN
  IF TG_OP = 'UPDATE' THEN was := OLD; END IF;
  IF NEW.status = 'PAST_DUE' AND was.status IS DISTINCT FROM 'PAST_DUE' THEN
    PERFORM private.notify(NEW.user_id, 'payment_late', body);
  ELSIF NEW.status = ANY (live) AND NEW.current_period_end > now()
    AND (was.status IS NULL OR was.status <> ALL (live) OR (NEW.provider = 'manual' AND NEW.current_period_end > was.current_period_end)) THEN
    PERFORM private.notify(NEW.user_id, CASE WHEN NEW.provider = 'manual' THEN 'pro_given' ELSE 'pro_started' END, body);
  ELSIF was.status = ANY (live) AND NEW.status <> ALL (live) AND NOT private.has_pro(NEW.user_id) THEN
    PERFORM private.notify(NEW.user_id, 'pro_ended', body);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER subscriptions_notify AFTER INSERT OR UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION private.notify_subscription();

/* PRO that is about to end, or has just ended by itself. Each is said once. */
CREATE FUNCTION private.remind(person uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.subscriptions; kind text;
BEGIN
  SELECT * INTO s FROM public.subscriptions x WHERE x.user_id = person ORDER BY x.current_period_end DESC LIMIT 1;
  IF NOT FOUND OR private.is_staff(person) THEN RETURN; END IF;
  IF NOT private.has_pro(person) THEN
    IF s.current_period_end BETWEEN now() - interval '14 days' AND now() THEN kind := 'pro_ended'; END IF;
  ELSIF (s.provider = 'manual' OR s.cancel_at_period_end) AND s.current_period_end < now() + interval '3 days' THEN kind := 'pro_ends';
  END IF;
  IF kind IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.notifications n WHERE n.user_id = person AND n.type = kind AND (n.payload ->> 'until')::timestamptz = s.current_period_end)
  THEN PERFORM private.notify(person, kind, jsonb_build_object('until', s.current_period_end)); END IF;
END $$;

/* As before, and the number of notifications the person has not read */
DROP FUNCTION public.my_access();
CREATE FUNCTION public.my_access() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  PERFORM private.remind(auth.uid());
  RETURN (SELECT jsonb_build_object(
    'name', p.display_name,
    'avatar', p.avatar_path,
    'roles', CASE WHEN p.suspended_at IS NULL THEN (SELECT coalesce(jsonb_agg(r.role ORDER BY r.role), '[]') FROM public.user_roles r WHERE r.user_id = p.id) ELSE '[]' END,
    'pro', private.has_pro(p.id),
    'pro_until', private.pro_until(p.id),
    'unread', (SELECT count(*) FROM public.notifications n WHERE n.user_id = p.id AND n.read_at IS NULL),
    'suspended', p.suspended_at IS NOT NULL)
  FROM public.profiles p WHERE p.id = auth.uid() AND p.deleted_at IS NULL);
END $$;

/* A phone belongs to the account that signed in on it last. */
CREATE FUNCTION public.save_push_token(p_token text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_active() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,150}\]$' THEN RAISE EXCEPTION 'invalid_token'; END IF;
  INSERT INTO public.push_tokens (token, user_id) VALUES (p_token, auth.uid()) ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, updated_at = now();
  -- The ten phones used last
  DELETE FROM public.push_tokens t WHERE t.user_id = auth.uid() AND t.token NOT IN (SELECT x.token FROM public.push_tokens x WHERE x.user_id = auth.uid() ORDER BY x.updated_at DESC, x.token LIMIT 10);
END $$;
CREATE FUNCTION public.forget_push_token(p_token text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.push_tokens t WHERE t.token = p_token AND t.user_id = auth.uid()
$$;

/* For the server: what has to go to phones now. Everything returned counts as sent, so nobody gets the same news twice. */
CREATE FUNCTION public.push_batch() RETURNS TABLE (token text, locale text, type text, payload jsonb) LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH sent AS (
    UPDATE public.notifications n SET pushed_at = now() WHERE n.id IN (
      SELECT x.id FROM public.notifications x WHERE x.pushed_at IS NULL AND x.created_at > now() - interval '2 days' ORDER BY x.created_at LIMIT 100 FOR UPDATE SKIP LOCKED)
    RETURNING n.user_id, n.type, n.payload, n.read_at)
  SELECT t.token::text, p.locale::text, s.type::text, s.payload FROM sent s
    JOIN public.push_tokens t ON t.user_id = s.user_id JOIN public.profiles p ON p.id = s.user_id AND p.suspended_at IS NULL WHERE s.read_at IS NULL
$$;
CREATE FUNCTION public.drop_push_tokens(p_tokens text[]) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.push_tokens t WHERE t.token = ANY (p_tokens)
$$;
/* Once a day: reminders about PRO, and old figures go */
CREATE FUNCTION public.daily_work() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.remind(x.user_id) FROM (SELECT DISTINCT s.user_id FROM public.subscriptions s WHERE s.current_period_end BETWEEN now() - interval '14 days' AND now() + interval '3 days') x;
  DELETE FROM public.ai_usage WHERE day < current_date - 60;
  DELETE FROM public.api_usage WHERE day < current_date - 400;
  DELETE FROM public.app_errors WHERE last_at < now() - interval '60 days';
END $$;

-- ---------- Reviews ----------
CREATE FUNCTION private.limit_reviews() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.reviews r WHERE r.user_id = NEW.user_id AND r.created_at > now() - interval '1 day') >= 30 THEN RAISE EXCEPTION 'too_many'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reviews_limit BEFORE INSERT ON reviews FOR EACH ROW EXECUTE FUNCTION private.limit_reviews();

/* Everything the page of a place shows about its reviews. "mine" is there even when a moderator has hidden it. */
CREATE FUNCTION public.place_reviews(p_place text, p_limit int DEFAULT 10, p_offset int DEFAULT 0) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'average', d.rating_avg, 'count', d.rating_count,
    'stars', (SELECT jsonb_agg((SELECT count(*) FROM public.reviews r WHERE r.destination_id = d.id AND r.rating = n AND r.status = 'VISIBLE' AND r.deleted_at IS NULL) ORDER BY n) FROM generate_series(1, 5) n),
    'mine', (SELECT jsonb_build_object('id', r.id, 'rating', r.rating, 'body', r.body, 'at', r.updated_at, 'hidden', r.status = 'HIDDEN')
      FROM public.reviews r WHERE r.destination_id = d.id AND r.user_id = auth.uid() AND r.deleted_at IS NULL),
    'items', (SELECT coalesce(jsonb_agg(x.item ORDER BY x.at DESC, x.id), '[]') FROM (
      SELECT r.id, r.created_at AS at, jsonb_build_object('id', r.id, 'name', p.display_name, 'avatar', p.avatar_path, 'rating', r.rating, 'body', r.body, 'at', r.updated_at) AS item
      FROM public.reviews r JOIN public.profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
      WHERE r.destination_id = d.id AND r.status = 'VISIBLE' AND r.deleted_at IS NULL AND r.user_id IS DISTINCT FROM auth.uid()
      ORDER BY r.created_at DESC, r.id LIMIT least(greatest(p_limit, 0), 50) OFFSET greatest(p_offset, 0)) x))
  FROM public.destinations d WHERE d.id = private.place_id(p_place)
$$;

/* Runs with the person's own rights. One review for each place: writing again changes it. */
CREATE FUNCTION public.save_review(p_place text, p_rating int, p_body text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE place uuid := private.place_id(p_place);
BEGIN
  IF place IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  INSERT INTO public.reviews (user_id, destination_id, rating, body) VALUES (auth.uid(), place, p_rating, nullif(trim(p_body), ''))
    ON CONFLICT (user_id, destination_id) DO UPDATE SET rating = excluded.rating, body = excluded.body, updated_at = now();
END $$;

-- ---------- Reports ----------
-- From now on only through this function, which looks at what is reported.
DROP POLICY insert_own ON reports;
REVOKE INSERT ON reports FROM authenticated;

/* p_target: the id of a review, the key of a place, or the address of a shared list */
CREATE FUNCTION public.report(p_type text, p_target text, p_category text, p_note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me uuid := auth.uid(); target uuid;
BEGIN
  IF NOT private.is_active() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF p_type = 'review' THEN SELECT r.id INTO target FROM public.reviews r WHERE r.id::text = p_target AND r.status = 'VISIBLE' AND r.deleted_at IS NULL AND r.user_id <> me;
  ELSIF p_type = 'destination' THEN target := private.place_id(p_target);
  ELSIF p_type = 'list' THEN
    SELECT x.id INTO target FROM (
      SELECT t.id FROM public.trips t WHERE t.share_slug = p_target AND t.is_public AND t.user_id <> me
      UNION ALL SELECT c.id FROM public.collections c WHERE c.share_slug = p_target AND c.is_public AND c.deleted_at IS NULL AND c.user_id <> me) x;
  END IF;
  IF target IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF (SELECT count(*) FROM public.reports r WHERE r.reporter_id = me AND r.created_at > now() - interval '1 day') >= 20 THEN RAISE EXCEPTION 'too_many'; END IF;
  INSERT INTO public.reports (reporter_id, target_type, target_id, category, reason) VALUES (me, p_type, target::text, p_category, left(trim(coalesce(p_note, '')), 1000))
    ON CONFLICT (reporter_id, target_type, target_id) WHERE status = 'OPEN' DO UPDATE SET category = excluded.category, reason = excluded.reason;
END $$;

/* Closes every open report about one thing, and tells the people who sent them. */
CREATE FUNCTION private.close_reports(kind text, target text, removed boolean) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person uuid; closed int := 0;
BEGIN
  FOR person IN UPDATE public.reports r SET status = CASE WHEN removed THEN 'RESOLVED' ELSE 'DISMISSED' END::public.report_status, resolved_at = now()
    WHERE r.target_type = kind AND r.target_id = target AND r.status = 'OPEN' RETURNING r.reporter_id
  LOOP
    closed := closed + 1;
    PERFORM private.notify(person, CASE WHEN removed THEN 'report_resolved' ELSE 'report_dismissed' END, jsonb_build_object('about', kind));
  END LOOP;
  RETURN closed;
END $$;

-- ---------- Moderation ----------
CREATE FUNCTION public.admin_hide_review(p_review uuid, p_hidden boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.reviews;
BEGIN
  PERFORM private.require_role('MODERATOR', 'ADMIN', 'SUPER_ADMIN');
  UPDATE public.reviews SET status = CASE WHEN p_hidden THEN 'HIDDEN' ELSE 'VISIBLE' END::public.review_status
    WHERE id = p_review AND deleted_at IS NULL AND status <> CASE WHEN p_hidden THEN 'HIDDEN' ELSE 'VISIBLE' END::public.review_status RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  PERFORM private.notify(r.user_id, CASE WHEN p_hidden THEN 'review_hidden' ELSE 'review_restored' END, private.place_ref(r.destination_id));
  IF p_hidden THEN PERFORM private.close_reports('review', p_review::text, true); END IF;
  PERFORM private.log(CASE WHEN p_hidden THEN 'review.hide' ELSE 'review.restore' END, 'review', p_review::text,
    jsonb_build_object('name', (SELECT p.display_name FROM public.profiles p WHERE p.id = r.user_id), 'text', left(r.body, 200)));
END $$;

/* p_action: "remove" takes the review or the shared list away, "fixed" is for a place that was corrected, "keep" changes nothing. */
CREATE FUNCTION public.admin_close_report(p_type text, p_target text, p_action text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE owner uuid; title text;
BEGIN
  PERFORM private.require_role('MODERATOR', 'ADMIN', 'SUPER_ADMIN');
  IF NOT EXISTS (SELECT 1 FROM public.reports r WHERE r.target_type = p_type AND r.target_id = p_target AND r.status = 'OPEN') THEN RAISE EXCEPTION 'not_found'; END IF;
  IF p_action = 'remove' AND p_type = 'review' THEN
    -- Already hidden or deleted: only the reports are left to close
    IF EXISTS (SELECT 1 FROM public.reviews r WHERE r.id::text = p_target AND r.status = 'VISIBLE' AND r.deleted_at IS NULL) THEN PERFORM public.admin_hide_review(p_target::uuid, true); RETURN; END IF;
  ELSIF p_action = 'remove' AND p_type = 'list' THEN
    UPDATE public.trips t SET is_public = false, updated_at = clock_timestamp() WHERE t.id::text = p_target AND t.is_public RETURNING t.user_id, t.name INTO owner, title;
    IF NOT FOUND THEN UPDATE public.collections c SET is_public = false, updated_at = clock_timestamp() WHERE c.id::text = p_target AND c.is_public RETURNING c.user_id, c.name INTO owner, title; END IF;
    PERFORM private.notify(owner, 'list_unshared', jsonb_build_object('name', title));
  ELSIF NOT (p_action = 'keep' OR (p_action = 'fixed' AND p_type = 'destination')) THEN RAISE EXCEPTION 'invalid_action';
  END IF;
  PERFORM private.close_reports(p_type, p_target, p_action <> 'keep');
  PERFORM private.log('report.' || p_action, p_type, p_target, CASE WHEN title IS NULL THEN '{}' ELSE jsonb_build_object('name', title) END);
END $$;

CREATE FUNCTION public.admin_list_reviews(p_search text DEFAULT '', p_filter text DEFAULT 'all', p_limit int DEFAULT 25, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, place text, names jsonb, author uuid, name text, rating int, body text, hidden boolean, reports bigint, created_at timestamptz, updated_at timestamptz, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('MODERATOR', 'ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT r.id, coalesce(d.wikidata_id, d.slug)::text, d.names, p.id, p.display_name::text, r.rating::int, r.body::text, r.status = 'HIDDEN',
      (SELECT count(*) FROM public.reports x WHERE x.target_type = 'review' AND x.target_id = r.id::text AND x.status = 'OPEN'), r.created_at, r.updated_at, count(*) OVER ()
    FROM public.reviews r JOIN public.profiles p ON p.id = r.user_id JOIN public.destinations d ON d.id = r.destination_id
    WHERE r.deleted_at IS NULL
      AND strpos(lower(coalesce(r.body, '') || ' ' || p.display_name || ' ' || d.names::text), lower(trim(coalesce(p_search, '')))) > 0
      AND CASE p_filter WHEN 'hidden' THEN r.status = 'HIDDEN' WHEN 'text' THEN r.body IS NOT NULL ELSE true END
    ORDER BY r.created_at DESC, r.id LIMIT least(p_limit, 100) OFFSET greatest(p_offset, 0);
END $$;

/* One row for each thing that was reported, with everything people wrote about it */
CREATE FUNCTION public.admin_list_reports(p_open boolean DEFAULT true, p_limit int DEFAULT 25, p_offset int DEFAULT 0)
RETURNS TABLE (target_type text, target_id text, status public.report_status, resolved_at timestamptz, first_at timestamptz, notes jsonb, subject jsonb, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('MODERATOR', 'ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT g.target_type::text, g.target_id, g.status, g.resolved_at, g.first_at, g.notes,
      CASE g.target_type
        WHEN 'review' THEN (SELECT private.place_ref(v.destination_id) || jsonb_build_object('name', p.display_name, 'author', p.id, 'rating', v.rating, 'body', v.body, 'hidden', v.status = 'HIDDEN')
          FROM public.reviews v JOIN public.profiles p ON p.id = v.user_id WHERE v.id::text = g.target_id AND v.deleted_at IS NULL)
        WHEN 'destination' THEN (SELECT private.place_ref(d.id) || jsonb_build_object('id', d.id) FROM public.destinations d WHERE d.id::text = g.target_id AND d.deleted_at IS NULL)
        ELSE (SELECT jsonb_build_object('list', x.name, 'slug', x.share_slug, 'shared', x.is_public, 'name', p.display_name, 'author', p.id) FROM (
            SELECT t.id, t.user_id, t.name, t.share_slug, t.is_public FROM public.trips t
            UNION ALL SELECT c.id, c.user_id, c.name, c.share_slug, c.is_public FROM public.collections c WHERE c.deleted_at IS NULL) x
          JOIN public.profiles p ON p.id = x.user_id WHERE x.id::text = g.target_id)
      END, count(*) OVER ()
    FROM (SELECT r.target_type, r.target_id, r.status, r.resolved_at, min(r.created_at) AS first_at,
        jsonb_agg(jsonb_build_object('category', r.category, 'note', r.reason, 'name', p.display_name, 'at', r.created_at) ORDER BY r.created_at) AS notes
      FROM public.reports r LEFT JOIN public.profiles p ON p.id = r.reporter_id
      WHERE (r.status = 'OPEN') = p_open GROUP BY r.target_type, r.target_id, r.status, r.resolved_at) g
    ORDER BY g.resolved_at DESC NULLS LAST, g.first_at, g.target_id LIMIT least(p_limit, 100) OFFSET greatest(p_offset, 0);
END $$;

-- ---------- The travel assistant ----------
INSERT INTO platform_settings (key, value, is_public) VALUES ('free_questions', '5', true), ('pro_questions', '50', true);

CREATE FUNCTION private.question_limit(person uuid) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = CASE WHEN private.has_pro(person) THEN 'pro_questions' ELSE 'free_questions' END
$$;
/* What is left today. With p_take, one question is used up first; "question_limit" when there is none. */
CREATE FUNCTION public.ask_question(p_take boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me uuid := auth.uid(); most int; used int;
BEGIN
  IF NOT private.is_active() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  most := private.question_limit(me);
  IF p_take THEN
    INSERT INTO public.ai_usage AS a (user_id, day, questions) VALUES (me, current_date, 1)
      ON CONFLICT (user_id, day) DO UPDATE SET questions = a.questions + 1 WHERE a.questions < most RETURNING a.questions INTO used;
    IF used IS NULL OR most < 1 THEN RAISE EXCEPTION 'question_limit'; END IF;
  ELSE SELECT a.questions INTO used FROM public.ai_usage a WHERE a.user_id = me AND a.day = current_date;
  END IF;
  RETURN jsonb_build_object('limit', most, 'left', greatest(most - coalesce(used, 0), 0), 'pro', private.has_pro(me));
END $$;
/* For the server: gives a question back when the assistant could not answer it. */
CREATE FUNCTION public.return_question(p_user uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.ai_usage SET questions = questions - 1 WHERE user_id = p_user AND day = current_date AND questions > 0
$$;

CREATE OR REPLACE FUNCTION public.admin_save_setting(p_key text, p_value jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  IF NOT coalesce(CASE
    WHEN p_key = 'prices' THEN p_value ->> 'currency' ~ '^[A-Z]{3}$' AND (p_value ->> 'month') ~ '^[1-9][0-9]{0,8}$' AND (p_value ->> 'year') ~ '^[1-9][0-9]{0,8}$'
    WHEN p_key IN ('free_collections', 'free_trips') THEN p_value #>> '{}' ~ '^[1-9][0-9]?$'
    WHEN p_key = 'free_trip_days' THEN p_value #>> '{}' ~ '^([1-9]|[1-5][0-9]|60)$'
    WHEN p_key IN ('free_questions', 'pro_questions') THEN p_value #>> '{}' ~ '^[1-9][0-9]{0,2}$'
  END, false) THEN RAISE EXCEPTION 'invalid_setting'; END IF;
  INSERT INTO public.platform_settings (key, value, is_public) VALUES (p_key, p_value, true)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();
  PERFORM private.log('setting.save', 'setting', p_key, p_value);
END $$;

-- ---------- Watching the platform ----------
/* For the server: adds what it counted since the last time. */
CREATE FUNCTION public.record_platform(p_usage jsonb, p_errors jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.api_usage AS u (day, service, calls, failures, total_ms, units_in, units_out, last_error, last_error_at)
    SELECT current_date, left(x.service, 30), sum(x.calls), sum(x.failures), sum(x.ms), sum(coalesce(x.units_in, 0)), sum(coalesce(x.units_out, 0)), left(max(x.error), 300), CASE WHEN max(x.error) IS NOT NULL THEN now() END
    FROM jsonb_to_recordset(coalesce(p_usage, '[]')) AS x (service text, calls int, failures int, ms bigint, units_in bigint, units_out bigint, error text) WHERE x.service IS NOT NULL GROUP BY left(x.service, 30)
    ON CONFLICT (day, service) DO UPDATE SET calls = u.calls + excluded.calls, failures = u.failures + excluded.failures, total_ms = u.total_ms + excluded.total_ms,
      units_in = u.units_in + excluded.units_in, units_out = u.units_out + excluded.units_out,
      last_error = coalesce(excluded.last_error, u.last_error), last_error_at = coalesce(excluded.last_error_at, u.last_error_at);
  INSERT INTO public.app_errors AS e (key, source, message, path, count)
    SELECT left(x.key, 64), min(x.source), left(min(x.message), 500), left(coalesce(min(x.path), ''), 200), sum(x.count)
    FROM jsonb_to_recordset(coalesce(p_errors, '[]')) AS x (key text, source text, message text, path text, count int) WHERE x.key IS NOT NULL GROUP BY left(x.key, 64)
    ON CONFLICT (key) DO UPDATE SET count = e.count + excluded.count, path = excluded.path, last_at = now();
END $$;

CREATE FUNCTION public.admin_health() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('ADMIN', 'SUPER_ADMIN');
  RETURN jsonb_build_object(
    'usage', (SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY u.day, u.service), '[]') FROM public.api_usage u WHERE u.day > current_date - 30),
    'errors', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.last_at DESC), '[]') FROM (SELECT * FROM public.app_errors e WHERE e.last_at > now() - interval '14 days' ORDER BY e.last_at DESC LIMIT 50) x),
    'questions', (SELECT coalesce(sum(a.questions), 0) FROM public.ai_usage a WHERE a.day = current_date),
    'database_bytes', pg_database_size(current_database()));
END $$;

/* As before, and: new members by day, popular countries, and what waits for a moderator */
CREATE OR REPLACE FUNCTION public.admin_stats() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'MODERATOR', 'CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL),
    'new_users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL AND created_at > now() - interval '7 days'),
    'active_users', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '30 days'),
    'suspended', (SELECT count(*) FROM public.profiles WHERE suspended_at IS NOT NULL AND deleted_at IS NULL),
    'pro', (SELECT count(DISTINCT s.user_id) FROM public.subscriptions s WHERE s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND private.ends_at(s) > now()),
    'published', (SELECT count(*) FROM public.destinations WHERE status = 'PUBLISHED' AND deleted_at IS NULL),
    'drafts', (SELECT count(*) FROM public.destinations WHERE status <> 'PUBLISHED' AND deleted_at IS NULL),
    'saved', (SELECT count(*) FROM public.favorites),
    'reviews', (SELECT count(*) FROM public.reviews WHERE deleted_at IS NULL),
    'open_reports', (SELECT count(DISTINCT (r.target_type, r.target_id)) FROM public.reports r WHERE r.status = 'OPEN'),
    'revenue', CASE WHEN private.has_role('ADMIN', 'SUPER_ADMIN') THEN (
      SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT currency, sum(greatest(amount_minor - refunded_minor - tax_minor, 0)) AS minor FROM public.payment_transactions
        WHERE status IN ('SUCCEEDED', 'PARTIALLY_REFUNDED') GROUP BY currency ORDER BY currency) x) END,
    'growth', (SELECT jsonb_agg(jsonb_build_object('day', d.day::date, 'count', (SELECT count(*) FROM public.profiles p WHERE p.created_at >= d.day AND p.created_at < d.day + interval '1 day')) ORDER BY d.day)
      FROM generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') AS d (day)),
    'top_countries', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT c.names, count(*) AS visits FROM public.travel_history h JOIN public.destinations d ON d.id = h.destination_id JOIN public.countries c ON c.id = d.country_id
      WHERE h.viewed_at > now() - interval '30 days' GROUP BY c.id ORDER BY visits DESC, c.id LIMIT 5) x),
    'top_places', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT d.names, count(*) AS visits FROM public.travel_history h JOIN public.destinations d ON d.id = h.destination_id
      WHERE h.viewed_at > now() - interval '30 days' GROUP BY d.id ORDER BY visits DESC, d.id LIMIT 5) x));
END $$;

/* How complete the catalogue is: places by country, and texts by language */
CREATE FUNCTION public.admin_catalogue() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  RETURN jsonb_build_object(
    'places', (SELECT count(*) FROM public.destinations d WHERE d.status = 'PUBLISHED' AND d.deleted_at IS NULL),
    'languages', (SELECT jsonb_agg(jsonb_build_object('id', l.id,
        'members', (SELECT count(*) FROM public.profiles p WHERE p.locale = l.id AND p.deleted_at IS NULL),
        'names', (SELECT count(*) FROM public.destinations d WHERE d.status = 'PUBLISHED' AND d.deleted_at IS NULL AND d.names ->> l.id <> ''),
        'texts', (SELECT count(*) FROM public.destinations d WHERE d.status = 'PUBLISHED' AND d.deleted_at IS NULL AND coalesce(nullif(d.descriptions ->> l.id, ''), d.wiki ->> l.id) IS NOT NULL)) ORDER BY l.n)
      FROM unnest(ARRAY['en', 'uz', 'ru', 'es', 'fr', 'de', 'ar', 'zh', 'ja']) WITH ORDINALITY AS l (id, n)),
    'countries', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.visits DESC, x.places DESC, x.id), '[]') FROM (
      SELECT trim(c.id) AS id, c.names, count(d.id) FILTER (WHERE d.status = 'PUBLISHED') AS places, count(d.id) FILTER (WHERE d.status <> 'PUBLISHED') AS drafts, count(d.id) FILTER (WHERE d.status = 'PUBLISHED' AND d.has_panorama) AS panoramas,
        (SELECT count(*) FROM public.travel_history h JOIN public.destinations v ON v.id = h.destination_id WHERE v.country_id = c.id AND h.viewed_at > now() - interval '30 days') AS visits
      FROM public.countries c LEFT JOIN public.destinations d ON d.country_id = c.id AND d.deleted_at IS NULL GROUP BY c.id) x));
END $$;

-- ---------- Deleting an account ----------
/* Removes the signed-in person with everything they made. Records of payments have to be kept, so then the account stays without a name, an email or a way in. */
CREATE FUNCTION public.delete_my_account() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF NOT private.is_active() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF private.is_staff(me) THEN RAISE EXCEPTION 'staff_account'; END IF;
  IF EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = me AND s.provider <> 'manual' AND s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND NOT s.cancel_at_period_end AND private.ends_at(s) > now())
  THEN RAISE EXCEPTION 'active_subscription'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_transactions WHERE user_id = me) AND NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = me AND provider <> 'manual')
    AND NOT EXISTS (SELECT 1 FROM public.admin_audit_logs WHERE actor_id = me) THEN
    DELETE FROM public.subscriptions WHERE user_id = me;
    DELETE FROM auth.users WHERE id = me; -- the rest follows
    RETURN;
  END IF;
  DELETE FROM public.favorites WHERE user_id = me;
  DELETE FROM public.travel_history WHERE user_id = me;
  DELETE FROM public.trips WHERE user_id = me;
  DELETE FROM public.collections WHERE user_id = me;
  DELETE FROM public.reviews WHERE user_id = me;
  DELETE FROM public.notifications WHERE user_id = me;
  DELETE FROM public.push_tokens WHERE user_id = me;
  DELETE FROM public.ai_usage WHERE user_id = me;
  UPDATE public.profiles SET display_name = 'Deleted account', avatar_path = NULL, country_id = NULL, deleted_at = now(), updated_at = now() WHERE id = me;
  DELETE FROM auth.identities WHERE user_id = me;
  DELETE FROM auth.sessions WHERE user_id = me;
  UPDATE auth.users SET email = me || '@deleted.invalid', encrypted_password = '', raw_user_meta_data = '{}', banned_until = now() + interval '100 years' WHERE id = me;
END $$;

-- ---------- Who may call what ----------
REVOKE ALL ON FUNCTION private.notify(uuid, text, jsonb), private.place_ref(uuid), private.remind(uuid), private.close_reports(text, text, boolean), private.question_limit(uuid),
  private.notify_subscription(), private.limit_reviews() FROM PUBLIC;
DO $$ DECLARE f regprocedure;
BEGIN
  -- Members
  FOREACH f IN ARRAY ARRAY['public.my_access()', 'public.save_push_token(text)', 'public.forget_push_token(text)', 'public.save_review(text, int, text)', 'public.report(text, text, text, text)', 'public.ask_question(boolean)',
    'public.delete_my_account()', 'public.admin_hide_review(uuid, boolean)', 'public.admin_close_report(text, text, text)', 'public.admin_list_reviews(text, text, int, int)', 'public.admin_list_reports(boolean, int, int)', 'public.admin_health()', 'public.admin_catalogue()']::regprocedure[]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  -- Only the server, with its secret key
  FOREACH f IN ARRAY ARRAY['public.push_batch()', 'public.drop_push_tokens(text[])', 'public.daily_work()', 'public.return_question(uuid)', 'public.record_platform(jsonb, jsonb)']::regprocedure[]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.place_reviews(text, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_reviews(text, int, int) TO anon, authenticated, service_role;
