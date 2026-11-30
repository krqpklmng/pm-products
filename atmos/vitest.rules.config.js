// Firestore rules tests; needs the emulator (npm run test:rules starts it)
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { root: __dirname, include: ['tests/rules/*.test.js'], testTimeout: 20000, fileParallelism: false } });
