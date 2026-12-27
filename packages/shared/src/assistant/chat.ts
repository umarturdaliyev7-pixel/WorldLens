import { readLines, type AssistantEvent, type Route } from "./protocol";

export interface Message {
  role: "user" | "assistant";
  text: string;
  routes: Route[];
  /** How an answer ended. Missing while it is being written */
  state?: "done" | "cut" | "refused" | "failed" | "stopped";
}
/** Message keys (assistant.errors.*) */
export type ChatError = "session" | "question_limit" | "busy" | "off" | "network";
export interface Chat {
  /** The account it belongs to. Another account never sees it. */
  owner: string | null;
  messages: Message[];
  phase: "idle" | "thinking" | "searching" | "writing";
  error: ChatError | null;
  /** Questions left today */
  left: number | null;
  pro: boolean;
}
export const NO_CHAT: Chat = { owner: null, messages: [], phase: "idle", error: null, left: null, pro: false };

const NEW_LINE = 10;

/** The conversation lives as long as the page or the app. request: sends to /api/assistant with the session of the visitor. */
export function createChat(request: (init?: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<Response>) {
  let chat = NO_CHAT;
  let running: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<Chat>) => {
    chat = { ...chat, ...next };
    listeners.forEach((l) => l());
  };

  /** Changes the answer that is being written. */
  const write = (change: (m: Message) => Partial<Message>) => set({ messages: chat.messages.with(-1, { ...chat.messages.at(-1)!, ...change(chat.messages.at(-1)!) }) });

  function take(event: AssistantEvent) {
    if (event.type === "text") {
      write((m) => ({ text: m.text + event.text }));
      if (chat.phase !== "writing") set({ phase: "writing" });
    } else if (event.type === "search") set({ phase: "searching" });
    else if (event.type === "route") write((m) => ({ routes: [...m.routes, event.route] }));
    else {
      write(() => ({ state: event.state }));
      set({ left: event.left, phase: "idle" });
    }
  }

  /** Hands over whole lines as they arrive. A letter is never cut in two, because a line end is never part of one. */
  async function read(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let rest = new Uint8Array(0);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      const all = new Uint8Array(rest.length + value.length);
      all.set(rest);
      all.set(value, rest.length);
      const end = all.lastIndexOf(NEW_LINE) + 1;
      rest = all.slice(end);
      if (end && !signal.aborted) readLines(decoder.decode(all.subarray(0, end)))[0].forEach(take);
    }
  }

  return {
    get: () => chat,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    async open(owner: string) {
      if (chat.owner !== owner) {
        running?.abort();
        set({ ...NO_CHAT, owner });
      }
      const res = await request().catch(() => null);
      if (!res?.ok) return;
      const { left, pro } = (await res.json()) as { left: number; pro: boolean };
      if (chat.owner === owner) set({ left, pro });
    },
    /** Returns false when the question did not get through; the page then puts it back into the field. */
    async ask(text: string, locale: string, about?: string): Promise<boolean> {
      if (chat.phase !== "idle" || !text.trim()) return false;
      const before = chat.messages;
      const asked: Message[] = [...before, { role: "user", text: text.trim(), routes: [] }];
      set({ messages: [...asked, { role: "assistant", text: "", routes: [] }], phase: "thinking", error: null });
      const stop = (running = new AbortController());
      const undo = (error: ChatError) => {
        set({ messages: before, phase: "idle", error });
        return false;
      };
      try {
        const res = await request({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale, about, turns: asked.filter((m) => m.text).map(({ role, text }) => ({ role, text })) }),
          signal: stop.signal,
        });
        if (!res.ok || !res.body) {
          const { error } = (await res.json().catch(() => ({}))) as { error?: string };
          if (error === "question_limit") set({ left: 0 });
          return undo(error === "session" || error === "question_limit" || error === "busy" ? error : "off");
        }
        await read(res.body, stop.signal);
        if (!stop.signal.aborted && chat.phase !== "idle") throw new Error("The answer has no end");
      } catch {
        if (stop.signal.aborted) return true; // stop() has already tidied up
        if (!chat.messages.at(-1)?.text) return undo("network");
        write(() => ({ state: "failed" }));
        set({ phase: "idle" });
      }
      return true;
    },
    stop() {
      if (chat.phase === "idle") return;
      running?.abort();
      const { text, routes } = chat.messages.at(-1)!;
      if (text || routes.length) write(() => ({ state: "stopped" }));
      else set({ messages: chat.messages.slice(0, -1) });
      set({ phase: "idle", left: chat.left === null ? null : Math.max(0, chat.left - 1) });
    },
    clear() {
      running?.abort();
      set({ messages: [], phase: "idle", error: null });
    },
  };
}
