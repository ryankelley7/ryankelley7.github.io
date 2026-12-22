import "shared/base.css";
import "shared/controls.css";
import "./colors.css";
import "./styles.css";
import { mountApp } from "./app";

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
  mountApp(root, {
    storage: () => window.localStorage,
    now: () => new Date(),
    confirm: (message) => window.confirm(message),
    alert: (message) => window.alert(message),
    download: downloadText,
    wide: window.matchMedia("(min-width: 640px)"),
  });
}
