"use client";
import { useRouter } from "@/i18n/navigation";
import { useAccount } from "./account";

/** For buttons that need an account: a visitor goes to the login page first and comes back to the same place. */
export function useMember(): { known: boolean; member: boolean; ask(then: () => void): void } {
  const account = useAccount();
  const router = useRouter();
  return {
    known: account !== undefined,
    member: Boolean(account),
    ask: (then) => (account ? then() : router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)),
  };
}
