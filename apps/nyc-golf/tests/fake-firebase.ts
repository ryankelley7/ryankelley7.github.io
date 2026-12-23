// Takes the place of src/auth/firebase.ts in friends.test.ts, so the Friends section can be opened in
// Chrome without the emulators. "?as=" in the address says who is signed in.
import type { Backend } from "../src/backend";
import { COURSES } from "../src/courses";
import { FakeBackend, FakeServer } from "../src/fake-backend";

export function createFirebaseBackend(): Promise<Backend> {
  const server = new FakeServer();
  const everyCourse = Object.fromEntries(
    COURSES.map(({ id }) => [id, { played: true, rounds: [{ id: `${id}-1`, date: "2026-10-01", score: 101, notes: "W".repeat(60) }] }]),
  );
  server.addMember("al", "Al");
  // The widest name there can be, with nowhere to wrap.
  server.addMember("wide", "W".repeat(30), everyCourse);
  server.addMember("sam", "Sam", { "bethpage-black": { played: true } });
  const backend = new FakeBackend(server);
  const uid = new URLSearchParams(window.location.search).get("as");
  if (uid) backend.person = { uid, displayName: "", email: `${"long-address-".repeat(4)}${uid}@example.test` };
  return Promise.resolve(backend);
}
