import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { adminMessages, adminTranslator, staffRoles, TABS } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const roles = await staffRoles();
  if (!roles.length) notFound(); // people without a staff role are not told that the page exists
  const t = await adminTranslator(locale);
  const tabs = TABS.filter((tab) => tab.roles.some((r) => roles.includes(r))).map((tab) => ({ href: `/super-admin${tab.path}`, label: t(`tabs.${tab.key}`) }));
  return (
    <NextIntlClientProvider messages={{ ...(await getMessages()), admin: await adminMessages(locale) }}>
      <div className="page pt-4 pb-24">
        <AdminTabs label={t("title")} tabs={tabs} />
        {children}
      </div>
    </NextIntlClientProvider>
  );
}
