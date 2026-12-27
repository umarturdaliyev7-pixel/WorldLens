import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { track } from "../monitor";
import type { Place } from "../types";
import type { Emit, Turn } from "./protocol";
import { INSTRUCTIONS, opening } from "./prompt";
import { runTool, TOOLS } from "./tools";

/** Claude answers. The key stays on the server: a browser or a phone only ever talks to /api/assistant. */
const MODEL = "claude-opus-5-6";
/** How often the assistant may look things up before it has to answer */
const ROUNDS = 6;

type Block = Anthropic.Beta.BetaContentBlock;
let client: Anthropic | undefined;

/** When a second model took over an answer halfway, what the first one had begun is left out. */
function lasting(content: Block[]): Block[] {
  const over = content.findLastIndex((b) => b.type === "fallback");
  return content.filter((b, i) => i >= over || !["thinking", "redacted_thinking", "tool_use"].includes(b.type));
}

export interface Question {
  turns: Turn[];
  locale: string;
  about?: string;
  places: Place[];
  emit: Emit;
  signal: AbortSignal;
}

/** Answers the last message of a conversation piece by piece. Returns whether it is complete; throws when the service fails. */
export async function answer({ turns, locale, about, places, emit, signal }: Question): Promise<"done" | "cut" | "refused"> {
  client ??= new Anthropic({ timeout: 60000, maxRetries: 1 });
  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((t, i) => ({ role: t.role, content: i ? t.text : `${opening(locale, about)}\n\n${t.text}` }));
  let written = false;
  let again = true;

  for (let round = 1; round <= ROUNDS; round++) {
    let begun = false;
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 8000,
        output_config: { effort: "low" },
        cache_control: { type: "ephemeral" },
        system: INSTRUCTIONS,
        tools: TOOLS,
        ...(round === ROUNDS && { tool_choice: { type: "none" as const } }),
        messages,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal },
    );
    stream.on("text", (text) => {
      if (!begun && written) emit({ type: "text", text: "\n\n" });
      begun = written = true;
      emit({ type: "text", text });
    });
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await track("ai", () => stream.finalMessage(), ({ usage: u }) => [u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), u.output_tokens]);
    } catch (e) {
      // A dropped connection or an unreadable tool call is worth one more try, unless the visitor has already seen a part.
      if (signal.aborted || begun || !again || e instanceof Anthropic.APIError) throw e;
      again = false;
      round--;
      continue;
    }

    if (message.stop_reason === "refusal") return "refused";
    if (message.stop_reason === "max_tokens") return "cut";
    if (message.stop_reason !== "tool_use") return "done";

    const content = lasting(message.content);
    messages.push({ role: "assistant", content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const call of content) {
      if (call.type !== "tool_use") continue;
      if (call.name === "find_places") emit({ type: "search" });
      const outcome = runTool(call.name, call.input, places);
      if (outcome.route) emit({ type: "route", route: outcome.route });
      results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.text, ...(outcome.failed && { is_error: true }) });
    }
    messages.push({ role: "user", content: results });
  }
  return "cut";
}
