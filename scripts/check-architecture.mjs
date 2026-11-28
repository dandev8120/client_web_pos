import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = new Map();
const imports = new Map();
const errors = [];
const normalize = value => value.replaceAll('\\', '/');

function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'generated') collect(filename);
    } else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
      files.set(normalize(path.relative(root, filename)), fs.readFileSync(filename, 'utf8'));
    }
  }
}

function resolveImport(from, specifier) {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return null;
  const base = specifier.startsWith('@/')
    ? path.resolve(root, 'src', specifier.slice(2))
    : path.resolve(root, path.dirname(from), specifier);
  const candidates = [base, ...['.ts', '.tsx', '.js', '.mjs', '.css', '.json'].map(extension => base + extension),
    ...['index.ts', 'index.tsx'].map(filename => path.join(base, filename))];
  if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
  const resolved = candidates.find(filename => fs.existsSync(filename) && fs.statSync(filename).isFile());
  return resolved ? normalize(path.relative(root, resolved)) : null;
}

function checkBoundary(from, to, specifier) {
  const isDomain = from.includes('/domain/');
  const isApplication = from.includes('/application/');
  if ((isDomain || isApplication) && /^(react(?:\/|$)|react-dom|antd|axios|react-router)/.test(specifier)) {
    errors.push(`${from}: business code imports UI/transport package ${specifier}`);
  }
  if (!to) return;
  if (from.startsWith('src/shared/') && /^src\/(app|modules)\//.test(to)) {
    errors.push(`${from}: shared imports application feature ${to}`);
  }
  if ((isDomain || isApplication) && (/\/(presentation|infrastructure)\//.test(to) || to.startsWith('src/app/'))) {
    errors.push(`${from}: business code imports outer layer ${to}`);
  }
  if ((isDomain || isApplication) && /^src\/shared\/(http|browser|auth|security)\//.test(to)) {
    errors.push(`${from}: business code imports browser/transport infrastructure ${to}`);
  }
  if (from.includes('/infrastructure/') && (/\/presentation\//.test(to) || to.startsWith('src/app/'))) {
    errors.push(`${from}: infrastructure imports UI ${to}`);
  }
  if (from.includes('/presentation/') && to.includes('/infrastructure/api/')) {
    errors.push(`${from}: UI calls transport adapter directly ${to}`);
  }
  if (from.includes('/presentation/') && /^src\/shared\/http\/(apiClient|httpClient)\.ts$/.test(to)) {
    errors.push(`${from}: UI calls shared transport directly ${to}`);
  }
  if ((from.startsWith('server/') || from === 'app.ts' || from === 'server.ts')
    && /^src\/(app|modules|shared\/(ui|browser|auth|security))\//.test(to)) {
    errors.push(`${from}: Node host imports browser application code ${to}`);
  }
  if (from.startsWith('src/vat-invoice-portal/') && to.startsWith('src/')
    && !/^src\/(vat-invoice-portal|shared\/(contracts|lib|styles))\//.test(to)) {
    errors.push(`${from}: public VAT imports admin/browser infrastructure ${to}`);
  }
}

function readImports(from, source) {
  const edges = new Set();
  const ast = parse(source, { sourceType: 'unambiguous', plugins: ['typescript', 'jsx', 'decorators-legacy'] });
  const record = node => {
    if (node?.type !== 'StringLiteral') return;
    const to = resolveImport(from, node.value);
    if (!to && (node.value.startsWith('.') || node.value.startsWith('@/'))) {
      errors.push(`${from}:${node.loc.start.line}: unresolved import ${node.value}`);
    }
    checkBoundary(from, to, node.value);
    if (to && files.has(to)) edges.add(to);
  };
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)) record(node.source);
    if (node.type === 'ImportExpression') record(node.source);
    if (node.type === 'TSImportType') record(node.argument);
    if (node.type === 'CallExpression' && (node.callee.type === 'Import'
      || node.callee.type === 'Identifier' && node.callee.name === 'require')) record(node.arguments[0]);
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'comments', 'tokens'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  };
  visit(ast);
  return edges;
}

collect(path.join(root, 'src'));
collect(path.join(root, 'server'));
collect(path.join(root, 'scripts'));
for (const filename of ['app.ts', 'server.ts', 'vite.config.ts']) {
  files.set(filename, fs.readFileSync(path.join(root, filename), 'utf8'));
}
for (const [file, source] of files) imports.set(file, readImports(file, source));

const visited = new Set();
const visiting = new Set();
function checkCycles(file, chain) {
  if (visiting.has(file)) {
    errors.push(`Static import cycle: ${[...chain.slice(chain.indexOf(file)), file].join(' -> ')}`);
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  for (const dependency of imports.get(file) || []) checkCycles(dependency, [...chain, file]);
  visiting.delete(file);
  visited.add(file);
}
for (const file of files.keys()) checkCycles(file, []);

if (errors.length) {
  console.error([...new Set(errors)].join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Architecture PASS: ${files.size} source files; no forbidden layer imports or static cycles.`);
}
