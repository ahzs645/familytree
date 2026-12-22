// The two shared kits this app takes as Git submodules, and how its bundlers
// reach them. Both are read from their TypeScript source, so there is nothing
// to build before `npm run dev`, a test or a deploy.
//
// document-kit writes every document (Word, PDF, web page, Excel, slides);
// graph-kit draws every data graph. See docs/kits.md.
import { fileURLToPath } from 'node:url';

const vendor = (path) => fileURLToPath(new URL(`./vendor/${path}`, import.meta.url));

export const KITS = [
  { name: 'document-kit', dir: vendor('document-kit'), probe: 'src/index.ts' },
  { name: 'graph-kit', dir: vendor('graph-kit'), probe: 'src/report.ts' },
];

const documentKit = (path) => vendor(`document-kit/src/${path}`);

/** Module name → source file, as document-kit's own package.json `exports` maps them to its build. */
export const DOCUMENT_KIT_ENTRIES = {
  'document-kit': documentKit('index.ts'),
  'document-kit/docx': documentKit('docx/index.ts'),
  'document-kit/html': documentKit('html/index.ts'),
  'document-kit/guides': documentKit('guides/index.ts'),
  'document-kit/layout': documentKit('layout/index.ts'),
  'document-kit/pdf-preview': documentKit('layout/pdfSource.ts'),
  'document-kit/xlsx': documentKit('xlsx/index.ts'),
};

/** `@ahzs645/graph-kit/report` → vendor/graph-kit/src/report.ts */
export const GRAPH_KIT_SOURCE = vendor('graph-kit/src/');

/** For Vite's `resolve.alias`. */
export const kitAliases = [
  ...Object.entries(DOCUMENT_KIT_ENTRIES).map(([name, replacement]) => ({
    find: new RegExp(`^${name}$`),
    replacement,
  })),
  { find: /^@ahzs645\/graph-kit\/(.+)$/, replacement: `${GRAPH_KIT_SOURCE}$1` },
];
