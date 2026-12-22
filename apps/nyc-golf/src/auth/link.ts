// Sign-in links: the address one was sent to, and the page address it opens.

/** Holds the address a sign-in link was sent to until sign-in finishes, so opening it here needs no typing. */
export const EMAIL_KEY = "nyc-golf-email-v1";

// What Firebase adds to the page address when a link is opened.
const LINK_PARAMS = ["apiKey", "oobCode", "mode", "lang", "continueUrl", "tenantId"];

/** The page address without the parts a sign-in link added. */
export function withoutLink(address: string): string {
  const url = new URL(address);
  for (const name of LINK_PARAMS) url.searchParams.delete(name);
  return url.href;
}

/** Whether the page was opened from a sign-in link. Firebase decides whether the link is any good. */
export function hasLink(address: string): boolean {
  const { searchParams } = new URL(address);
  return searchParams.get("mode") === "signIn" && searchParams.has("oobCode");
}

/** Where a sign-in link opens: the page as it is served now, on whatever host that is. */
export function pageAddress(address: string): string {
  const url = new URL(address);
  return url.origin + url.pathname;
}

export interface SavedEmail {
  get(): string;
  set(email: string): void;
  clear(): void;
}

/** Without storage, the app asks for the address again when the link is opened. */
export function savedEmail(storage: () => Storage): SavedEmail {
  const attempt = <T>(work: () => T, otherwise: T): T => {
    try {
      return work();
    } catch {
      return otherwise;
    }
  };
  return {
    get: () => attempt(() => storage().getItem(EMAIL_KEY) ?? "", ""),
    set: (email) => attempt(() => storage().setItem(EMAIL_KEY, email), undefined),
    clear: () => attempt(() => storage().removeItem(EMAIL_KEY), undefined),
  };
}
