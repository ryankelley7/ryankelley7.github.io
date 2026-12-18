// Starts the Google Chrome that is already installed on this machine. Nothing is downloaded.
// Set CHROME_PATH to use a different Chrome or Chromium binary.
import puppeteer, { type Browser } from 'puppeteer-core';

// GitHub's Linux runners do not allow Chrome's sandbox. Every page the checks load is local.
export const chromeFlags = process.env.CI ? ['--no-sandbox'] : [];

export async function launchChrome(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  try {
    return await puppeteer.launch({
      ...(executablePath ? { executablePath } : { channel: 'chrome' }),
      args: chromeFlags,
    });
  } catch (error) {
    throw new Error(
      'Could not start Google Chrome, which the browser tests and Lighthouse need. ' +
        'Install Chrome, or set CHROME_PATH to a Chrome or Chromium binary.',
      { cause: error },
    );
  }
}
