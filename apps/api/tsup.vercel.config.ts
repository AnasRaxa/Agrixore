import { defineConfig } from 'tsup';

// One self-contained file for the Vercel function (scripts/build-vercel.mjs copies it into .vercel/output).
// Everything is bundled, so the function needs no node_modules.
export default defineConfig({
  entry: { index: 'src/vercel.ts' },
  outDir: 'dist-vercel',
  format: ['cjs'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: false,
  splitting: false,
  noExternal: [/.*/],
  // Optional add-ons of the MongoDB driver that the API does not use. The driver loads them only when asked to.
  external: ['kerberos', '@mongodb-js/zstd', 'snappy', 'socks', 'aws4', 'mongodb-client-encryption', 'gcp-metadata', '@aws-sdk/credential-providers'],
});
