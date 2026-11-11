import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/pages/error/ErrorPages.tsx', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'transform',
  plugins: [{ name: 'mock-view-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /^(react(?:\/jsx-runtime)?|antd|react-router-dom|react-i18next)$|services\/accessControlService$/ }, args => ({ path: args.path, namespace: 'mock' }));
    plugin.onLoad({ filter: /.*/, namespace: 'mock' }, args => {
      let contents;
      if (args.path === 'react/jsx-runtime') contents = 'export const jsx=()=>null,jsxs=()=>null;';
      else if (args.path === 'react') contents = 'export default {createElement:()=>null}; export const useEffect=fn=>globalThis.effects.push(fn);';
      else if (args.path === 'react-router-dom') contents = 'export const useNavigate=()=>globalThis.navigate; export const useSearchParams=()=>[globalThis.params];';
      else if (args.path === 'react-i18next') contents = 'export const useTranslation=()=>({t:(_key,fallback)=>fallback});';
      else if (args.path === 'antd') contents = 'export const Button="button",Result="result",Layout="layout";';
      else contents = 'export const accessControlService={resolveRouteAccess:(...args)=>globalThis.resolve(...args)};';
      return { contents };
    });
  } }],
});

function fixture() {
  const navigations = [], checks = [];
  const context = { module: { exports: {} }, URL, effects: [], params: new URLSearchParams(),
    navigate: (...args) => navigations.push(args), access: 'forbidden',
    resolve: (...args) => { checks.push(args); return context.access; } };
  vm.runInNewContext(bundle.outputFiles[0].text, context);
  return {
    context, navigations, checks,
    mount(url, recovery, roles = []) {
      context.params = new URLSearchParams({ returnUrl: url });
      context.module.exports.Error403({ recovery, userRoles: roles });
      for (const effect of context.effects.splice(0)) effect();
    },
  };
}
const verified = identityKey => ({ identityKey, attemptedUrls: new Set() });

test('403 waits for successful authorization instead of using stale cached grants', () => {
  const f = fixture(); f.context.access = 'allowed';
  f.mount('/sales/orders', undefined);
  assert.equal(f.checks.length, 0);
  assert.equal(f.navigations.length, 0);
});

test('an ungranted or disabled destination stays on 403 without retries', () => {
  const f = fixture(); const recovery = verified('a');
  f.mount('/sales/orders', recovery);
  f.context.access = 'notFound'; f.mount('/sales/orders', recovery);
  assert.equal(f.navigations.length, 0);
  assert.equal(recovery.attemptedUrls.size, 0);
});

test('a newly authorized account returns automatically with query and hash preserved', () => {
  const f = fixture(); f.mount('/sales/orders?page=2#receipt', verified('a'));
  f.context.access = 'allowed';
  f.mount('/sales/orders?page=2#receipt', verified('b'), ['sales']);
  assert.equal(f.navigations[0][0], '/sales/orders?page=2#receipt');
  assert.equal(f.navigations[0][1].replace, true);
  assert.equal(f.checks.at(-1)[0], '/sales/orders');
  assert.deepEqual(f.checks.at(-1)[1], ['sales']);
});

test('a deeper page guard cannot create an automatic 403 navigation loop', () => {
  const f = fixture(); f.context.access = 'allowed'; const recovery = verified('a');
  f.mount('/sales/orders', recovery);
  f.mount('/sales/orders', recovery);
  assert.equal(f.navigations.length, 1);
  f.mount('/sales/orders', verified('a'));
  assert.equal(f.navigations.length, 2);
});

test('missing, external, authentication and error return targets are not followed', () => {
  const f = fixture(); f.context.access = 'allowed';
  for (const url of ['', 'https://example.test', '//example.test', '/\\example.test', '/login', '/error/403#again', '/403?returnUrl=/sales/orders']) {
    f.mount(url, verified('a'));
  }
  assert.equal(f.navigations.length, 0);
  assert.equal(f.checks.length, 0);
});
