/** Smart-diff rule tables. Pure data; see Specs/smart-diff.md for precedence. */

/** Non-boilerplate changes above this many lines suggest splitting the PR. */
export const SPLIT_THRESHOLD_LINES = 400;
/** Split name for files at the repository root. */
export const ROOT_SPLIT_NAME = 'root';

export const LOCKFILE_BASENAMES: ReadonlySet<string> = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'bun.lockb',
  'go.sum',
  'cargo.lock',
  'poetry.lock',
  'gemfile.lock',
  'composer.lock',
]);

export const GENERATED_SEGMENTS: ReadonlySet<string> = new Set([
  'generated',
  '__generated__',
  'dist',
  'build',
  '.next',
]);

export const I18N_SEGMENTS: ReadonlySet<string> = new Set(['messages', 'locales']);

export const DOC_EXTENSIONS: ReadonlySet<string> = new Set(['.md', '.mdx', '.txt']);

export const ASSET_EXTENSIONS: ReadonlySet<string> = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp', '.pdf',
  '.woff', '.woff2', '.ttf', '.eot', '.mp4', '.zip',
]);

export const TEST_SEGMENTS: ReadonlySet<string> = new Set([
  '__tests__', 'test', 'tests', 'e2e', 'fixtures', '__fixtures__', '__mocks__',
]);

export const CONFIG_BASENAMES: ReadonlySet<string> = new Set([
  'package.json', '.editorconfig', '.npmrc', '.nvmrc', '.gitignore', '.env.example',
]);

/** Basename patterns (lowercased) that mark a config file. */
export const CONFIG_BASENAME_PATTERNS: readonly RegExp[] = [
  /^tsconfig.*\.json$/,
  /^.+\.config\.(js|cjs|mjs|ts|json)$/,
  /^\.env\..+$/,
  /^dockerfile.*$/,
  /^docker-compose.*\.ya?ml$/,
  /^\.eslintrc.*$/,
  /^eslint\.config\..+$/,
  /^\.prettierrc.*$/,
  /^.+\.ya?ml$/,
];

export const WIRING_BASENAMES: ReadonlySet<string> = new Set([
  'index.ts', 'index.tsx', 'index.js', 'index.mjs',
  'routes.ts', 'container.ts', 'app.ts', 'server.ts', 'main.ts',
  'providers.tsx', 'page.tsx', 'layout.tsx',
]);
