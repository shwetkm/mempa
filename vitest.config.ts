import { defineConfig } from 'vitest/config';

// Logic only, so nothing from the site's own build is needed here.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node' } });
