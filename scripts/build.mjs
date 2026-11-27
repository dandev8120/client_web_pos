import { build as buildClient, loadEnv } from 'vite';
import { build as buildServer } from 'esbuild';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientEnvironment = loadEnv('production', root, 'VITE_');
const runtimeEnvironmentKeys = [
  'VITE_POS_CENTER_API_URL', 'VITE_API_POS_HOST', 'VITE_API_BASE_URL',
  'VITE_AUTH_SERVICE_API_URL', 'VITE_CATALOG_SERVICE_API_URL',
  'VITE_SAP_GATEWAY_API_URL', 'VITE_SF_API_URL', 'VITE_OIDC_AUTHORITY',
];
await buildClient({ root, configFile: path.join(root, 'vite.config.ts') });

await mkdir(path.join(root, 'views'), { recursive: true });
await writeFile(path.join(root, 'views/runtime-env.json'), JSON.stringify(
  Object.fromEntries(runtimeEnvironmentKeys.map(key => [key, clientEnvironment[key] || ''])),
));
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
