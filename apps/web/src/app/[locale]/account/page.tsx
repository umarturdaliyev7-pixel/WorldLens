import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Billing, type PaidPlan, type Payment } from "@/components/account/Billing";
import { AvatarForm } from "@/components/account/Avatar";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { ProfileForm, Security } from "@/components/account/ProfileForms";
import { TravelStats } from "@/components/account/TravelStats";
import { Footer } from "@/components/layout/Footer";
import { Link } from "@/i18n/navigation";
import { isUsernameEmail } from "@/lib/auth";
import { countryOptions } from "@/lib/geo-server";
import type { List } from "@/lib/lists";
import { getSettings } from "@/lib/settings";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ paid?: string }> };

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "account" });
  return { title: t("title"), robots: { index: false } };
}

/** proxy.ts lets only signed-in visitors reach this page. */
export default async function AccountPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, format, client] = await Promise.all([getTranslations("account"), getFormatter(), serverClient()]);
  const { data } = await client.auth.getClaims();
  const id = data?.claims.sub ?? "";
  const email = data?.claims.email ?? "";
  const [profile, access, paidPlans, payments, { prices }, { paid }] = await Promise.all([
    client.from("profiles").select("display_name,country_id,locale").eq("id", id).maybeSingle(),
    client.rpc("my_access"),
    client.from("subscriptions").select("*").not("provider", "eq", "manual").or("status.eq.TRIALING,status.eq.ACTIVE,status.eq.PAST_DUE").order("created_at", { ascending: false }).limit(1),
    client.from("payment_transactions").select("id,created_at,amount_minor,refunded_minor,currency,status").order("created_at", { ascending: false }).limit(50),
    getSettings(),
    searchParams,
  ]);
  const paidPlan = (paidPlans.data?.[0] as PaidPlan | undefined) ?? null;
  const plan = access.data as { pro: boolean; pro_until: string | null; roles: string[] } | null;
  const staff = plan?.roles.some((r) => r !== "USER");
  const lists = plan?.pro || staff ? await client.rpc("my_lists") : null;

  return (
    <>
      <div className="page max-w-3xl pt-10">
        <h1 className="page-title">{t("title")}</h1>
        <p className="mt-3 break-all text-muted">{isUsernameEmail(email) ? email.split("@")[0] : email}</p>

        <section className="mt-12 border-t border-base-300 pt-8">
          <h2 className="section-title">{t("profile")}</h2>
          <AvatarForm />
          {profile.data ? (
            <ProfileForm
              id={id}
              countries={countryOptions(locale)}
              initial={{ name: profile.data.display_name, country: profile.data.country_id ?? "", locale: profile.data.locale }}
            />
          ) : (
            <p className="mt-4 text-error">{t("loadFailed")}</p>
          )}
        </section>

        <section id="plan" className="mt-12 scroll-mt-6 border-t border-base-300 pt-8">
          <h2 className="section-title">{t("plan")}</h2>
          {(staff || !paidPlan) && (
            <p className="mt-4">
              {staff ? t("planStaff") : plan?.pro ? t("planPro", { date: format.dateTime(new Date(plan.pro_until!), { dateStyle: "long" }) }) : t("planFree")}
            </p>
          )}
          <Billing plan={paidPlan} payments={(payments.data as Payment[] | null) ?? []} prices={prices} paid={paid === "1"} />
          <Link href="/pro" className="link mt-4 inline-block py-1 text-primary">
            {t("planCompare")}
          </Link>
        </section>

        <section className="mt-12 border-t border-base-300 pt-8">
          <h2 className="section-title">{t("stats.title")}</h2>
          {lists ? lists.error ? <p className="mt-4 text-error">{t("loadFailed")}</p> : <TravelStats lists={lists.data as List[]} /> : <p className="mt-4 text-muted">{t("stats.free")}</p>}
        </section>

        <section className="mt-12 border-t border-base-300 pt-8">
          <h2 className="section-title">{t("security")}</h2>
          <Security />
        </section>

        {!staff && (
          <section className="mt-12 border-t border-base-300 pt-8">
            <h2 className="section-title">{t("deleteTitle")}</h2>
            <DeleteAccount />
          </section>
        )}
      </div>
      <Footer />
    </>
  );
}
