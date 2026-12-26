import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignoredDirs = new Set(['node_modules', '.git', 'test-results', 'playwright-report', 'blob-report']);

async function walk(dir, results = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (ignoredDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, results);
    else results.push(full);
  }
  return results;
}

function relative(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function importSpecifiers(source) {
  const clean = stripComments(source);
  const specs = new Set();
  const patterns = [
    /(?:^|\n)\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(clean)) !== null) specs.add(match[1]);
  }
  return [...specs];
}

const allowedBareRuntime = new Set();
const allowedBareTests = new Set(['@playwright/test', 'fake-indexeddb']);

const allFiles = await walk(root);
const scriptFiles = allFiles.filter((file) => /\.(?:js|mjs)$/.test(file));
const runtimeScripts = scriptFiles
  .map(relative)
  .filter((file) => file.startsWith('js/') || file === 'sw.js');

const failures = [];
let syntaxChecked = 0;
let importsChecked = 0;

for (const file of scriptFiles) {
  const rel = relative(file);
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  syntaxChecked += 1;
  if (result.status !== 0) {
    failures.push(`[syntax] ${rel}\n${(result.stderr || result.stdout || '').trim()}`);
    continue;
  }

  const source = await readFile(file, 'utf8');
  const isBrowserRuntime = rel.startsWith('js/') || rel === 'sw.js';
  const isTest = rel.startsWith('tests/');
  const isConfig = rel === 'playwright.config.js';
  for (const spec of importSpecifiers(source)) {
    importsChecked += 1;
    if (spec.startsWith('.') || spec.startsWith('/')) {
      const base = spec.startsWith('/') ? path.join(root, spec) : path.resolve(path.dirname(file), spec);
      if (!existsSync(base)) {
        failures.push(`[import] ${rel}: missing local target "${spec}"`);
      }
      continue;
    }
    if (isBrowserRuntime && !allowedBareRuntime.has(spec)) {
      failures.push(`[import] ${rel}: runtime code must not use bare specifier "${spec}"`);
      continue;
    }
    if ((isTest || isConfig) && (spec.startsWith('node:') || allowedBareTests.has(spec))) continue;
    if (isTest || isConfig) failures.push(`[import] ${rel}: unexpected bare specifier "${spec}"`);
  }
}

// Runtime modules may only reference files that exist; verify the HTML entry points too.
const htmlFiles = ['index.html', 'offline.html'];
for (const htmlFile of htmlFiles) {
  const html = await readFile(path.join(root, htmlFile), 'utf8');
  const refs = new Set();
  for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]+)"/g)) {
    const target = match[1];
    if (['/settings', '/privacy'].includes(target)) continue;
    if (target === '/') continue;
    refs.add(target);
  }
  for (const target of refs) {
    importsChecked += 1;
    if (!existsSync(path.join(root, target.replace(/^\//, '')))) {
      failures.push(`[html] ${htmlFile}: missing local reference "${target}"`);
    }
  }
}

console.log(`Syntax-checked ${syntaxChecked} JavaScript files.`);
console.log(`Verified ${importsChecked} local imports and HTML asset references.`);
console.log(`Runtime modules: ${runtimeScripts.length}.`);

if (failures.length > 0) {
  console.error(`\nCheck failed with ${failures.length} problem${failures.length === 1 ? '' : 's'}:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('Check passed.');
}
