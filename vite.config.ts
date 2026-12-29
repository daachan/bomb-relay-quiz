// Vite の設定
// questions/ の問題セットを読めるようにするプラグインを含む
// - 開発サーバー：api/sets.json・api/credits.json・questions/ をその場で返す
// - 開発サーバー：間違えた問題の記録（api/records）を records/【セット名】.txt に読み書きする
// - ビルド：同じものを dist/ に書き出す（GitHub Pages などに置くだけで動く）

import fs from 'node:fs';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vite';
import { addPlay, formatRecords, isPlayRecord, isRecordId, parseRecords } from './src/shared/record.ts';

const QUESTIONS_DIR = path.resolve(import.meta.dirname, 'questions');

/** 間違えた問題の記録を置く場所。環境変数 RECORDS_DIR で変えられる（動作確認で本物の記録を汚さないため） */
const RECORDS_DIR = path.resolve(import.meta.dirname, process.env.RECORDS_DIR ?? 'records');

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

/** 公開するときのパス（GitHub Pages ではリポジトリ名）。環境変数 BASE_PATH で変える */
const BASE = process.env.BASE_PATH ?? '/';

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

/** 画像の出典（各問題セットの CREDITS.md） */
interface RawCredit {
  id: string;
  title: string;
  markdown: string;
}

function readCredits(): RawCredit[] {
  return readSets().flatMap((set) => {
    const file = path.join(QUESTIONS_DIR, set.id, 'CREDITS.md');
    if (!fs.existsSync(file)) return [];
    const title = set.text?.match(/^タイトル[:：]\s*(.+)$/m)?.[1].trim() ?? set.id;
    return [{ id: set.id, title, markdown: fs.readFileSync(file, 'utf-8') }];
  });
}

/** すべての記録（セットの名前 → テキスト） */
function readRecords(): Record<string, string> {
  if (!fs.existsSync(RECORDS_DIR)) return {};
  const names = fs.readdirSync(RECORDS_DIR).filter((f) => f.endsWith('.txt') && isRecordId(f.slice(0, -4)));
  return Object.fromEntries(names.map((f) => [f.slice(0, -4), fs.readFileSync(path.join(RECORDS_DIR, f), 'utf-8')]));
}

/** 1 回ぶんの記録を足して書き出し、書いたテキストを返す */
function writeRecord(body: string): string | null {
  const { id, title, play } = JSON.parse(body) as { id: unknown; title: unknown; play: unknown };
  if (!isRecordId(id) || typeof title !== 'string' || title.length > 100 || !isPlayRecord(play)) return null;
  const file = path.join(RECORDS_DIR, `${id}.txt`);
  const before = fs.existsSync(file) ? parseRecords(fs.readFileSync(file, 'utf-8')) : [];
  const text = formatRecords(title, addPlay(before, play));
  fs.mkdirSync(RECORDS_DIR, { recursive: true });
  // 書いている途中で止まっても、前の記録がこわれないように、別の名前で書いてから置きかえる
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
  return text;
}

/** GET api/records：すべての記録 ／ POST api/records：1 回ぶんを足す */
const recordsMiddleware: Connect.NextHandleFunction = (req, res, next) => {
  const url = (req.url ?? '').split('?')[0];
  if (url !== '/api/records' && url !== `${BASE}api/records`) return next();
  const reply = (status: number, data: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  if (req.method === 'GET') return reply(200, readRecords());
  // ほかのサイトのページから書きこまれないように、JSON だけを受ける
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return reply(405, {});
  const chunks: Buffer[] = [];
  let size = 0;
  req.on('data', (c: Buffer) => {
    size += c.length;
    if (size <= 200_000) chunks.push(c);
  });
  req.on('end', () => {
    try {
      const text = size <= 200_000 ? writeRecord(Buffer.concat(chunks).toString('utf-8')) : null;
      if (text === null) reply(400, {});
      else reply(200, { text });
    } catch (e) {
      console.error('記録を書けませんでした', e);
      reply(500, {});
    }
  });
};

const questionsMiddleware: Connect.NextHandleFunction = (req, res, next) => {
  let url = decodeURIComponent((req.url ?? '').split('?')[0]);
  if (BASE !== '/' && url.startsWith(BASE)) url = '/' + url.slice(BASE.length);

  // GET /api/sets.json：問題セットの一覧と中身 ／ GET /api/credits.json：画像の出典
  const api: Record<string, () => unknown> = { '/api/sets.json': readSets, '/api/credits.json': readCredits };
  if (api[url]) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(api[url]()));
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
      server.middlewares.use(recordsMiddleware);
      server.middlewares.use(questionsMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(recordsMiddleware);
    },
    // ビルドのとき：同じ中身をファイルとして書き出す
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'api/sets.json', source: JSON.stringify(readSets()) });
      this.emitFile({ type: 'asset', fileName: 'api/credits.json', source: JSON.stringify(readCredits()) });
      for (const set of readSets()) {
        for (const rel of set.files) {
          if (!MIME[path.extname(rel).toLowerCase()] && !rel.endsWith('.md')) continue; // 画像・テキスト以外（.py など）は出さない
          this.emitFile({
            type: 'asset',
            fileName: `questions/${set.id}/${rel}`,
            source: fs.readFileSync(path.join(QUESTIONS_DIR, set.id, rel)),
          });
        }
      }
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [questionsPlugin()],
  build: {
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, 'index.html'),
        quiz: path.resolve(import.meta.dirname, 'quiz.html'),
        bomb: path.resolve(import.meta.dirname, 'bomb.html'),
        credits: path.resolve(import.meta.dirname, 'credits.html'),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0]);
