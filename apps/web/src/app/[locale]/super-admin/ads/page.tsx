import { notFound } from "next/navigation";
import { AdEditor, type Ad } from "@/components/admin/AdEditor";
import { adminTranslator, allowed, staffRoles } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";

export default async function AdsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, client, roles] = await Promise.all([adminTranslator(locale), serverClient(), staffRoles()]);
  if (!allowed(roles, "ads")) notFound();
  const { data, error } = await client.from("advertisements").select("id,title,image_url,target_url,is_active,ends_at").order("created_at", { ascending: false }).limit(100);
  const ads = (data ?? []) as Ad[];
  return (
    <>
      <h1 className="page-title">{t("tabs.ads")}</h1>
      <p className="mt-3 max-w-prose text-muted">{t("ads.body")}</p>
      <div className="mt-8 space-y-4">
        <AdEditor key={`new-${ads.length}`} ad={null} />
        {error && <p className="text-error">{t("loadFailed")}</p>}
        {!error && !ads.length && <p className="text-muted">{t("ads.none")}</p>}
        {ads.map((ad) => (
          <AdEditor key={ad.id} ad={ad} />
        ))}
      </div>
    </>
  );
}
