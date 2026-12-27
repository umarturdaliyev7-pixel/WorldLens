import "server-only";

/** Whether the owner of the site has connected the assistant. The key itself never leaves the server. */
export const hasAssistant = Boolean(process.env.ANTHROPIC_API_KEY);
