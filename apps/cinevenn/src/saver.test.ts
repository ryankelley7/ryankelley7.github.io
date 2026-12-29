import { afterEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiError, PATIENCE } from "./api";
import { LONGEST, Saver } from "./saver";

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

it("reads what depends on the marks after those on their way, and again when another comes in between", async () => {
  const { api, asked } = slowApi();
  const saver = new Saver(api);
  const requests = () => asked.map(({ request }) => request);
  void saver.set(1, "want");
  const lists = saver.read(() => api("GET", "/marks"));
  await tick();
  expect(requests()).toEqual(["PUT /marks/1 want"]);
  asked[0]?.answer({ before: null });
  await tick();
  expect(requests()).toEqual(["PUT /marks/1 want", "GET /marks"]);
  // This one is saved before the answer comes, and the next one is still on its way by then.
  void saver.set(2, "want");
  asked[2]?.answer({ before: null });
  await tick();
  asked[1]?.answer("without 2");
  await tick();
  expect(requests().slice(2)).toEqual(["PUT /marks/2 want", "GET /marks"]);
  void saver.set(3, "want");
  asked[3]?.answer("without 3");
  await tick();
  expect(requests().slice(4)).toEqual(["PUT /marks/3 want"]);
  asked[4]?.answer({ before: null });
  await tick();
  asked[5]?.answer("with all");
  await expect(lists).resolves.toBe("with all");
  expect(asked).toHaveLength(6);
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

describe("E1: on a slow connection", () => {
  afterEach(() => void vi.useRealTimers());

  /** A saver whose first requests get no answer in time, as many as this says. What it sends is in `sent`. */
  function slowSaver(silent: number) {
    vi.useFakeTimers();
    const sent: string[] = [];
    const api = (async (method: string, path: string) => {
      sent.push(`${method} ${path}`);
      if (sent.length > silent) return { before: null };
      await new Promise((resolve) => setTimeout(resolve, PATIENCE));
      throw new ApiError("unreachable");
    }) as Api;
    const saver = new Saver(api);
    const told: boolean[] = [];
    saver.onSlow = (slow) => told.push(slow);
    return { saver, sent, told };
  }

  it("sends a mark again until it is saved, then those behind it, and says so meanwhile", async () => {
    const { saver, sent, told } = slowSaver(2);
    const unclear = vi.fn();
    const first = saver.run(() => saver.send(1, "want", unclear));
    const second = saver.set(2, null);
    await vi.advanceTimersByTimeAsync(PATIENCE);
    expect(told).toEqual([true]);
    await vi.advanceTimersByTimeAsync(2 * PATIENCE);
    await expect(Promise.all([first, second])).resolves.toEqual([null, null]);
    expect(sent).toEqual(["PUT /marks/1", "PUT /marks/1", "PUT /marks/1", "DELETE /marks/2"]);
    expect(unclear).toHaveBeenCalledTimes(2);
    expect(told).toEqual([true, false]);
  });

  it("gives up within a minute, also on those behind it", async () => {
    const { saver, sent, told } = slowSaver(Infinity);
    const all = Promise.allSettled([saver.set(1, "want"), saver.set(2, "want")]);
    await vi.advanceTimersByTimeAsync(LONGEST - PATIENCE);
    expect(told).toEqual([true]);
    await vi.advanceTimersByTimeAsync(PATIENCE);
    for (const { status } of await all) expect(status).toBe("rejected");
    expect(new Set(sent)).toEqual(new Set(["PUT /marks/1"]));
    expect(told).toEqual([true, false]);
  });

  it("gives up after the try under way when a list waits for the marks", async () => {
    const { saver, sent } = slowSaver(2);
    const mark = saver.set(1, "want").catch(() => "failed");
    await vi.advanceTimersByTimeAsync(PATIENCE + 5_000);
    const list = saver.read(async () => "list");
    await vi.advanceTimersByTimeAsync(PATIENCE);
    await expect(mark).resolves.toBe("failed");
    await expect(list).resolves.toBe("list");
    expect(sent).toHaveLength(2);
    // Later marks are sent again as before.
    void saver.set(2, "want");
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(3);
  });

  it("says so until the marks behind it are saved too", async () => {
    const { saver, told } = slowSaver(1);
    const first = saver.set(1, "want");
    const second = saver.run(async () => {
      expect(told).toEqual([true]);
      return saver.send(2, "want");
    }, true);
    await vi.advanceTimersByTimeAsync(2 * PATIENCE);
    await Promise.all([first, second]);
    expect(told).toEqual([true, false]);
  });

  it("gives up after the first try when something else waits behind it", async () => {
    const { saver, sent } = slowSaver(2);
    const all = Promise.allSettled([saver.set(1, "want"), saver.run(async () => "a friend request")]);
    await vi.advanceTimersByTimeAsync(PATIENCE);
    for (const { status } of await all) expect(status).toBe("rejected");
    expect(sent).toHaveLength(1);
  });

  it("goes on when somebody only wants to know that it is over", async () => {
    const { saver, sent } = slowSaver(2);
    const all = Promise.all([saver.set(1, "want"), saver.idle(true)]);
    await vi.advanceTimersByTimeAsync(3 * PATIENCE);
    await expect(all).resolves.toEqual([null, undefined]);
    expect(sent).toHaveLength(3);
  });

  it("doesn't send a mark again when the connection failed at once", async () => {
    vi.useFakeTimers();
    const api = vi.fn(() => Promise.reject(new ApiError("unreachable")));
    const saver = new Saver(api as Api);
    await expect(saver.set(1, "want")).rejects.toMatchObject({ code: "unreachable" });
    await vi.advanceTimersByTimeAsync(LONGEST);
    expect(api).toHaveBeenCalledOnce();
  });
});
