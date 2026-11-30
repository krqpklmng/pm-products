// Builds the scripts that client websites load: dist/sdk/v1 (live) and dist/sdk/demo (sample data).
// Runs after the app build. Keep v1 compatible: client pages we don't control use it.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const modes = process.argv.includes("--demo") ? ["demo"] : ["production", "demo"];
for (const mode of modes) {
  for (const [name, entry] of [["pm-ui", "./ui.tsx"], ["pm-sdk", "./sdk.ts"]]) {
    await build({
      configFile: false, mode, root: at(".."), base: "./", publicDir: false, logLevel: "warn",
      plugins: [react(), tailwindcss()],
      resolve: { alias: [{ find: "@/firebase/init", replacement: at("./init.ts") }, { find: /^\.{1,2}\/(.*\/)?firebase\/init$/, replacement: at("./init.ts") }, { find: /^@\//, replacement: at("../src/") }] },
      build: {
        outDir: at(`../dist/sdk/${mode === "demo" ? "demo" : "v1"}`), emptyOutDir: false, target: "es2020", cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 4000,
        rolldownOptions: { input: at(entry), output: { format: "iife", codeSplitting: false, entryFileNames: `${name}.js`, assetFileNames: (a) => a.names?.some((n) => n.endsWith(".css")) ? `${name}.css` : "assets/[name]-[hash][extname]" } },
      },
    });
  }
}
