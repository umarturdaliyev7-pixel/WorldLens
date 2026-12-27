import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Footer } from "./Footer";

export type LegalPage = "privacy" | "terms";
interface LegalText {
  title: string;
  intro: string;
  parts: [title: string, body: string][];
}

/** The day the texts in src/content/legal last changed */
const CHANGED = new Date("2026-12-27");
const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_NAME;
const EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export const legalText = async (locale: string, page: LegalPage) => ((await import(`../../content/legal/${locale}.json`)).default as unknown as Record<LegalPage, LegalText>)[page];

export async function Legal({ locale, page }: { locale: string; page: LegalPage }) {
  setRequestLocale(locale as Locale);
  const [t, format, text] = await Promise.all([getTranslations("footer"), getFormatter(), legalText(locale, page)]);
  return (
    <>
      <article className="page pt-10">
        <h1 className="page-title">{text.title}</h1>
        <p className="mt-3 text-muted">{t("changed", { date: format.dateTime(CHANGED, { dateStyle: "long" }) })}</p>
        <div className="mt-8 max-w-prose space-y-8 text-lg">
          <p>{text.intro}</p>
          {text.parts.map(([title, body]) => (
            <section key={title}>
              <h2 className="text-xl font-medium">{title}</h2>
              <p className="mt-2">{body}</p>
            </section>
          ))}
          {OPERATOR && EMAIL && (
            <section>
              <h2 className="text-xl font-medium">{t("contact")}</h2>
              <p className="mt-2">
                {t.rich("contactBody", {
                  name: OPERATOR,
                  email: () => (
                    <a key="email" href={`mailto:${EMAIL}`} className="underline">
                      {EMAIL}
                    </a>
                  ),
                })}
              </p>
            </section>
          )}
        </div>
      </article>
      <Footer />
    </>
  );
}
