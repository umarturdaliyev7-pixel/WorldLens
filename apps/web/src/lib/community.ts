"use client";
import { createCommunity, REVIEWS_PAGE, type PlaceReviews } from "@worldlens/shared/community";
import { SUPABASE_KEY, SUPABASE_URL } from "./supabase/config";
import { supabase } from "./supabase/browser";

export { CATEGORIES_OF, REVIEWS_PAGE, type PlaceReviews, type ReportType } from "@worldlens/shared/community";

const community = createCommunity(supabase);
export const { saveReview, deleteReview, sendReport } = community;

/** null when the place or the reviews are not in the database */
export async function loadReviews(place: string, member: boolean, offset = 0): Promise<PlaceReviews | null> {
  if (member) return community.loadReviews(place, offset);
  // Visitors need no more than one request, so the Supabase library is not loaded for them.
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/place_reviews`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_place: place, p_limit: REVIEWS_PAGE, p_offset: offset }) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
  return res.json();
}
