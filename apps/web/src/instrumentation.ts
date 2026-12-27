import type { Instrumentation } from "next";

/** Every error of a page or a route that was not handled */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("./lib/monitor");
  recordError("server", error instanceof Error ? error.message : String(error), context.routePath);
};
