// Test support only; the app never imports this file. One FakeServer stands for the live project,
// and each FakeBackend is one browser talking to it. It refuses what firestore.rules refuses, as far
// as the page can tell. The rules themselves are tested on the emulator (src/auth/rules.emulator.test.ts).

import { BackendError, type Account, type AccountContent, type Backend, type FailureCode, type Person } from "./backend";

export class FakeServer {
  /** The invite code, or null before Ryan sets one up. */
  code: string | null = "Birdie-Fescue-41";
  readonly members = new Set<string>();
  readonly records = new Map<string, Account>();
  private clock = 1_000;

  /** Saves a person's document. Its creation time stays the same until it is deleted. */
  save(uid: string, content: AccountContent): void {
    this.clock += 1;
    this.records.set(uid, { ...content, createdAt: this.records.get(uid)?.createdAt ?? this.clock });
  }

  /** Someone who has already joined, with this record. */
  addMember(uid: string, name: string, courses: unknown = {}): void {
    this.members.add(uid);
    this.save(uid, { name, record: JSON.stringify({ version: 1, courses }), deleted: [] });
  }

  /** What Ryan does in the console to remove someone. */
  remove(uid: string): void {
    this.members.delete(uid);
    this.records.delete(uid);
  }

  account(uid: string): Account {
    const account = this.records.get(uid);
    if (!account) throw new Error(`No record for ${uid}`);
    return account;
  }

  courses(uid: string): Record<string, { played: boolean; rounds: { id: string; date: string; score: number | null; notes: string }[] }> {
    return JSON.parse(this.account(uid).record).courses;
  }
}

export class FakeBackend implements Backend {
  person: Person | null = null;
  /** Makes every request fail this way. */
  fail: FailureCode | null = null;
  /** Makes Google sign-in, sending a link or opening one fail this way. */
  failSignIn: FailureCode | null = null;
  /** The next saved change arrives, but its answer does not. */
  loseNextReply = false;
  /** Runs while the next request is on its way, as when something changes in the meantime. */
  during: (() => void | Promise<void>) | null = null;
  /** Runs after the next change to an account is saved, while its answer is on the way back. */
  beforeReply: (() => void) | null = null;
  /** Who Google signs in. */
  googlePerson: Person = { uid: "al", displayName: "Al", email: "al@example.test" };
  readonly sent: { email: string; address: string }[] = [];
  readonly calls: string[] = [];
  private readonly listeners: (() => void)[] = [];
  private readonly server: FakeServer;

  constructor(server: FakeServer) {
    this.server = server;
  }

  private async request(name: string): Promise<void> {
    this.calls.push(name);
    const { during } = this;
    this.during = null;
    await during?.();
    await Promise.resolve();
    if (this.fail) throw new BackendError(this.fail);
  }

  private get isMember(): boolean {
    return this.person !== null && this.server.members.has(this.person.uid);
  }

  /** Changes who is signed in, as signing in or out in this or another tab does. */
  setPerson(person: Person | null): void {
    this.person = person;
    for (const listener of this.listeners) listener();
  }

  onPerson(listener: () => void): void {
    this.listeners.push(listener);
    listener();
  }

  async signInWithGoogle(): Promise<void> {
    this.calls.push("google");
    if (this.failSignIn) throw new BackendError(this.failSignIn);
    this.setPerson(this.googlePerson);
  }

  async sendLink(email: string, address: string): Promise<void> {
    this.calls.push("sendLink");
    if (this.failSignIn) throw new BackendError(this.failSignIn);
    this.sent.push({ email, address });
  }

  isLink(address: string): boolean {
    return new URL(address).searchParams.get("mode") === "signIn";
  }

  /** A link holds the address it was sent to as its code. */
  async signInWithLink(email: string, address: string): Promise<void> {
    this.calls.push("signInWithLink");
    if (this.failSignIn) throw new BackendError(this.failSignIn);
    if (new URL(address).searchParams.get("oobCode") !== email) throw new BackendError("link-other-email");
    this.setPerson({ uid: email.split("@")[0] ?? "", displayName: "", email });
  }

  async signOut(): Promise<void> {
    this.setPerson(null);
  }

  async joined(uid: string): Promise<boolean> {
    await this.request("joined");
    return this.server.members.has(uid);
  }

  async join(uid: string, code: string): Promise<void> {
    await this.request("join");
    const plain = (text: string) => text.trim().toLowerCase();
    if (this.server.code === null || plain(code) !== plain(this.server.code) || this.server.members.has(uid)) {
      throw new BackendError("denied");
    }
    this.server.members.add(uid);
  }

  async group(): Promise<Map<string, Account>> {
    await this.request("group");
    if (!this.isMember) throw new BackendError("denied");
    return new Map(this.server.records);
  }

  async updateAccount(uid: string, change: (account: Account | null) => AccountContent | null): Promise<void> {
    await this.request("updateAccount");
    if (!this.server.members.has(uid)) throw new BackendError("removed");
    if (this.person?.uid !== uid) throw new BackendError("denied");
    const next = change(this.server.records.get(uid) ?? null);
    if (next) {
      if (next.name.length < 1 || next.name.length > 30 || next.record.length > 250_000 || next.deleted.length > 1000) {
        throw new BackendError("denied");
      }
      this.server.save(uid, next);
    }
    const { beforeReply } = this;
    this.beforeReply = null;
    beforeReply?.();
    if (this.loseNextReply) {
      this.loseNextReply = false;
      throw new BackendError("offline");
    }
  }
}
