import { defineConfig } from "vitest/config";

// Runs inside `firebase emulators:exec` (see the root test:rules script).
export default defineConfig({ test: { include: ["firebase/pos/tests/**/*.test.ts"], environment: "node", testTimeout: 15000, hookTimeout: 30000, fileParallelism: false } });
