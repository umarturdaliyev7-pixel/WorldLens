import Constants, { ExecutionEnvironment } from "expo-constants";
import { isDevice } from "expo-device";
import { router } from "expo-router";
import { Platform } from "react-native";
import { isString } from "@worldlens/shared/store";
import { createStore } from "@worldlens/shared/store";
import { keep } from "./keep";
import { supabase } from "./supabase";

const project = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
/** Push messages need the installed app: Expo Go, emulators and browsers cannot receive them. */
export const canPush = Platform.OS !== "web" && isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Boolean(project);

/** The address of this phone while its messages are on */
export const pushToken = createStore<string>(keep, "wl:push", "", isString);

// Loaded only where it works: in Expo Go on Android the package itself complains.
const notifications = () => import("expo-notifications");

/** Opens the list of notifications when one of them is touched. */
export function startPush() {
  if (!canPush) return;
  let live = true;
  let stop: (() => void) | undefined;
  void notifications().then((n) => {
    if (!live) return;
    n.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
    const listener = n.addNotificationResponseReceivedListener(() => router.push("/notifications"));
    if (n.getLastNotificationResponse()) router.push("/notifications");
    stop = () => listener.remove();
  });
  return () => {
    live = false;
    stop?.();
  };
}

export async function turnOnPush(channel: string): Promise<"on" | "blocked" | "failed"> {
  try {
    const n = await notifications();
    // Android asks for permission only after there is a channel.
    if (Platform.OS === "android") await n.setNotificationChannelAsync("default", { name: channel, importance: n.AndroidImportance.DEFAULT });
    const now = await n.getPermissionsAsync();
    const answer = now.granted || !now.canAskAgain ? now : await n.requestPermissionsAsync();
    if (!answer.granted) return "blocked";
    const { data } = await n.getExpoPushTokenAsync({ projectId: project });
    const { error } = await (await supabase()).rpc("save_push_token", { p_token: data });
    if (error) throw error;
    pushToken.set(() => data);
    return "on";
  } catch (e) {
    console.warn("Push messages were not turned on.", (e as Error).message);
    return "failed";
  }
}

/** Also called before logging out: the next person on this phone must not see the news of this account. */
export async function turnOffPush() {
  const token = pushToken.get();
  if (!token) return;
  pushToken.set(() => "");
  await (await supabase()).rpc("forget_push_token", { p_token: token });
}
