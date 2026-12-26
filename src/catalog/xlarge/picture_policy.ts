import type { ResolvedXlargeOptions } from "./context";

/** Apply the host policy to a URL already checked by sanitizeMediaUrl. */
export function approvedPicture(
  url: string | undefined,
  allow: ResolvedXlargeOptions["allowRemoteImage"],
  source: "direct" | "attachment",
): string | undefined {
  if (url === undefined || !/^https?:/i.test(url)) return url;
  // Without a policy, only the host's own attachment resolver can opt in.
  if (allow === undefined) return source === "attachment" ? url : undefined;
  try {
    const parsed = new URL(url);
    const sourceUrl = parsed.href;
    return allow(parsed) === true ? sourceUrl : undefined;
  } catch {
    return undefined;
  }
}
