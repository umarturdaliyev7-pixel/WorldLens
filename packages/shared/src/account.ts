import type { SupabaseClient, User } from "@supabase/supabase-js";

export type Role = "USER" | "SUPPORT" | "MODERATOR" | "CONTENT_MANAGER" | "ADMIN" | "SUPER_ADMIN";

/** What the page shows. Rights are never decided from this: the database checks every request itself. */
export interface Account {
  id: string;
  email: string;
  name: string;
  /** Path of their photo in the "avatars" bucket */
  avatar: string | null;
  roles: Role[];
  pro: boolean;
  /** Notifications they have not read */
  unread: number;
}
export type Client = () => Promise<SupabaseClient>;

export const isStaff = (a: Pick<Account, "roles">) => a.roles.some((r) => r !== "USER");

/** Follows who is signed in. undefined = not known yet, null = signed out */
export function createAccount(client: Client) {
  let account: Account | null | undefined;
  let connected = false;
  const listeners = new Set<() => void>();
  const watchers = new Set<(a: Account) => void>();

  function publish(next: Account | null) {
    account = next;
    listeners.forEach((l) => l());
  }

  async function load(user: User | null) {
    if (!user) return publish(null);
    const email = user.email ?? "";
    const base: Account = { id: user.id, email, name: user.user_metadata.display_name || email.split("@")[0], avatar: null, roles: [], pro: false, unread: 0 };
    if (account?.id !== user.id) publish(base);
    const { data } = await (await client()).rpc("my_access");
    if (!data) return; // offline, or the database is not set up yet
    const next = { ...base, ...(data as Partial<Account>) };
    publish(next);
    watchers.forEach((w) => w(next));
  }

  return {
    get: () => account,
    publish,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** Starts following the session. */
    async connect() {
      if (connected) return;
      connected = true;
      try {
        // Supabase holds a lock while it calls back, so other requests must start after it returns.
        (await client()).auth.onAuthStateChange((_event, session) => void setTimeout(() => load(session?.user ?? null)));
      } catch {
        connected = false;
      }
    },
    /** Reads the name, roles and plan again after they changed. */
    async refresh() {
      const { data } = await (await client()).auth.getSession();
      await load(data.session?.user ?? null);
    },
    /** After the notifications were read */
    clearUnread: () => account?.unread && publish({ ...account, unread: 0 }),
    /** Runs when the signed-in account is known with its rights. */
    watch(watch: (a: Account) => void) {
      watchers.add(watch);
      if (account?.roles.length) watch(account);
      return () => void watchers.delete(watch);
    },
  };
}
