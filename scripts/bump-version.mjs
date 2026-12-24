import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PKG_PATH = path.join(ROOT, 'package.json');
const STATE_PATH = path.join(ROOT, 'version.json');
const WATCH_DIRS = ['src'];
const WATCH_FILES = ['index.html', 'server.ts', 'vite.config.ts'];
const IGNORED_NAMES = new Set(['node_modules', 'dist', 'build', '.git', '.DS_Store']);

function collectFiles(relPath, out) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return;
  const stat = fs.statSync(fullPath);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(fullPath).sort()) {
      if (IGNORED_NAMES.has(entry) || entry.endsWith('.log')) continue;
      collectFiles(path.posix.join(relPath, entry), out);
    }
  } else if (stat.isFile()) {
    out.push(relPath);
  }
}

function snapshotSources() {
  const files = [];
  for (const dir of WATCH_DIRS) collectFiles(dir, files);
  for (const file of WATCH_FILES) collectFiles(file, files);
  files.sort();

  const fileHashes = {};
  const combined = crypto.createHash('sha256');
  for (const rel of files) {
    const content = fs.readFileSync(path.join(ROOT, rel));
    fileHashes[rel] = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
    combined.update(rel);
    combined.update('\0');
    combined.update(content);
    combined.update('\0');
  }
  return {
    sourceHash: combined.digest('hex').slice(0, 16),
    fileHashes,
  };
}

function getBrasiliaTimestamp() {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('day')}/${pick('month')}/${pick('year')} ${pick('hour')}:${pick('minute')}`;
}

function classifyChange(prevHashes, nextHashes) {
  const added = [];
  const removed = [];
  const modified = [];

  for (const [file, hash] of Object.entries(nextHashes)) {
    if (!(file in prevHashes)) added.push(file);
    else if (prevHashes[file] !== hash) modified.push(file);
  }
  for (const file of Object.keys(prevHashes)) {
    if (!(file in nextHashes)) removed.push(file);
  }

  const totalChanged = added.length + removed.length + modified.length;
  if (totalChanged === 0) {
    return { level: 'none', totalChanged, added, removed, modified };
  }

  const changedSet = new Set([...added, ...removed, ...modified]);
  const isPage = (f) => f.startsWith('src/pages/');
  const isFeatureFile = (f) =>
    f.startsWith('src/pages/') ||
    f.startsWith('src/components/') ||
    f.startsWith('src/services/') ||
    f.startsWith('src/contexts/');

  const addedPages = added.filter(isPage).length;
  const removedPages = removed.filter(isPage).length;
  const addedFeatureFiles = added.filter(isFeatureFile).length;
  const coreRewrite = changedSet.has('src/App.tsx') && changedSet.has('server.ts') && totalChanged >= 6;

  // Grande (major): >= 15 arquivos alterados, >= 4 páginas criadas/removidas ou mudança estrutural de núcleo
  if (totalChanged >= 15 || addedPages + removedPages >= 4 || coreRewrite) {
    return { level: 'major', totalChanged, added, removed, modified };
  }

  // Média (minor): novos módulos/componentes/serviços ou >= 4 arquivos alterados
  if (addedFeatureFiles >= 1 || totalChanged >= 4) {
    return { level: 'minor', totalChanged, added, removed, modified };
  }

  // Pequena (patch): ajustes e correções pontuais (1 a 3 arquivos existentes)
  return { level: 'patch', totalChanged, added, removed, modified };
}

function bumpVersion(version, level) {
  const match = String(version || '').trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return '2.0.1';
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
  return `${major}.${minor}.${patch}`;
}

function readJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

const pkg = readJson(PKG_PATH);
if (!pkg) {
  console.error('[version] package.json not found');
  process.exit(1);
}

const currentVersion =
  typeof pkg.version === 'string' && /^\d+\.\d+\.\d+$/.test(pkg.version.trim())
    ? pkg.version.trim()
    : '2.0.1';

const state = readJson(STATE_PATH);
const { sourceHash, fileHashes } = snapshotSources();
const updatedAt = getBrasiliaTimestamp();

const writeState = (version, lastBump = state?.lastBump || null) => {
  fs.writeFileSync(
    STATE_PATH,
    `${JSON.stringify({ version, sourceHash, updatedAt, lastBump, fileHashes }, null, 2)}\n`,
    'utf-8'
  );
};

if (!state || !state.sourceHash) {
  writeState(currentVersion, null);
  console.log(`[version] baseline initialized at V${currentVersion}`);
} else if (!state.fileHashes) {
  // Seamless upgrade from single-hash version.json without false bump
  writeState(currentVersion, state.lastBump || null);
  console.log(`[version] file-level tracking enabled at V${currentVersion}`);
} else if (state.sourceHash !== sourceHash) {
  const diff = classifyChange(state.fileHashes, fileHashes);
  if (diff.level === 'none') {
    writeState(currentVersion, state.lastBump || null);
    console.log(`[version] unchanged at V${currentVersion}`);
  } else {
    const nextVersion = pkg.version !== state.version ? currentVersion : bumpVersion(currentVersion, diff.level);
    pkg.version = nextVersion;
    fs.writeFileSync(PKG_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8');
    writeState(nextVersion, {
      level: diff.level,
      filesChanged: diff.totalChanged,
      at: updatedAt,
    });
    console.log(`[version] V${currentVersion} -> V${nextVersion} (${diff.level}, ${diff.totalChanged} file(s))`);
  }
} else if (state.version !== currentVersion) {
  writeState(currentVersion, state.lastBump || null);
  console.log(`[version] synced to V${currentVersion}`);
} else {
  console.log(`[version] unchanged at V${currentVersion}`);
}
