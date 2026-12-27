import type { Client } from "./account";

export interface Review {
  id: string;
  name: string;
  avatar: string | null;
  rating: number;
  body: string | null;
  at: string;
}
export interface PlaceReviews {
  average: number;
  count: number;
  /** How many gave 1, 2, 3, 4 and 5 stars */
  stars: number[];
  mine: { id: string; rating: number; body: string | null; at: string; hidden: boolean } | null;
  items: Review[];
}
export const REVIEWS_PAGE = 5;

export type ReportType = "review" | "destination" | "list";
export const CATEGORIES_OF = {
  review: ["spam", "offensive", "wrong", "copyright", "other"],
  destination: ["wrong", "copyright", "offensive", "other"],
  list: ["spam", "offensive", "copyright", "other"],
} as const satisfies Record<ReportType, readonly string[]>;

/** Message key (report.errors.*) */
function problem(e: { message?: string; code?: string }): string {
  const text = e.message ?? "";
  if (text.includes("too_many")) return "tooMany";
  if (text.includes("not_found")) return "gone";
  if (/forbidden|permission denied|row-level|JWT/.test(text)) return "session";
  return /fetch|network|load failed/i.test(text) ? "network" : "unknown";
}

/** Reviews of places, and reports to the moderators. */
export function createCommunity(client: Client) {
  /** null when it worked, otherwise the key of the message */
  async function ask(work: (c: Awaited<ReturnType<Client>>) => PromiseLike<{ error: { message: string } | null }>): Promise<string | null> {
    try {
      const { error } = await work(await client());
      return error && problem(error);
    } catch (e) {
      return problem(e as Error);
    }
  }
  return {
    /** null when the place or the reviews are not in the database */
    async loadReviews(place: string, offset = 0): Promise<PlaceReviews | null> {
      const { data, error } = await (await client()).rpc("place_reviews", { p_place: place, p_limit: REVIEWS_PAGE, p_offset: offset });
      if (error && error.code !== "PGRST202") throw error;
      return data as PlaceReviews | null;
    },
    saveReview: (place: string, rating: number, body: string) => ask((c) => c.rpc("save_review", { p_place: place, p_rating: rating, p_body: body })),
    deleteReview: (id: string) => ask((c) => c.from("reviews").delete().eq("id", id)),
    sendReport: (type: ReportType, target: string, category: string, note: string) => ask((c) => c.rpc("report", { p_type: type, p_target: target, p_category: category, p_note: note })),
  };
}
