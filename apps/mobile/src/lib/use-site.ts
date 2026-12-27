import { SITE } from "./config";
import { useLoaded } from "./use-loaded";

/** What the website can do at the moment. It depends on the keys its owner has put in. */
interface Site {
  roads: boolean;
  assistant: boolean;
}
let asked: Promise<Site> | undefined;
const ask = () =>
  (asked ??= fetch(`${SITE}/api/app`).then(
    (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json() as Promise<Site>;
    },
  ).catch((e) => {
    asked = undefined; // the next page that needs it asks again
    throw e;
  }));

/** undefined until the website has answered */
export const useSite = (): Site | undefined => useLoaded("site", ask).data;
