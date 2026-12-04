// Vite の設定
// questions/ の問題セットを、開発サーバーから読めるようにするプラグインを含む

import fs from 'node:fs';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vite';

const QUESTIONS_DIR = path.resolve(import.meta.dirname, 'questions');

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

/** フォルダの中のファイルを、相対パス（区切りは /）で全部集める */
function listFiles(dir: string, base = ''): string[] {
  const result: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...listFiles(path.join(dir, entry.name), rel));
    else result.push(rel);
  }
  return result;
}

/** 問題セットの一覧 */
interface RawSet {
  id: string;
  text: string | null;
  files: string[];
}

function readSets(): RawSet[] {
  if (!fs.existsSync(QUESTIONS_DIR)) return [];
  return fs
    .readdirSync(QUESTIONS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => {
      const dir = path.join(QUESTIONS_DIR, e.name);
      const txt = path.join(dir, 'questions.txt');
      return {
        id: e.name,
        text: fs.existsSync(txt) ? fs.readFileSync(txt, 'utf-8') : null,
        files: listFiles(dir),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'ja'));
}

const questionsMiddleware: Connect.NextHandleFunction = (req, res, next) => {
  const url = decodeURIComponent((req.url ?? '').split('?')[0]);

  // GET /api/sets：問題セットの一覧と中身
  if (url === '/api/sets') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(readSets()));
    return;
  }

  // GET /questions/...：画像などのファイル
  if (url.startsWith('/questions/')) {
    const file = path.resolve(QUESTIONS_DIR, '.' + url.slice('/questions'.length));
    // questions/ の外を読ませない
    if (!file.startsWith(QUESTIONS_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }
    res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(file).pipe(res);
    return;
  }

  next();
};

function questionsPlugin(): Plugin {
  return {
    name: 'questions',
    configureServer(server) {
      server.middlewares.use(questionsMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(questionsMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [questionsPlugin()],
  build: {
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, 'index.html'),
        quiz: path.resolve(import.meta.dirname, 'quiz.html'),
        bomb: path.resolve(import.meta.dirname, 'bomb.html'),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0]);
