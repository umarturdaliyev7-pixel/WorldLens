import { createChat } from "@worldlens/shared/assistant/chat";
import { fetch } from "expo/fetch";
import { useSyncExternalStore } from "react";
import { SITE } from "./config";
import { supabase } from "./supabase";

// The fetch of React Native waits for the whole answer. This one hands it over piece by piece.
const chat = createChat(async (init) => {
  const { data } = await (await supabase()).auth.getSession();
  const session = data.session && { Authorization: `Bearer ${data.session.access_token}` };
  return (await fetch(`${SITE}/api/assistant`, { ...init, headers: { ...init?.headers, ...session } })) as unknown as Response;
});

export const useChat = () => useSyncExternalStore(chat.subscribe, chat.get, chat.get);
export const { open: openChat, ask: askAssistant, stop: stopAssistant, clear: clearChat } = chat;
