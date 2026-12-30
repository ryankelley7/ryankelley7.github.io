// What the page needs from sign-in. src/firebase.ts is the real one, and tests bring their own.

export interface Person {
  uid: string;
  /** The name on the Google account, or an empty string for someone who has only used links by email. */
  name: string;
  email: string;
  /** Firebase knew the account already when a link on this page signed them in. */
  old?: boolean;
}

export interface SignIn {
  /** Who is signed in, with an email address that is verified. */
  readonly person: Person | null;
  /** Calls back whenever someone signs in or out, in another tab too. */
  onChange(listener: () => void): void;
  /** Opens Google's window. Call it straight from a tap, or a phone blocks the window. On the emulators there is no window, and `email` says who signs in. */
  signIn(email?: string): Promise<void>;
  /** Signs in once more with what Google's window gave last, without opening it. That works once after each time, and only while the same person is signed in. Until it is over `onChange` tells nothing. Says whether to look at `person` anew: it did, or somebody has signed out or another person in meanwhile, here or in another tab. */
  again(): Promise<boolean>;
  /** Sends a sign-in link to this email address, which leads back to `back`. */
  sendLink(email: string, back: string): Promise<void>;
  /** Signs in with a link that the page was opened with. `email` has to be the address it was sent to. */
  openLink(email: string, link: string): Promise<void>;
  signOut(): Promise<void>;
  /** A token that proves to the API who is asking. Rejects with a SignInError. */
  token(): Promise<string>;
}

export type SignInProblem =
  | "expired"
  | "offline"
  /** Google's window could not open, or closed before the end. */
  | "blocked"
  | "closed"
  /** Google is refused for this address, or doesn't verify it. It signs in by email. */
  | "use-link"
  /** This is no email address. */
  | "address"
  /** Firebase sends no more emails for now. */
  | "limit"
  /** Links by email are switched off in the Firebase project. */
  | "off"
  /** The link was sent to another address. */
  | "other-address"
  /** The link has expired, was used already, is incomplete or isn't the newest one. */
  | "dead-link"
  | "failed";

export class SignInError extends Error {
  constructor(
    readonly problem: SignInProblem,
    options?: ErrorOptions,
  ) {
    super(problem, options);
  }
}
