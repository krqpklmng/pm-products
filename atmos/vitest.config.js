// Unit tests only (no emulator). Rules tests: npm run test:rules
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { root: __dirname, include: ['tests/*.test.js'] } });
