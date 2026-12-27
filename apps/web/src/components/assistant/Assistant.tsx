"use client";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LoginLinks } from "@/components/lists/MyLists";
import { Icon } from "@/components/ui/icons";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { askAssistant, clearChat, openChat, stopAssistant, useChat } from "@/lib/assistant/chat";
import { MOST_LETTERS } from "@/lib/assistant/protocol";
import { useGeo } from "@/lib/use-geo";
import { useTyped } from "@/lib/use-typed";
import { Answer } from "./Answer";

const EXAMPLES = ["silkRoad", "italy", "budget", "nearby"] as const;
const ABOUT_EXAMPLES = ["before", "around", "days"] as const;

/** A conversation with the travel assistant. ?about=Q243 or ?about=UZ: what the visitor was looking at. */
export function Assistant() {
  const t = useTranslations("assistant");
  const tp = useTranslations("home");
  const locale = useLocale();
  const router = useRouter();
  const account = useAccount();
  const owner = account?.id;
  const { geo } = useGeo();
  const { messages, phase, error, left, pro } = useChat();
  const [draft, setDraft] = useState("");
  const field = useTyped<HTMLTextAreaElement>(draft, setDraft);
  const end = useRef<HTMLDivElement>(null);
  const aboutId = useSearchParams().get("about") ?? undefined;
  const about = geo?.places.find((p) => p.id === aboutId)?.name ?? geo?.countries.find((c) => c.id === aboutId)?.name;
  const places = new Map(geo?.places.map((p) => [p.id, p]));
  const busy = phase !== "idle";
  const empty = messages.length === 0;

  useEffect(() => {
    if (owner) void openChat(owner);
  }, [owner]);

  // The page follows the answer, unless the reader has scrolled up.
  useEffect(() => {
    const page = document.documentElement;
    if (messages.length && page.scrollHeight - page.scrollTop - innerHeight < 260) end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const ask = async (question: string) => {
    if (busy || left === 0) return;
    if (!question.trim()) return field.current?.focus();
    setDraft("");
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end" }));
    if (!(await askAssistant(question, locale, aboutId))) setDraft((now) => now || question);
  };

  if (account === null)
    return (
      <>
        <p className="mt-6 max-w-prose">{t("login")}</p>
        <LoginLinks next={getPathname({ href: { pathname: "/assistant", query: aboutId ? { about: aboutId } : {} }, locale })} />
      </>
    );

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 pt-8 pb-10">
        {empty ? (
          <section>
            <h2 className="text-sm text-muted">{about ? t("about", { name: about }) : t("examplesTitle")}</h2>
            <ul className="mt-2 divide-y divide-base-300 border-y border-base-300">
              {(about ? ABOUT_EXAMPLES.map((key) => t(`aboutExamples.${key}`, { name: about })) : EXAMPLES.map((key) => t(`examples.${key}`))).map((example) => (
                <li key={example}>
                  <button className="flex min-h-14 w-full cursor-pointer items-center gap-4 py-3 text-start text-lg leading-snug font-light hover:text-primary disabled:cursor-default" disabled={!owner || left === 0} onClick={() => ask(example)}>
                    <span className="flex-1">{example}</span>
                    <Icon name="chevron" className="size-5 -rotate-90 text-muted rtl:rotate-90" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <ol className="space-y-8">
            {messages.map((m, i) => (
              <li key={i}>
                <span className="sr-only">{m.role === "user" ? t("you") : t("it")}</span>
                {m.role === "user" ? (
                  <p className="ms-auto w-fit max-w-[85%] rounded-box bg-base-300 px-4 py-2.5 whitespace-pre-line wrap-anywhere" dir="auto">{m.text}</p>
                ) : (
                  <Answer message={m} places={places} />
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-6 flex min-h-6 items-center gap-3 text-muted" role="status">
          {(phase === "thinking" || phase === "searching") && (
            <>
              <span className="loading loading-dots loading-sm" aria-hidden />
              {t(phase)}
            </>
          )}
          {phase === "idle" && !empty && <span className="sr-only">{t("ready")}</span>}
        </p>
        <div ref={end} className="scroll-mb-52" />
      </div>

      <form
        className="sticky bottom-0 -mx-4 border-t border-base-300 bg-base-100 px-4 pt-3 pb-4 sm:-mx-6 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        {error && (
          <p role="alert" className="mb-3 text-error">
            {t(`errors.${error}`)}
            {error === "session" && <Link href="/login" className="link ms-2">{t("logIn")}</Link>}
          </p>
        )}
        <label htmlFor="question" className="sr-only">{t("question")}</label>
        <div className="flex items-end gap-2">
          <textarea
            ref={field}
            id="question"
            rows={1}
            value={draft}
            maxLength={MOST_LETTERS}
            enterKeyHint="send"
            placeholder={about ? t("placeholderAbout", { name: about }) : t("placeholder")}
            className="textarea field-sizing-content max-h-40 min-h-12 flex-1 resize-none rounded-3xl border-base-300 bg-base-200 px-4 py-2.5 text-base leading-7 focus:outline-primary"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void ask(draft);
            }}
          />
          {busy ? (
            <button type="button" className="btn h-12 border-base-300 bg-transparent font-normal" onClick={stopAssistant}>
              <Icon name="stop" className="size-4" />
              {t("stop")}
            </button>
          ) : (
            <button className="btn btn-primary h-12 px-6 font-medium" disabled={!owner || left === 0}>
              {t("send")}
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 text-sm text-muted">
          {left !== null && <p className="py-1">{t("left", { count: left })}</p>}
          {left !== null && left < 3 && !pro && <Link href="/pro" className="link py-1 text-primary">{tp("proCta")}</Link>}
          {(!empty || about) && (
            <button
              type="button"
              className="link ms-auto py-1"
              onClick={() => {
                clearChat();
                if (aboutId) router.replace("/assistant");
              }}
            >
              {empty ? t("anywhere") : t("clear")}
            </button>
          )}
        </div>
        <p className="text-sm text-muted">{t("warning")}</p>
      </form>
    </div>
  );
}
