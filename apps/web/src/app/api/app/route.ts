import { hasAssistant } from "@/lib/assistant/available";
import { hasRoads } from "@/lib/roads";

/** What this site can do, for the phone app. It depends on which services the owner has connected. */
export function GET() {
  return Response.json({ assistant: hasAssistant, roads: hasRoads }, { headers: { "Cache-Control": "public, max-age=300" } });
}
