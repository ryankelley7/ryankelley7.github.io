// Chrome for the tests in this folder. The built page holds the live Firebase project's config, so
// this Chrome cannot find any address but this computer's own, and no test can reach that project.
import puppeteer, { type Browser, type Page } from "puppeteer-core";

/** Starts the Google Chrome installed on this machine, or the binary CHROME_PATH names. */
export async function launchChrome(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  // A proxy would look addresses up itself, so none is used.
  const args = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"];
  // GitHub's Linux runners do not allow Chrome's sandbox. The only page loaded is this app's.
  if (process.env.CI) args.push("--no-sandbox");
  try {
    return await puppeteer.launch({ ...(executablePath ? { executablePath } : { channel: "chrome" }), args });
  } catch (error) {
    throw new Error(
      "Could not start Google Chrome, which these tests need. Install Chrome, or set CHROME_PATH to a Chrome or Chromium binary.",
      { cause: error },
    );
  }
}

const outside: { url: string; error?: string }[] = [];

/** Notes everything this page asks another computer for. Call it before the page loads anything. */
export function noteOutsideRequests(page: Page): void {
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (["data:", "blob:"].includes(protocol) || hostname === "127.0.0.1") return;
    const asked: (typeof outside)[number] = { url: request.url() };
    outside.push(asked);
    page.on("requestfailed", (failed) => {
      if (failed === request) asked.error = failed.failure()?.errorText;
    });
  });
}

/** What the pages have asked other computers for since the last call. Each test checks that it is nothing. */
export const takeOutsideRequests = () => outside.splice(0);
