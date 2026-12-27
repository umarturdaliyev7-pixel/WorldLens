"use client";
import { useEffect, useRef } from "react";
import { Link, usePathname } from "@/i18n/navigation";

export function AdminTabs({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const current = tabs.findLast((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.href;
  const nav = useRef<HTMLElement>(null);
  // On a phone the tabs do not fit: bring the open one into sight
  useEffect(() => {
    const row = nav.current?.getBoundingClientRect();
    const tab = nav.current?.querySelector("[aria-current]")?.getBoundingClientRect();
    if (row && tab) nav.current!.scrollLeft += tab.left + tab.width / 2 - row.left - row.width / 2;
  }, [current]);
  return (
    <nav ref={nav} aria-label={label} className="-mx-4 mb-8 flex overflow-x-auto border-b border-base-300 px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined} className="-mb-px flex min-h-12 items-center border-b-2 border-transparent px-4 whitespace-nowrap text-muted first:ps-0 hover:text-base-content aria-[current=page]:border-primary aria-[current=page]:text-base-content">
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
