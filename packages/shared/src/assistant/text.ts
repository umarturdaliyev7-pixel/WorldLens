/** The little formatting the assistant uses, read into plain data. Nothing it writes is ever treated as HTML. */
export interface Piece {
  text: string;
  strong?: true;
  /** Id of a place in the catalogue */
  place?: string;
}
export type Block = { kind: "heading" | "paragraph"; pieces: Piece[] } | { kind: "list"; ordered: boolean; items: Piece[][] };

const LINK = /\[([^\]]+)\]\(([^)]*)\)/g;

function pieces(line: string): Piece[] {
  const result: Piece[] = [];
  line.split("**").forEach((part, i) => {
    const strong = i % 2 ? { strong: true as const } : {};
    const add = (text: string, place?: string) => text && result.push({ text, ...strong, ...(place && { place }) });
    let from = 0;
    for (const m of part.matchAll(LINK)) {
      add(part.slice(from, m.index));
      add(m[1], /^place:([\w-]+)$/.exec(m[2])?.[1]); // any other address is dropped, its words stay
      from = m.index + m[0].length;
    }
    add(part.slice(from));
  });
  return result;
}

/** writing: the end is still on its way, so a half-written link is shown as its words */
export function readText(text: string, writing = false): Block[] {
  const whole = writing ? text.replace(/\[([^\]]*)(\](\([^)]*)?)?$/, "$1").replace(/\*+$/, "") : text;
  const blocks: Block[] = [];
  let open = false; // whether the next line may go on with the last block
  for (const raw of whole.split("\n")) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const item = /^(?:[-*•]|(\d{1,2})[.)])\s+(.*)$/.exec(line);
    const last = blocks.at(-1);
    if (heading) blocks.push({ kind: "heading", pieces: pieces(heading[1].replaceAll("**", "")) });
    else if (item) {
      const ordered = Boolean(item[1]);
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(pieces(item[2]));
      else blocks.push({ kind: "list", ordered, items: [pieces(item[2])] });
    } else if (open && last?.kind === "paragraph") last.pieces.push({ text: " " }, ...pieces(line));
    else blocks.push({ kind: "paragraph", pieces: pieces(line) });
    open = !heading;
  }
  return blocks;
}

/** Ids of the places an answer links to, each once, in order. */
export const placesIn = (text: string) => [...new Set([...text.matchAll(/\]\(place:([\w-]+)\)/g)].map((m) => m[1]))];
