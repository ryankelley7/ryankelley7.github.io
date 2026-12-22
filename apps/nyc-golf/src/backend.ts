// What the page needs from sign-in and the shared records. src/auth/firebase.ts is the real one,
// and tests use src/fake-backend.ts. Nothing here or in the code that uses it knows about Firebase.

export interface Person {
  uid: string;
  /** From the person's Google account, or "" when they signed in with an email link. */
  displayName: string;
  email: string;
}

/** A person's document in the group, as saved. All of it is untrusted until it is validated. */
export interface Account {
  name: string;
  /** The same JSON an export holds, as text. */
  record: string;
  /** Ids of deleted rounds, oldest first. */
  deleted: string[];
}

export type FailureCode =
  // Reaching the account
  | "offline" // no answer: no connection, blocked, or timed out
  | "limit" // over a free daily limit
  | "denied" // the access rules refused
  | "removed" // the person is not in the group, or not any more
  // Signing in
  | "address" // this site's address is not set up for signing in
  | "popup-blocked"
  | "popup-closed"
  | "popup-replaced" // the button was pressed again, so the first popup no longer matters
  | "use-link" // this address signs in by email link, and Google was refused
  | "email-limit" // no more sign-in emails today
  | "email-invalid"
  | "too-many" // too many tries in a short time
  | "link-expired"
  | "link-used" // used already, or not complete
  | "link-other-email" // sent to a different address
  | "unknown";

export class BackendError extends Error {
  readonly code: FailureCode;

  constructor(code: FailureCode, options?: ErrorOptions) {
    super(`The sign-in service answered: ${code}`, options);
    this.name = "BackendError";
    this.code = code;
  }
}

/** Every method that returns a promise rejects with a BackendError. */
export interface Backend {
  /** The person signed in now, or null. */
  readonly person: Person | null;
  /** Calls the listener now, and again whenever someone signs in or out, in this tab or another. */
  onPerson(listener: () => void): void;

  /** Opens Google's popup. Call it straight from a tap, or a phone blocks the popup. */
  signInWithGoogle(): Promise<void>;
  /** Emails a link that opens `address` and signs the person in there. */
  sendLink(email: string, address: string): Promise<void>;
  isLink(address: string): boolean;
  signInWithLink(email: string, address: string): Promise<void>;
  signOut(): Promise<void>;

  /** When this person joined the group, in milliseconds, or null if they have not. */
  joined(uid: string): Promise<number | null>;
  /** Joins the group. Rejects with "denied" for a wrong code, and when no code is set up. */
  join(uid: string, code: string): Promise<void>;
  /** Everyone's documents, by account id. */
  group(): Promise<Map<string, Account>>;
  /**
   * Changes the person's own document in one transaction. `change` is given the document, or null if
   * there is none, and when the person joined. It returns the new document, or null to leave it as it
   * is. It runs again, on the newer document, if another device saves in between.
   */
  updateAccount(uid: string, change: (account: Account | null, joined: number) => Account | null): Promise<void>;
}

/** How long to wait for an answer before giving up and saying so, in milliseconds. */
export const TIMEOUT = 20_000;

/** Gives up on an answer that takes too long, as on a weak phone signal. */
export async function answerInTime<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BackendError("offline")), TIMEOUT);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}
