import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Geologica } from "next/font/google";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ErrorReporter } from "@/components/layout/ErrorReporter";
import { Header } from "@/components/layout/Header";
import { hasAssistant } from "@/lib/assistant/available";
import { isRtl, routing } from "@/i18n/routing";
import "../globals.css";

const geologica = Geologica({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-geologica", display: "swap" });

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));
export const viewport: Viewport = { themeColor: "#071126" };

/** Runs before the first paint, so a light page never flashes dark. See lib/theme.ts. */
const applyTheme = `try{if(localStorage.getItem("wl:theme")==="day-sky"){document.documentElement.dataset.theme="day-sky";document.querySelector('meta[name="theme-color"]')?.setAttribute("content","#f4f7fd")}}catch{}`;

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: { default: t("title"), template: "%s | WorldLens" },
    description: t("description"),
    openGraph: { siteName: "WorldLens", type: "website", locale },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <html lang={locale} dir={isRtl(locale) ? "rtl" : "ltr"} data-theme="night-sky" className={geologica.variable} suppressHydrationWarning>
      <body className="min-h-dvh bg-base-100 font-sans text-base-content antialiased">
        <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
        <NextIntlClientProvider>
          <ErrorReporter />
          <Header assistant={hasAssistant} />
          <main id="main">{children}</main>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
