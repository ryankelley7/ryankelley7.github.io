import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApi, PATIENCE } from "./api";
import { SignInError } from "./signin";

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const SILENCE = "silence";

/** An API that gives these answers, one per request. After them it says nothing at all. */
function apiThat(...answers: (Response | Error | typeof SILENCE)[]) {
  const sent: { url: string; init: RequestInit }[] = [];
  let signedIn = 1;
  const expired = vi.fn<(refused: boolean) => Promise<void>>(async () => void (signedIn += 1));
  const api = createApi({
    base: "http://api.test",
    token: async () => `token-${signedIn}`,
    expired,
    fetch: async (url, init = {}) => {
      sent.push({ url: String(url), init });
      const answer = answers.shift() ?? SILENCE;
      if (answer === SILENCE) return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { api, sent, expired };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("sends the token with every request, and a body as JSON", async () => {
  const { api, sent } = apiThat(json(200, { before: null }));
  await expect(api("PUT", "/marks/7", { mark: "want" })).resolves.toEqual({ before: null });
  expect(sent).toMatchObject([
    { url: "http://api.test/api/marks/7", init: { method: "PUT", body: '{"mark":"want"}', headers: { authorization: "Bearer token-1", "content-type": "application/json" } } },
  ]);
});

it("answers with nothing where the API does", async () => {
  await expect(apiThat(json(204)).api("DELETE", "/marks/7")).resolves.toBeUndefined();
});

it("passes on the API's own reason at once", async () => {
  const { api, sent } = apiThat(json(503, { error: "movie-data" }));
  await expect(api("GET", "/deck")).rejects.toMatchObject({ code: "movie-data" });
  expect(sent).toHaveLength(1);
});

it.each([
  ["can't be reached", new TypeError("Failed to fetch")],
  ["is still starting", new Response("Service Unavailable", { status: 503 })],
  ["answers with something else", new Response("<html></html>")],
])("E3: asks again while the server %s", async (_, first) => {
  const { api, sent } = apiThat(first, json(200, { genres: [] }));
  const answer = api("GET", "/genres");
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(answer).resolves.toEqual({ genres: [] });
  expect(sent).toHaveLength(2);
});

it("E3: gives up 10 seconds after the start, whether the server says nothing or keeps failing", async () => {
  expect(PATIENCE).toBe(10_000);
  for (const answers of [[SILENCE], Array.from({ length: 20 }, () => new TypeError("Failed to fetch"))] as const) {
    const failed = vi.fn();
    apiThat(...answers).api("GET", "/me").catch(failed);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ code: "unreachable" }));
  }
});

it("E1: never sends a change twice by itself, because the first may have arrived", async () => {
  const { api, sent } = apiThat(new TypeError("Failed to fetch"), json(200, { before: null }));
  await expect(api("PUT", "/marks/7", { mark: "want" })).rejects.toMatchObject({ code: "unreachable" });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(sent).toHaveLength(1);
});

it("E9: asks to sign in again when the API refuses the token, then sends the same request with the new one", async () => {
  const { api, sent, expired } = apiThat(json(401, { error: "sign-in" }), json(200, { before: "seen" }));
  await expect(api("PUT", "/marks/7", { mark: "want" })).resolves.toEqual({ before: "seen" });
  expect(expired.mock.calls).toEqual([[true]]);
  expect(sent.map(({ init }) => (init.headers as Record<string, string>).authorization)).toEqual(["Bearer token-1", "Bearer token-2"]);
  expect(sent[1]?.init.body).toBe(sent[0]?.init.body);
});

it("E9: asks nobody again when the refusal comes after they have signed in again", async () => {
  const expired = vi.fn<(refused: boolean) => Promise<void>>(async () => undefined);
  let signedIn = 1;
  const used: string[] = [];
  const fetch = async (_: unknown, init: RequestInit = {}) => {
    const { authorization = "" } = init.headers as Record<string, string>;
    used.push(authorization);
    if (authorization !== "Bearer token-1") return json(200, { before: null });
    signedIn = 2;
    return json(401, { error: "sign-in" });
  };
  const api = createApi({ base: "", token: async () => `token-${signedIn}`, expired, fetch });
  await expect(api("PUT", "/marks/7", { mark: "want" })).resolves.toEqual({ before: null });
  expect(used).toEqual(["Bearer token-1", "Bearer token-2"]);
  expect(expired).not.toHaveBeenCalled();
});

it("E9: does the same when Firebase has no token to give", async () => {
  const token = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new SignInError("expired")).mockResolvedValue("new");
  const expired = vi.fn<(refused: boolean) => Promise<void>>(async () => undefined);
  const api = createApi({ base: "", token, expired, fetch: async () => json(200, { genres: [] }) });
  await expect(api("GET", "/genres")).resolves.toEqual({ genres: [] });
  expect(expired.mock.calls).toEqual([[false]]);
});

it("E9: doesn't take Firebase's own error for a refusal by the API", async () => {
  const token = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new SignInError("expired", { cause: new Error("auth/user-token-expired") })).mockResolvedValue("new");
  const expired = vi.fn<(refused: boolean) => Promise<void>>(async () => undefined);
  const api = createApi({ base: "", token, expired, fetch: async () => json(200, { genres: [] }) });
  await expect(api("GET", "/genres")).resolves.toEqual({ genres: [] });
  expect(expired.mock.calls).toEqual([[false]]);
});

it("sends nothing more once somebody else has signed in", async () => {
  const fetch = vi.fn(async () => json(401, { error: "sign-in" }));
  const api = createApi({ base: "", token: async () => "old", expired: () => Promise.reject(new SignInError("failed")), fetch });
  await expect(api("PUT", "/marks/7", { mark: "want" })).rejects.toBeInstanceOf(SignInError);
  expect(fetch).toHaveBeenCalledOnce();
});
