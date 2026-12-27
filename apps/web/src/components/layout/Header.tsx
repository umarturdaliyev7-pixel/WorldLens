"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/account/Avatar";
import { Icon, Logo } from "@/components/ui/icons";
import { Link, usePathname } from "@/i18n/navigation";
import { isStaff, useAccount } from "@/lib/account";
import { startSync } from "@/lib/sync";
import { useReady } from "@/lib/use-ready";
import { CurrencySelect, LanguageSelect, ThemeButton, waiting } from "./Preferences";

const LINKS = [
  ["/explore", "explore"],
  ["/destinations", "destinations"],
  ["/popular-places", "popular"],
  ["/my-trips", "trips"],
] as const;

const memberLink = "flex min-h-11 items-center gap-2.5 rounded-full px-3 text-sm whitespace-nowrap hover:bg-base-300/60 aria-[current=page]:text-primary";

/** assistant: whether it is switched on, so that no link leads to a closed door */
export function Header({ assistant }: { assistant: boolean }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const account = useAccount();
  const signedIn = Boolean(account);
  const ready = useReady();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname; // navigating closes the menu
  const overlay = pathname === "/" || pathname === "/explore" || pathname === "/panorama";

  useEffect(() => {
    if (signedIn) startSync();
  }, [signedIn]);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);

  const link = (href: string, label: string, className = "") => (
    <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={`flex min-h-11 items-center rounded-full px-3 text-sm whitespace-nowrap hover:bg-base-300/60 aria-[current=page]:text-primary xl:max-[1360px]:px-2 2xl:px-3.5 ${className}`}>
      {label}
    </Link>
  );

  const news = account && (
    <Link
      href="/notifications"
      aria-current={pathname === "/notifications" ? "page" : undefined}
      aria-label={account.unread ? t("unread", { count: account.unread }) : t("notifications")}
      title={t("notifications")}
      className="btn btn-ghost btn-circle relative size-11 aria-[current=page]:text-primary"
    >
      <Icon name="bell" />
      {account.unread > 0 && <span className="absolute end-1 top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[11px] leading-none font-medium text-primary-content tabular-nums">{account.unread > 99 ? "99+" : account.unread}</span>}
    </Link>
  );

  const helper = assistant && (
    <Link href="/assistant" aria-current={pathname === "/assistant" ? "page" : undefined} aria-label={t("assistant")} title={t("assistant")} className="btn btn-ghost btn-circle size-11 aria-[current=page]:text-primary">
      <Icon name="chat" />
    </Link>
  );

  const member = account ? (
    <>
      {/* Between 1280 and 1536 pixels the names do not fit next to the menu, in some languages by far. */}
      {isStaff(account) && (
        <Link href="/super-admin" title={t("admin")} aria-current={pathname === "/super-admin" ? "page" : undefined} className={memberLink}>
          <Icon name="tools" className="size-5 max-xl:hidden 2xl:hidden" />
          <span className="xl:max-2xl:sr-only">{t("admin")}</span>
        </Link>
      )}
      <Link href="/account" title={account.name} aria-current={pathname === "/account" ? "page" : undefined} className={memberLink}>
        <Avatar account={account} />
        <span className="max-w-32 truncate xl:max-2xl:sr-only">{account.name}</span>
      </Link>
    </>
  ) : (
    <>
      {link("/login", t("login"))}
      {link("/register", t("register"))}
    </>
  );

  return (
    <header data-theme={overlay ? "night-sky" : undefined} className={`inset-x-0 top-0 z-40 text-base-content ${overlay ? "absolute" : "relative"} ${open ? "bg-base-100" : ""}`}>
      <a href="#main" className="btn btn-primary absolute start-4 top-3 z-50 -translate-y-24 focus:translate-y-0">
        {t("skip")}
      </a>
      <div className="flex h-18 items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="me-4 rounded-full xl:max-[1360px]:me-2">
          <Logo />
        </Link>
        <nav aria-label={t("main")} className="hidden items-center xl:flex">
          {LINKS.map(([href, key]) => link(href, t(key)))}
        </nav>
        {/* Between 1280 and 1360 pixels Russian fits only with less room around the words. */}
        <div className="ms-auto hidden items-center gap-1 xl:flex xl:max-[1360px]:gap-0">
          <LanguageSelect />
          <CurrencySelect />
          <ThemeButton />
          {helper}
          {news}
          {member}
          <Link href="/pro" className="btn ms-2 xl:max-[1360px]:ms-1 xl:max-[1360px]:px-3 border-primary/60 bg-transparent font-normal text-primary hover:bg-primary hover:text-primary-content">
            {t("pro")}
          </Link>
        </div>
        <div className="ms-auto flex xl:hidden">
          {helper}
          {news}
        </div>
        <button className={`btn btn-ghost btn-circle size-11 xl:hidden ${waiting}`} disabled={!ready} aria-expanded={open} aria-controls="site-menu" aria-label={open ? t("close") : t("menu")} onClick={() => setOpenOn(open ? null : pathname)}>
          <Icon name={open ? "close" : "menu"} className="size-6" />
        </button>
      </div>
      {open && (
        <div id="site-menu" className="absolute inset-x-0 top-full border-b border-base-300 bg-base-100 px-4 pb-5 sm:px-6 xl:hidden">
          <nav aria-label={t("main")} className="flex flex-col text-lg [&_a]:text-base">
            {LINKS.map(([href, key]) => link(href, t(key)))}
            {assistant && link("/assistant", t("assistant"))}
            {member}
            {link("/pro", t("pro"), "text-primary")}
          </nav>
          <div className="mt-3 flex gap-2 border-t border-base-300 pt-3">
            <LanguageSelect />
            <CurrencySelect />
            <span className="ms-auto">
              <ThemeButton />
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
