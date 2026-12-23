// What the page needs from sign-in. src/firebase.ts is the real one, and tests bring their own.

export interface Person {
  uid: string;
  /** The name on the Google account, or an empty string. */
  name: string;
  email: string;
}

export interface SignIn {
  /** Who is signed in. */
  readonly person: Person | null;
  /** Calls back whenever someone signs in or out, in another tab too. */
  onChange(listener: () => void): void;
  /** Opens Google's window. Call it straight from a tap, or a phone blocks the window. On the emulators there is no window, and `email` says who signs in. */
  signIn(email?: string): Promise<void>;
  signOut(): Promise<void>;
  /** A token that proves to the API who is asking. Rejects with a SignInError. */
  token(): Promise<string>;
}

export type SignInProblem = "expired" | "offline" | "blocked" | "closed" | "failed";

export class SignInError extends Error {
  constructor(
    readonly problem: SignInProblem,
    options?: ErrorOptions,
  ) {
    super(problem, options);
  }
}
