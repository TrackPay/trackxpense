import { defineConfig } from 'astro/config';
import fs from 'node:fs';

// The legal pages must never go live with an empty blank in them, so a production deploy stops here.
// Preview deploys and local builds still work, and show the blanks highlighted.
const guard = {
  name: 'legal-blanks',
  hooks: {
    'astro:build:start': ({ logger }) => {
      const site = JSON.parse(fs.readFileSync(new URL('./src/site.config.json', import.meta.url), 'utf8'));
      const empty = ['legalName', 'registeredAddress', 'grievanceOfficer', 'effectiveDate', 'city'].filter((k) => !site[k]?.trim());
      if (!empty.length) return;
      const message = `Fill these in src/site.config.json before going live: ${empty.join(', ')}`;
      if (process.env.VERCEL_ENV === 'production') throw new Error(message);
      logger.warn(message);
    },
  },
};

export default defineConfig({
  site: 'https://trackxpense.co.in',
  build: { format: 'file', inlineStylesheets: 'always' },
  trailingSlash: 'ignore',
  integrations: [guard],
  devToolbar: { enabled: false },
  // three.js is one 580 kB file (about 145 kB sent). It is already split out and loads after the words are on screen.
  vite: { build: { chunkSizeWarningLimit: 650 } },
});
