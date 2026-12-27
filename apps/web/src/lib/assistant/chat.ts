"use client";
import { createChat, NO_CHAT } from "@worldlens/shared/assistant/chat";
import { useSyncExternalStore } from "react";

export type { Message } from "@worldlens/shared/assistant/chat";

const chat = createChat((init) => fetch("/api/assistant", init));
/** The conversation lives as long as the tab: visiting the globe and coming back keeps it. */
export const useChat = () => useSyncExternalStore(chat.subscribe, chat.get, () => NO_CHAT);
export const openChat = chat.open;
export const askAssistant = chat.ask;
export const stopAssistant = chat.stop;
export const clearChat = chat.clear;
