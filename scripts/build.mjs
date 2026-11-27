import { build as buildClient } from 'vite';
import { build as buildServer } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
await buildClient({ root, configFile: path.join(root, 'vite.config.ts') });

await mkdir(path.join(root, 'views'), { recursive: true });
await Promise.all(['index.html', 'vat.html'].map(async file => {
  const generatedHtml = path.join(root, 'public', file);
  await copyFile(generatedHtml, path.join(root, 'views', file));
  await rm(generatedHtml);
}));

await buildServer({
  absWorkingDir: root,
  entryPoints: ['server.ts'],
  outfile: 'build/server.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  sourcemap: true,
});
