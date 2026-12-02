import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./styles/index.css";
import { configured } from "./env";
import { FullScreenMessage, Toaster } from "@pm/ui";

const root = createRoot(document.getElementById("root")!);

if (import.meta.env.MODE === "demo") {
  void Promise.all([import("./app/router"), import("./demo")]).then(([{ router }, { startDemo }]) => {
    startDemo();
    root.render(<StrictMode><RouterProvider router={router} /><Toaster /></StrictMode>);
  });
} else if (!configured) {
  root.render(<FullScreenMessage icon="settings" title="App not configured">Copy app/.env.example to app/.env and fill in the Firebase settings (see docs/CMS.md).</FullScreenMessage>);
} else {
  // Firebase is imported only when configured, so a missing .env shows the message above instead of crashing.
  void Promise.all([import("./app/router"), import("./stores/session")]).then(([{ router }, { startSession }]) => {
    startSession();
    root.render(<StrictMode><RouterProvider router={router} /><Toaster /></StrictMode>);
  });
}
