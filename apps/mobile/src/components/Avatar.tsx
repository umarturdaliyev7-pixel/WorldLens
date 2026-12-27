import { Image } from "expo-image";
import { View } from "react-native";
import type { Account } from "@/lib/account";
import { SUPABASE_URL } from "@/lib/config";
import { useColors } from "@/lib/theme";
import { T } from "./ui";

/** The member's photo, or the first letter of their name */
export function Avatar({ account, size = 32 }: { account: Pick<Account, "name" | "avatar">; size?: number }) {
  const c = useColors();
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (account.avatar) return <Image source={`${SUPABASE_URL}/storage/v1/object/public/avatars/${account.avatar}`} accessible={false} contentFit="cover" style={[round, { backgroundColor: c.chip }]} />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[round, { backgroundColor: c.good, alignItems: "center", justifyContent: "center" }]}>
      <T weight={600} style={{ color: c.dark ? "#04231a" : "#fff", fontSize: size * 0.42, lineHeight: size * 0.6 }}>
        {([...account.name][0] ?? "").toUpperCase()}
      </T>
    </View>
  );
}
