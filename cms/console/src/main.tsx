import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { configured } from "./env";
import { FullScreenMessage } from "@pm/ui";

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.MODE === "demo") {
  void import("./demo").then(() => import("./App")).then(({ App, start }) => { start(); root.render(<StrictMode><App /></StrictMode>); });
} else if (!configured) {
  root.render(<FullScreenMessage icon="settings" title="Console not configured">Copy console/.env.example to console/.env and fill in the pm-licensing settings (see docs/CMS.md).</FullScreenMessage>);
} else {
  void import("./App").then(({ App, start }) => { start(); root.render(<StrictMode><App /></StrictMode>); });
}
