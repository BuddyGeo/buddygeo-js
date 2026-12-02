import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// Compile ESM + .d.ts with TypeScript compiler (works standalone or inside monorepo)
const localTsc = resolve(root, 'node_modules/.bin/tsc');
const monorepoTsc = resolve(root, '../../node_modules/.bin/tsc');
const tscBin = existsSync(localTsc)
  ? localTsc
  : existsSync(monorepoTsc)
    ? monorepoTsc
    : 'tsc';
execFileSync(tscBin, ['-p', resolve(root, 'tsconfig.json')], { stdio: 'inherit' });
copyFileSync(resolve(dist, 'index.js'), resolve(dist, 'index.mjs'));

// Emit CommonJS build alongside ESM
execFileSync(
  tscBin,
  [
    resolve(root, 'src/index.ts'),
    '--ignoreConfig',
    '--target',
    'ES2022',
    '--module',
    'CommonJS',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--outDir',
    resolve(dist, 'cjs-tmp'),
  ],
  { stdio: 'inherit' },
);
const cjsContent = readFileSync(resolve(dist, 'cjs-tmp/index.js'), 'utf8');
writeFileSync(resolve(dist, 'index.cjs'), cjsContent, 'utf8');
rmSync(resolve(dist, 'cjs-tmp'), { recursive: true, force: true });
rmSync(resolve(dist, 'index.js'), { force: true });

console.log('Built @buddygeo/sdk -> dist/index.mjs, dist/index.cjs, dist/index.d.ts');
