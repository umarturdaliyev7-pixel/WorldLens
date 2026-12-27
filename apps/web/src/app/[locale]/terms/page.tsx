import type { Metadata } from "next";
import { Legal, legalText } from "@/components/layout/Legal";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, intro } = await legalText((await params).locale, "terms");
  return { title, description: intro };
}

export default async function TermsPage({ params }: Props) {
  return <Legal locale={(await params).locale} page="terms" />;
}
