import { expect, it } from "vitest";
import { type Api, ApiError } from "./api";
import { Saver } from "./saver";

/** An API that answers each request only when told to. */
function slowApi() {
  const asked: { request: string; answer: (body?: unknown) => void; fail: (code: string) => void }[] = [];
  const api: Api = (method, path, body) =>
    new Promise((resolve, reject) => {
      const mark = (body as { mark?: string } | undefined)?.mark;
      asked.push({ request: [method, path, mark].filter(Boolean).join(" "), answer: resolve as (body?: unknown) => void, fail: (code) => reject(new ApiError(code)) });
    });
  return { api, asked };
}
const tick = () => new Promise((resolve) => setTimeout(resolve));

it("E10: sends one mark at a time, in the order they were made", async () => {
  const { api, asked } = slowApi();
  const saver = new Saver(api);
  const first = saver.set(1, "want");
  const second = saver.set(1, null);
  await tick();
  expect(asked.map(({ request }) => request)).toEqual(["PUT /marks/1 want"]);
  asked[0]?.answer({ before: "seen" });
  await expect(first).resolves.toBe("seen");
  await tick();
  expect(asked.map(({ request }) => request)).toEqual(["PUT /marks/1 want", "DELETE /marks/1"]);
  asked[1]?.answer();
  await expect(second).resolves.toBeNull();
});

it("E1: fails the marks behind one that got no answer, because each would wait for its own", async () => {
  const { api, asked } = slowApi();
  const saver = new Saver(api);
  const all = [saver.set(1, "want"), saver.set(2, "want"), saver.set(3, "want")];
  asked[0]?.fail("unreachable");
  for (const { status } of await Promise.allSettled(all)) expect(status).toBe("rejected");
  expect(asked).toHaveLength(1);
});

it("goes on after a mark that the API refused", async () => {
  const { api, asked } = slowApi();
  const saver = new Saver(api);
  const refused = saver.set(1, "want");
  const next = saver.set(2, "no");
  asked[0]?.fail("not-found");
  await expect(refused).rejects.toMatchObject({ code: "not-found" });
  await tick();
  asked[1]?.answer({ before: null });
  await expect(next).resolves.toBeNull();
});

it("says when everything before it has been answered, also when that failed", async () => {
  const { api, asked } = slowApi();
  const saver = new Saver(api);
  saver.set(1, "want").catch(() => undefined);
  let idle = false;
  const waited = saver.idle().then(() => (idle = true));
  await tick();
  expect(idle).toBe(false);
  asked[0]?.fail("unreachable");
  await waited;
});
