import "shared/base.css";
import "shared/controls.css";
import "./colors.css";
import "./styles.css";
import "./friends.css";
import { mountApp, type AppEnv } from "./app";
import { signInSetup } from "./auth/config";
import { mountGroup } from "./group";

function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const root = document.getElementById("app");
if (root) {
  const env: AppEnv = {
    storage: () => window.localStorage,
    now: () => new Date(),
    confirm: (message) => window.confirm(message),
    alert: (message) => window.alert(message),
    download: downloadText,
    loadDrives: async (zip) => {
      const response = await fetch(`${import.meta.env.BASE_URL}drives/${zip}.json`);
      if (!response.ok) throw new Error(`The drives from ${zip} answered ${response.status}.`);
      return response.json();
    },
    wide: window.matchMedia("(min-width: 768px)"),
  };
  const setup = signInSetup(import.meta.env.MODE, __BUILT__);
  const app = mountApp(root, env, setup !== null);
  // The page is rendered and usable by now. Firebase is most of the app's size, so it loads after that.
  if (setup) {
    mountGroup(app, env, async () => {
      const { createFirebaseBackend } = await import("./auth/firebase");
      return createFirebaseBackend(setup);
    });
  }
}
