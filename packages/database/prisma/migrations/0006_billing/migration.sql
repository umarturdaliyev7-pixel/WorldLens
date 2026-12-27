-- Online payment. The payment provider holds the truth; the server copies it here with billing_sync().
-- That function is closed to everyone who uses the site: only the secret server key can call it.

ALTER TABLE subscriptions ADD COLUMN amount_minor INTEGER CHECK (amount_minor >= 0), ADD COLUMN currency CHAR(3),
  ADD COLUMN next_interval billing_interval; -- chosen for after the current period
ALTER TABLE payment_transactions ADD COLUMN tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0);

/* When a subscription stops giving PRO. A paid one that renews gets one more day, because the news of the renewal can come late. */
CREATE FUNCTION private.ends_at(s public.subscriptions) RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT s.current_period_end + CASE WHEN s.provider = 'manual' OR s.cancel_at_period_end THEN interval '0' ELSE interval '1 day' END
$$;
REVOKE ALL ON FUNCTION private.ends_at(public.subscriptions) FROM PUBLIC;

CREATE OR REPLACE FUNCTION private.has_pro(person uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = person AND p.suspended_at IS NULL AND p.deleted_at IS NULL AND (
    private.is_staff(p.id) OR
    EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = p.id AND s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND private.ends_at(s) > now())))
$$;
CREATE OR REPLACE FUNCTION private.pro_until(person uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT max(s.current_period_end) FROM public.subscriptions s WHERE s.user_id = person AND s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND private.ends_at(s) > now()
$$;

/*
 * Copies what the provider knows about one member. It can run any number of times, and p_at, the time the provider was
 * asked, keeps an older answer from overwriting a newer one. Returns false when the member does not exist here.
 */
CREATE FUNCTION public.billing_sync(p_user uuid, p_provider text, p_at timestamptz, p_subscriptions jsonb, p_payments jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_provider IS NULL OR p_provider = 'manual' OR p_at IS NULL THEN RAISE EXCEPTION 'invalid_provider'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user) THEN RETURN false; END IF;

  INSERT INTO public.subscriptions AS s (user_id, provider, provider_ref, interval, next_interval, status, current_period_start, current_period_end, cancel_at_period_end, amount_minor, currency, created_at, updated_at)
    SELECT p_user, p_provider, x.ref, x.interval, x.next_interval, x.status, x.starts, greatest(x.ends, x.starts + interval '1 second'), x.cancels, x.amount, upper(x.currency), coalesce(x.created, p_at), p_at
    FROM jsonb_to_recordset(p_subscriptions) AS x (ref text, interval public.billing_interval, next_interval public.billing_interval, status public.subscription_status, starts timestamptz, ends timestamptz, cancels boolean, amount int, currency text, created timestamptz)
    ON CONFLICT (provider, provider_ref) DO UPDATE SET interval = excluded.interval, next_interval = excluded.next_interval, status = excluded.status, current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, amount_minor = excluded.amount_minor, currency = excluded.currency, updated_at = excluded.updated_at
      WHERE s.user_id = excluded.user_id AND s.updated_at <= excluded.updated_at;

  INSERT INTO public.payment_transactions AS p (user_id, subscription_id, provider, provider_ref, amount_minor, tax_minor, currency, status, refunded_minor, created_at, updated_at)
    SELECT p_user, (SELECT s.id FROM public.subscriptions s WHERE s.provider = p_provider AND s.provider_ref = x.subscription AND s.user_id = p_user),
      p_provider, x.ref, x.amount, greatest(x.tax, 0), upper(x.currency), x.status, least(greatest(x.refunded, 0), x.amount), x.created, p_at
    FROM jsonb_to_recordset(p_payments) AS x (ref text, subscription text, amount int, tax int, currency text, status public.payment_status, refunded int, created timestamptz)
    ON CONFLICT (provider, provider_ref) DO UPDATE SET subscription_id = coalesce(excluded.subscription_id, p.subscription_id), amount_minor = excluded.amount_minor, tax_minor = excluded.tax_minor,
      status = excluded.status, refunded_minor = excluded.refunded_minor, updated_at = excluded.updated_at
      WHERE p.user_id = excluded.user_id AND p.updated_at <= excluded.updated_at;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.billing_sync(uuid, text, timestamptz, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_sync(uuid, text, timestamptz, jsonb, jsonb) TO service_role;

-- ---------- Admin panel ----------
CREATE FUNCTION public.admin_list_payments(p_limit int DEFAULT 25, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, email text, name text, provider text, amount_minor int, tax_minor int, refunded_minor int, currency text, status public.payment_status, created_at timestamptz, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'ADMIN', 'SUPER_ADMIN');
  RETURN QUERY
    SELECT t.id, u.email::text, p.display_name::text, t.provider::text, t.amount_minor, t.tax_minor, t.refunded_minor, t.currency::text, t.status, t.created_at, count(*) OVER ()
    FROM public.payment_transactions t JOIN public.profiles p ON p.id = t.user_id JOIN auth.users u ON u.id = t.user_id
    ORDER BY t.created_at DESC, t.id LIMIT least(p_limit, 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.admin_list_payments(int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_payments(int, int) TO authenticated, service_role;

/* The same numbers as before; revenue is now counted without the tax that goes to the state. */
CREATE OR REPLACE FUNCTION public.admin_stats() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_role('SUPPORT', 'MODERATOR', 'CONTENT_MANAGER', 'ADMIN', 'SUPER_ADMIN');
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL),
    'new_users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL AND created_at > now() - interval '7 days'),
    'active_users', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '30 days'),
    'suspended', (SELECT count(*) FROM public.profiles WHERE suspended_at IS NOT NULL),
    'pro', (SELECT count(DISTINCT s.user_id) FROM public.subscriptions s WHERE s.status IN ('TRIALING', 'ACTIVE', 'PAST_DUE') AND private.ends_at(s) > now()),
    'published', (SELECT count(*) FROM public.destinations WHERE status = 'PUBLISHED' AND deleted_at IS NULL),
    'drafts', (SELECT count(*) FROM public.destinations WHERE status <> 'PUBLISHED' AND deleted_at IS NULL),
    'saved', (SELECT count(*) FROM public.favorites),
    'revenue', CASE WHEN private.has_role('ADMIN', 'SUPER_ADMIN') THEN (
      SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT currency, sum(greatest(amount_minor - refunded_minor - tax_minor, 0)) AS minor FROM public.payment_transactions
        WHERE status IN ('SUCCEEDED', 'PARTIALLY_REFUNDED') GROUP BY currency ORDER BY currency) x) END,
    'top_places', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT d.names, count(*) AS visits FROM public.travel_history h JOIN public.destinations d ON d.id = h.destination_id
      WHERE h.viewed_at > now() - interval '30 days' GROUP BY d.id ORDER BY visits DESC, d.id LIMIT 5) x));
END $$;
