import "shared/base.css";
import "shared/controls.css";
import "./colors.css";
import "./styles.css";
import "./swipe.css";
import "./welcome.css";
import { startApp } from "./app";
import { setupFor } from "./config";

const main = document.querySelector("main");
if (main) {
  startApp(main, {
    setup: setupFor(__EMULATORS__, import.meta.env),
    loadSignIn: async (setup) => (await import("./firebase")).createSignIn(setup),
    fetch: (...request) => fetch(...request),
    reload: () => location.reload(),
  });
}
