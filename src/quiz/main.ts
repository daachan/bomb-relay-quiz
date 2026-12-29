// 問題画面：スタート → 問題選択 → ゲーム → 結果
// ゲームの状態はこの画面が持ち、爆弾画面へ送る

import { openChannel, type Message, type Phase, type Snapshot } from '../shared/channel';
import { Game, holderAt, type AnswerResult } from '../shared/game';
import { parseQuizSet } from '../shared/parser';
import { esc, PLAYERS } from '../shared/players';
import { makeRandomSet, RANDOM_COUNT, RANDOM_ID, randomPool } from '../shared/random';
import { KEEP_PLAYS, recordOf, recordRows, type Mark, type RecordItem } from '../shared/record';
import { sound, unlockAudio } from '../shared/sound';
import { MS_PER_QUESTION, QUIZ_TABS, URGENT_MS, questionCount, type FillQuestion, type QuizSet, type QuizTab } from '../shared/types';
import { downloadRecords, loadRecords, recordsOf, savePlay, type SavedTo } from './records';
import { createSoundPanel } from './sound-panel';

const app = document.getElementById('app')!;

// ---------- 状態 ----------

let phase: Phase = 'title';
let sets: QuizSet[] = [];
let game: Game | null = null;
/** 入力画面で開いている問題番号（null ならカード一覧） */
let openNo: number | null = null;
let countdown = 0;
let showHelp = false;
/** 正解後にカード一覧へ戻るまでの間は入力を受け付けない */
let locked = false;
/** 問題選択画面で開いているタブ（ゲームのあとも同じタブに戻る） */
let tab: QuizTab = QUIZ_TABS[0];
/** タブごとの、一覧をスクロールした位置 */
const scrollTop = new Map<QuizTab, number>();
/** 記録を見ているセットの名前（null なら一覧） */
let recordId: string | null = null;
/** 終わったゲームの記録の保存先（保存中は null） */
let savedTo: SavedTo | null = null;

const send = openChannel(onMessage);

function onMessage(msg: Message): void {
  if (msg.type === 'hello') broadcast();
}

function snapshot(): Snapshot {
  return {
    phase,
    setTitle: game?.set.title ?? '',
    total: game?.total ?? 0,
    solved: game?.solvedCount ?? 0,
    holder: game?.holder ?? 0,
    timeLimitMs: game?.timeLimitMs ?? 0,
    remainingMs: game?.remainingMs ?? 0,
    paused: game?.paused ?? false,
    countdown,
    sentAt: Date.now(),
  };
}

function broadcast(): void {
  send({ type: 'state', state: snapshot() });
}

// ---------- 問題セットの読み込み ----------

interface RawSet {
  id: string;
  text: string | null;
  files: string[];
}

async function loadSets(): Promise<void> {
  const res = await fetch(`${import.meta.env.BASE_URL}api/sets.json`, { cache: 'no-store' });
  const raw = (await res.json()) as RawSet[];
  sets = raw.map((r) => {
    if (r.text === null) {
      return {
        id: r.id,
        title: r.id,
        tab: QUIZ_TABS[0],
        prompt: '',
        format: null,
        questions: [],
        wordGame: null,
        errors: [{ line: 0, message: 'questions.txt がありません' }],
      };
    }
    return parseQuizSet({
      id: r.id,
      text: r.text,
      files: r.files,
      imageUrl: (p) => `${import.meta.env.BASE_URL}questions/${encodeURIComponent(r.id)}/${p.split('/').map(encodeURIComponent).join('/')}`,
    });
  });
}

// ---------- 画面の切り替え ----------

async function goSelect(): Promise<void> {
  rememberScroll();
  // 最後の問題に正解した直後（結果の画面が出る前）にやめたときも、クリアした回として残す
  if (phase === 'playing' && game?.status === 'clear') void saveRecord(game);
  phase = 'select';
  game = null;
  recordId = null;
  openNo = null;
  broadcast();
  app.innerHTML = `<div class="screen center"><p class="muted">問題を読み込んでいます…</p></div>`;
  try {
    await Promise.all([loadSets(), saving.then(loadRecords)]);
  } catch (e) {
    sets = [];
    console.error(e);
  }
  render();
}

function startGame(set: QuizSet): void {
  rememberScroll();
  game = new Game(set);
  savedTo = null;
  openNo = null;
  locked = false;
  phase = 'countdown';
  countdown = 3;
  sound.countdown(false);
  render();
  broadcast();
  const timer = window.setInterval(() => {
    if (phase !== 'countdown') {
      window.clearInterval(timer);
      return;
    }
    countdown -= 1;
    if (countdown > 0) {
      sound.countdown(false);
      render();
      broadcast();
      return;
    }
    window.clearInterval(timer);
    sound.countdown(true);
    phase = 'playing';
    lastFrame = performance.now();
    lastSecond = Math.ceil(game!.remainingMs / 1000);
    render();
    broadcast();
  }, 1000);
}

function finish(): void {
  if (!game) return;
  phase = game.status === 'clear' ? 'clear' : 'gameover';
  openNo = null;
  if (phase === 'clear') sound.clear();
  else sound.explode();
  void saveRecord(game);
  render();
  broadcast();
}

/** 保存中の記録（一覧を読む前に、これが終わるのを待つ） */
let saving: Promise<unknown> = Promise.resolve();

/** 終わったゲームの記録を残し、結果の画面に保存先を出す */
async function saveRecord(done: Game): Promise<void> {
  const save = savePlay(done.set.id, done.set.title, recordOf(done, new Date()));
  saving = save;
  const to = await save;
  if (game !== done) return;
  savedTo = to;
  const el = document.getElementById('save-note');
  if (el) el.textContent = saveNote();
}

function saveNote(): string {
  if (!game || savedTo === null) return '記録しています…';
  if (savedTo === 'file') return `記録しました：records/${game.set.id}.txt`;
  if (savedTo === 'browser') return '記録しました（.txt に書けないため、このブラウザの中に残しています）';
  return '記録を保存できませんでした';
}

function rememberScroll(): void {
  const list = document.querySelector('.set-list');
  if (list) scrollTop.set(tab, list.scrollTop);
}

// ---------- タイマー ----------

let lastFrame = performance.now();
let lastSecond = 0;
let lastBroadcast = 0;

function frame(now: number): void {
  const dt = now - lastFrame;
  lastFrame = now;
  if (phase === 'playing' && game) {
    game.tick(dt);
    const sec = Math.ceil(game.remainingMs / 1000);
    if (sec !== lastSecond && game.active) {
      lastSecond = sec;
      if (sec > 0) sound.tick(sec <= URGENT_MS / 1000);
    }
    updateHud();
    if (game.status === 'gameover') finish();
    if (now - lastBroadcast > 250) {
      lastBroadcast = now;
      broadcast();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- 答えの処理 ----------

function handleResult(result: AnswerResult, panel: HTMLElement | null): void {
  if (!game || result === 'ignored') return;
  if (result === 'correct') {
    const to = game.holder;
    const from = holderAt(game.solvedCount - 1);
    sound.correct();
    flash('ok');
    if (game.status !== 'clear') {
      send({ type: 'pass', from, to });
      if (from === to) window.setTimeout(() => sound.swoosh(), 150);
    }
    broadcast();
    if (game.status === 'clear') {
      locked = true;
      window.setTimeout(finish, 600);
      return;
    }
    if (game.set.format === '言葉あつめ') {
      render();
      return;
    }
    // 少しだけ正解の表示を見せてからカード一覧に戻る
    locked = true;
    panel?.classList.add('correct');
    window.setTimeout(() => {
      locked = false;
      openNo = null;
      render();
    }, 450);
    return;
  }
  // 不正解・すでに答えた言葉
  sound.wrong();
  flash('ng');
  send({ type: 'wrong' });
  if (panel) {
    panel.classList.remove('wrong');
    void panel.offsetWidth; // アニメーションをやり直すため
    panel.classList.add('wrong');
  }
}

function flash(kind: 'ok' | 'ng'): void {
  const el = document.createElement('div');
  el.className = `flash ${kind}`;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 600);
}

// ---------- 描画 ----------

function render(): void {
  // 描き直しても、入力中の文字は消さない
  const prevInput = document.getElementById('answer-input') as HTMLInputElement | null;
  const prevValue = prevInput?.value ?? '';
  const prevKey = `${phase}:${openNo}:${game?.solvedCount}`;
  // 同じ一覧・同じ記録の表を描き直すときは、スクロールの位置を保つ
  const scrollKey = `${phase}:${tab}:${recordId}`;
  const prevTop = document.querySelector('.set-list, .record-wrap')?.scrollTop;
  renderScreen();
  const nextScroll = document.querySelector('.set-list, .record-wrap');
  if (nextScroll && prevTop !== undefined && scrollKey === lastScrollKey) nextScroll.scrollTop = prevTop;
  lastScrollKey = scrollKey;
  const nextInput = document.getElementById('answer-input') as HTMLInputElement | null;
  if (nextInput && prevInput && prevKey === renderKey) nextInput.value = prevValue;
  renderKey = `${phase}:${openNo}:${game?.solvedCount}`;
}

/** 前回描いたときの画面の種類（入力中の文字を残すかどうかの判定に使う） */
let renderKey = '';
/** 前回描いたときの一覧・記録の表の種類（スクロールの位置を残すかどうかの判定に使う） */
let lastScrollKey = '';

function renderScreen(): void {
  switch (phase) {
    case 'title':
      app.innerHTML = `
        <div class="screen center">
          <h1 class="logo">BOMB RELAY QUIZ</h1>
          <p class="muted">5 人で答えて、爆弾をリレーしよう</p>
          <button class="btn" data-action="start">スタート</button>
          <button class="btn btn-sub" data-action="open-bomb">爆弾画面を開く</button>
        </div>`;
      break;
    case 'select':
      if (recordId !== null) {
        app.innerHTML = renderRecords(recordId);
      } else {
        app.innerHTML = renderSelect();
        const list = document.querySelector('.set-list');
        if (list) list.scrollTop = scrollTop.get(tab) ?? 0;
      }
      break;
    case 'countdown':
    case 'playing':
      app.innerHTML = renderGame();
      focusInput();
      break;
    case 'clear':
    case 'gameover':
      app.innerHTML = renderResult();
      break;
  }
  if (game?.paused && phase === 'playing') {
    app.insertAdjacentHTML('beforeend', `<div class="overlay"><div class="paused-label">一時停止中</div></div>`);
  }
  if (phase === 'countdown') {
    app.insertAdjacentHTML('beforeend', `<div class="overlay"><div class="countdown-num" key="${countdown}">${countdown}</div></div>`);
  }
  if (showHelp) app.insertAdjacentHTML('beforeend', renderHelp());
}

function renderSelect(): string {
  const list = sets
    .map((s, i) => {
      if (s.tab !== tab) return '';
      const ok = s.errors.length === 0;
      const count = questionCount(s);
      const meta = ok
        ? `<span class="tag">${esc(s.format ?? '')}</span><span class="tag">${count} 問</span><span class="tag">${(count * MS_PER_QUESTION) / 1000} 秒</span>`
        : `<span class="tag">エラーがあるため選べません</span>`;
      const errors = ok
        ? ''
        : `<ul class="set-errors">${s.errors
            .slice(0, 6)
            .map((e) => `<li>${e.line > 0 ? `${e.line} 行目：` : ''}${esc(e.message)}</li>`)
            .join('')}${s.errors.length > 6 ? `<li>ほか ${s.errors.length - 6} 件</li>` : ''}</ul>`;
      return `
        <div class="set-cell">
        <button class="set-card" data-set="${i}" ${ok ? '' : 'disabled'}>
          <h3>${esc(s.title)}</h3>
          <div class="set-meta">${meta}</div>
          <div class="muted" style="margin-top:10px;font-size:14px">questions/${esc(s.id)}/</div>
          ${errors}
        </button>
        ${renderRecordButton(s.id)}
        </div>`;
    })
    .join('');
  const tabs = QUIZ_TABS.map(
    (t) =>
      `<button class="tab" role="tab" aria-selected="${t === tab}" data-tab="${t}">${t}<span class="tab-count">${sets.filter((s) => s.tab === t).length}</span></button>`,
  ).join('');
  const empty = !sets.some((s) => s.tab === tab);
  return `
    <div class="screen select">
      <div class="select-head">
        <h2>問題を選ぶ</h2>
        <button class="btn btn-sub" data-action="reload">再読み込み</button>
      </div>
      <div class="tabs" role="tablist">${tabs}</div>
      ${tab === 'SPI' ? renderRandomBar() : ''}
      ${empty ? '<p class="muted">このタブに問題セットがありません</p>' : `<div class="set-list">${list}</div>`}
    </div>`;
}

function renderRecordButton(id: string): string {
  const n = recordsOf(id).length;
  return n === 0
    ? '<div class="record-none">記録なし</div>'
    : `<button class="record-btn" data-record="${esc(id)}">間違えた問題の記録（${n} 回分）</button>`;
}

function renderRandomBar(): string {
  const n = randomPool(sets, 'SPI').length;
  return `
    <div class="random-bar">
      <button class="btn" data-action="random" ${n < RANDOM_COUNT ? 'disabled' : ''}>ランダム出題</button>
      <span class="random-note">全 ${n} 項目から ${RANDOM_COUNT} 問を選んで出題</span>
      ${renderRecordButton(RANDOM_ID)}
    </div>`;
}

/** 記録を見るときのセットの名前 */
function recordTitle(id: string): string {
  return id === RANDOM_ID ? '頻出語句 ランダム' : (sets.find((s) => s.id === id)?.title ?? id);
}

/** 間違えた問題の記録（問題 × 回 の表） */
function renderRecords(id: string): string {
  const plays = recordsOf(id);
  // 間違えた回数が多い問題を上に出す（同じなら、答えられなかった回数が多い順）
  const score = (cells: (RecordItem | null)[]) =>
    cells.reduce((n, c) => n + (c?.mark === '×' ? 100 : c?.mark === '－' ? 1 : 0), 0);
  const rows = recordRows(plays)
    .filter((r) => score(r.cells) > 0)
    .sort((a, b) => score(b.cells) - score(a.cells));
  const head = plays
    .map((p) => `<th>${p.round} 回目<span>${esc(p.date.slice(5, 16).replace('-', '/'))}</span><span>${p.clear ? 'クリア' : 'GAME OVER'} ${p.solved}/${p.total}</span></th>`)
    .join('');
  const body = rows
    .map(
      (r) => `
        <tr>
          <th scope="row"><b>${esc(r.answer)}</b><span>${esc(r.question)}</span>${r.source ? `<span>${esc(r.source)}</span>` : ''}</th>
          ${r.cells
            .map((c) =>
              c === null
                ? '<td></td>'
                : `<td class="${MARK_CLASS[c.mark]}"><b>${c.mark}</b>${c.wrongInputs.length > 0 ? `<span>${esc(c.wrongInputs.join('、'))}</span>` : ''}</td>`,
            )
            .join('')}
        </tr>`,
    )
    .join('');
  return `
    <div class="screen select">
      <div class="select-head">
        <h2>${esc(recordTitle(id))}：間違えた問題の記録</h2>
        <div class="head-buttons">
          <button class="btn btn-sub" data-action="download-record">.txt で保存</button>
          <button class="btn btn-sub" data-action="close-record">← 戻る</button>
        </div>
      </div>
      <p class="record-legend">新しい ${KEEP_PLAYS} 回分　<b class="m-ng">×</b> 間違えた（下は入力した答え）　<b class="m-none">－</b> 答えられなかった　<b class="m-ok">○</b> 正解　<b class="m-skip">△</b> 正解扱い　空欄 出題なし</p>
      ${
        rows.length === 0
          ? '<p class="muted">間違えた問題はありません</p>'
          : `<div class="record-wrap"><table class="record-table"><thead><tr><th>語句・問題</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`
      }
    </div>`;
}

/** ①〜⑳ の丸数字 */
function circled(n: number): string {
  return n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `(${n})`;
}

/** 画面の下の帯に出す問題文 */
function bannerText(): string {
  if (!game) return '';
  const set = game.set;
  if (set.prompt) return set.prompt;
  if (set.format === '言葉あつめ') return set.wordGame?.prompt ?? '';
  if (set.format === '画像穴埋め') return '画像を見て、？ に入る言葉を答えよ';
  if (set.format === '文字穴埋め') return '？ に入る文字を答えよ';
  if (set.format === '対応') return 'それぞれに対応する答えを答えよ';
  return '次の漢字の読みを、？ に入るひらがなで答えよ';
}

/** ゲーム画面の外枠（上の帯・中身・問題文の帯） */
function renderBoard(main: string): string {
  return `
    <div class="board">
      ${renderHud()}
      <div class="board-main">${main}</div>
      <div class="banner"><div class="banner-inner">Q. ${esc(bannerText())}</div></div>
      <div class="stripe"></div>
    </div>`;
}

function renderHud(): string {
  if (!game) return '';
  const p = PLAYERS[game.holder];
  return `
    <div class="hud">
      <div class="turn">
        <span class="turn-chip" style="background:${p.color};color:${p.ink}">${game.holder + 1}. ${p.name}</span>
        <span>の番</span>
      </div>
      <span class="hud-progress" id="hud-progress">${game.solvedCount} / ${game.total} 問</span>
      <span class="hud-time" id="hud-time">${formatTime(game.remainingMs)}</span>
    </div>`;
}

function updateHud(): void {
  if (!game) return;
  const el = document.getElementById('hud-time');
  if (el) {
    el.textContent = formatTime(game.remainingMs);
    el.classList.toggle('urgent', game.remainingMs <= URGENT_MS);
  }
}

function formatTime(ms: number): string {
  return (Math.ceil(ms / 100) / 10).toFixed(1) + ' 秒';
}

/** カードが置かれない空きマス（4 列で並べたときの残り）に置くパネル。5 人の状況を出す */
function renderSide(count: number, extra = ''): string {
  const rest = count % 4 === 0 ? 4 : 4 - (count % 4);
  const lanes = PLAYERS.map((p, i) => {
    const active = game && i === game.holder;
    return `<div class="mini-lane ${active ? 'active' : ''}" style="--c:${p.color}">
        ${active ? '<span class="mini-bomb"></span>' : ''}
        <span class="mini-no" style="color:${p.ink}">${i + 1}</span>
      </div>`;
  }).join('');
  return `
    <div class="side" style="grid-column: span ${rest}">
      ${extra}
      <div class="mini-lanes">${lanes}</div>
    </div>`;
}

function renderGame(): string {
  if (!game) return '';
  if (game.set.format === '言葉あつめ') return renderBoard(renderWordGame());
  if (openNo !== null) {
    const q = game.set.questions.find((x) => x.no === openNo);
    if (q) return renderBoard(renderAnswer(q));
  }
  const cards = game.set.questions
    .map((q) => {
      const by = game!.solvedBy.get(q.no);
      const solved = by !== undefined;
      const answer = solved ? renderSolvedAnswer(q, PLAYERS[by].color) : '';
      return `
        <button class="qcard ${solved ? 'solved' : ''}" data-q="${q.no}" ${solved ? 'disabled' : ''}>
          <span class="no">${circled(q.no)}</span>
          ${renderQuestionBody(q)}
          ${answer}
        </button>`;
    })
    .join('');
  const rows = Math.ceil((game.set.questions.length + 1) / 4);
  return renderBoard(
    `<div class="cards" style="grid-template-rows: repeat(${rows}, 1fr)">${cards}${renderSide(game.set.questions.length)}</div>`,
  );
}

/**
 * 正解済みのカードに出す答え
 * 文字穴埋めで穴が 1 つのときは、穴に答えを入れた言葉全体を出す（例：ペ ＋ ルー → ペルー。答えの部分は正解した人の色）
 */
function renderSolvedAnswer(q: FillQuestion, color: string): string {
  // 別解で答えたときは、その答えを出す（例：xxxコ に「モロッ」→ モロッコ）
  const solved = game?.solvedText.get(q.no) ?? q.answer;
  // 大文字・小文字やひらがな・カタカナだけが違う別解（例：yシャツ、ッシー）で答えたときは、正式な表記で出す
  const fold = (t: string) => t.toLowerCase().replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const text = fold(solved) === fold(q.answer) ? q.answer : solved;
  if (game?.set.format === '文字穴埋め') {
    // 穴 1 つに答えの 1 文字ずつを入れて、言葉全体を出す（x の数＝答えの文字数なので、そのまま入る）
    const letters = [...text];
    const word = q.blankParts
      .map((p) =>
        p.kind === 'text'
          ? esc(p.text)
          : `<span style="color:${color}">${esc(letters.splice(0, p.size).join(''))}</span>`,
      )
      .join('');
    return `<div class="card-answer">${word}</div>`;
  }
  // 穴が 1 つの穴埋め（画像穴埋め・読み）は、穴に答えを入れた言葉全体を出す（例：？パンダ に「ドーナツ」→ ドーナツパンダ）
  const blanks = q.blankParts.filter((p) => p.kind === 'blank').length;
  if (!q.wholeAnswer && blanks === 1) {
    const word = q.blankParts
      .map((p) => (p.kind === 'text' ? esc(p.text) : `<span style="color:${color}">${esc(text)}</span>`))
      .join('');
    const n = q.blankParts.reduce((m, p) => m + [...(p.kind === 'text' ? p.text : text)].length, 0);
    return `<div class="card-answer${n > 9 ? ' xlong' : n > 7 ? ' long' : ''}">${word}</div>`;
  }
  // 長い答え（別解のフルネームなど）は、カードからはみ出さないよう小さくする
  const n = [...text].length;
  const size = n > 9 ? ' xlong' : n > 7 ? ' long' : '';
  return `<div class="card-answer${size}" style="color:${color}">${esc(text)}</div>`;
}

/** 問題そのもの（画像または漢字 ＋ 穴埋め ＋ ヒント） */
function renderQuestionBody(q: FillQuestion): string {
  // 対応：見出しを大きく出し、その下に矢印と「？」の箱（答えの文字数は見せない）
  if (q.heading !== undefined) {
    const hint = q.hint ? `<div class="q-hint">(${esc(q.hint)})</div>` : '';
    // 見出しが長いとき（説明文など）は小さい文字にして折り返す。〇〇 の入った例文は、短くても同じ大きさにそろえる
    const long = [...q.heading].length > 6 || q.heading.includes('〇〇') ? ' long' : '';
    return `<div class="heading${long}">${esc(q.heading)}</div><div class="pair-arrow">▼</div><div class="blank"><span class="blank-box pair"><span>?</span></span></div>${hint}`;
  }
  // 「穴埋め:」を書かない画像穴埋め：画像の下に「？」の箱 1 つ（答えの文字数は見せない）
  if (q.wholeAnswer && q.imageUrl) {
    const hint = q.hint ? `<div class="q-hint">(${esc(q.hint)})</div>` : '';
    return `<img class="big" src="${esc(q.imageUrl)}" alt="" /><div class="blank"><span class="blank-box pair"><span>?</span></span></div>${hint}`;
  }
  // 画像 → 漢字 → なし（文字穴埋めは穴埋めの文字だけを大きく出す）
  const head = q.imageUrl
    ? `<img src="${esc(q.imageUrl)}" alt="" />`
    : q.kanji
      ? `<div class="kanji">${esc(q.kanji)}</div>`
      : '';
  const hint = q.hint ? `<div class="q-hint">(${esc(q.hint)})</div>` : '';
  // 文字穴埋めは 1 文字ずつの四角なので、幅を詰めて並べる
  const perChar = game?.set.format === '文字穴埋め';
  const blank = q.blankParts
    .map((p) =>
      p.kind === 'text'
        ? `<span>${esc(p.text)}</span>`
        : `<span class="blank-box ${perChar ? 'char' : ''} ${p.small ? 'small' : ''}" style="--n:${p.size}"><span>?</span></span>`,
    )
    .join('');
  // 文字だけの穴埋めは、全体の文字数（穴も 1 文字と数える）に合わせて文字の大きさを変える（長い曲名でもはみ出さないように）
  const len = q.blankParts.reduce((n, p) => n + (p.kind === 'text' ? [...p.text].length : p.size), 0);
  return `${head}<div class="blank ${head ? '' : 'blank-only'}" style="--len:${len}">${blank}</div>${hint}`;
}

function renderAnswer(q: FillQuestion): string {
  return `
    <div class="answer" id="answer-panel">
      <div class="answer-card">
        <span class="no">${circled(q.no)}</span>
        ${q.prompt ? `<div class="prompt">${esc(q.prompt)}</div>` : ''}
        ${renderQuestionBody(q)}
      </div>
      <div class="answer-row">
        <button class="btn btn-sub" data-action="back">← 戻る</button>
        <input class="answer-input" id="answer-input" autocomplete="off" placeholder="${q.wholeAnswer ? '答えを入力' : '？ に入る言葉'}" />
      </div>
      <div class="hint">Enter で答える ／ Esc で戻る</div>
    </div>`;
}

function renderWordGame(): string {
  const wg = game!.set.wordGame!;
  const slots = Array.from({ length: wg.count }, (_, i) => {
    const a = game!.wordAnswers[i];
    const text = a
      ? `<div class="card-answer" style="color:${PLAYERS[holderAt(i)].color}">${esc(a.text)}</div>`
      : `<div class="slot-empty">？</div>`;
    return `<div class="qcard slot ${a ? 'filled' : ''}"><span class="no">${circled(i + 1)}</span>${text}</div>`;
  }).join('');
  const input = `
    <div class="side-input" id="answer-panel">
      <input class="answer-input" id="answer-input" autocomplete="off" placeholder="言葉を入力して Enter" />
    </div>`;
  const rows = Math.ceil((wg.count + 1) / 4);
  return `<div class="cards" style="grid-template-rows: repeat(${rows}, 1fr)">${slots}${renderSide(wg.count, input)}</div>`;
}

/** 記録の印の色（スタイルのクラス名） */
const MARK_CLASS: Record<Mark, string> = { '×': 'm-ng', '－': 'm-none', '○': 'm-ok', '△': 'm-skip' };

/** SPI の結果：全問の語句・例文・意味（ヒントに書いてある）と、間違えた入力 */
function renderWordResult(done: Game): string {
  const items = recordOf(done, new Date()).items;
  const rows = done.set.questions
    .map((q, i) => {
      const { mark, wrongInputs } = items[i];
      const wrong = wrongInputs.length > 0 ? `<span class="word-wrong">入力：${esc(wrongInputs.join('、'))}</span>` : '';
      return `
        <tr>
          <td class="${MARK_CLASS[mark]}"><b>${mark}</b></td>
          <th scope="row">${esc(q.answer)}</th>
          <td>${esc(q.heading ?? '')}${wrong}</td>
          <td>${esc(q.hint)}</td>
        </tr>`;
    })
    .join('');
  return `
    <div class="word-result">
      <table>
        <thead><tr><th>結果</th><th>語句</th><th>例文</th><th>意味</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="save-note">○ 正解　× 間違えた　－ 答えられなかった　△ 正解扱い</div>`;
}

function renderResult(): string {
  if (!game) return '';
  const clear = phase === 'clear';
  if (game.set.tab === 'SPI' && !game.set.wordGame) {
    const left = clear ? `　残り ${formatTime(game.remainingMs)}` : '';
    return `
    <div class="screen center with-words">
      <h1 class="result-title ${clear ? 'clear' : 'over'}">${clear ? 'CLEAR!' : 'GAME OVER'}</h1>
      <div class="result-stats">${esc(game.set.title)}：${game.solvedCount} / ${game.total} 問 正解${left}</div>
      ${renderWordResult(game)}
      <div class="save-note" id="save-note">${esc(saveNote())}</div>
      <button class="btn" data-action="to-select">問題選択へ戻る</button>
    </div>`;
  }
  let answers = '';
  if (!clear && game.set.format !== '言葉あつめ') {
    const rest = game.set.questions.filter((q) => !game!.solved.has(q.no));
    answers = `<div class="result-answers">${rest
      .map((q) => `${q.no}. ${esc(q.heading ?? q.kanji ?? '')} ${q.wholeAnswer ? '' : esc(q.blankDisplay)} → <b style="color:var(--text)">${esc(q.answer)}</b>`)
      .join('<br />')}</div>`;
  }
  // 間違えた問題（言葉あつめは、間違えた入力だけ）
  const wrong = game.set.wordGame
    ? game.wordMistakes.map(esc)
    : game.set.questions
        .filter((q) => game!.mistakes.has(q.no))
        .map((q) => `<b>${esc(q.answer)}</b>（${esc(game!.mistakes.get(q.no)!.join('、'))}）`);
  const mistakes = wrong.length > 0 ? `<div class="result-mistakes">間違えた問題：${wrong.join(' ／ ')}</div>` : '';
  const left = clear ? `<div class="result-stats">残り ${formatTime(game.remainingMs)}</div>` : '';
  return `
    <div class="screen center">
      <h1 class="result-title ${clear ? 'clear' : 'over'}">${clear ? 'CLEAR!' : 'GAME OVER'}</h1>
      <div class="result-stats">${esc(game.set.title)}：${game.solvedCount} / ${game.total} 問 正解</div>
      ${left}
      ${answers}
      ${mistakes}
      <div class="save-note" id="save-note">${esc(saveNote())}</div>
      <button class="btn" data-action="to-select">問題選択へ戻る</button>
    </div>`;
}

function renderHelp(): string {
  return `
    <div class="help">
      <b>管理者コマンド</b><br />
      <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> 一時停止 ／ 再開<br />
      <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> 問題選択に戻る<br />
      <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd> 正解扱いにして次の人へ<br />
      <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> 全画面<br />
      <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> この一覧を閉じる
    </div>`;
}

function focusInput(): void {
  const input = document.getElementById('answer-input') as HTMLInputElement | null;
  if (input && game?.active) input.focus();
  if (input) input.disabled = !game?.active;
}

// ---------- 操作 ----------

app.addEventListener('click', (e) => {
  unlockAudio();
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-set],[data-q],[data-tab],[data-record]');
  if (!target) {
    focusInput();
    return;
  }
  if (target.dataset.tab !== undefined) {
    sound.click();
    rememberScroll();
    tab = target.dataset.tab as QuizTab;
    render();
    return;
  }
  if (target.dataset.record !== undefined) {
    sound.click();
    rememberScroll();
    recordId = target.dataset.record;
    render();
    return;
  }
  if (target.dataset.set !== undefined) {
    const set = sets[Number(target.dataset.set)];
    if (set && set.errors.length === 0) startGame(set);
    return;
  }
  if (target.dataset.q !== undefined) {
    if (!game?.active || locked) return;
    sound.click();
    openNo = Number(target.dataset.q);
    render();
    return;
  }
  switch (target.dataset.action) {
    case 'start':
      sound.click();
      void goSelect();
      break;
    case 'open-bomb':
      window.open('bomb.html', 'bomb', 'popup,width=1280,height=720');
      break;
    case 'random': {
      const set = makeRandomSet(randomPool(sets, 'SPI'));
      if (set) startGame(set);
      break;
    }
    case 'close-record':
      recordId = null;
      render();
      break;
    case 'download-record':
      if (recordId !== null) downloadRecords(recordId, recordTitle(recordId));
      break;
    case 'reload':
      void goSelect();
      break;
    case 'back':
      if (locked) return;
      openNo = null;
      render();
      break;
    case 'to-select':
      void goSelect();
      break;
  }
});

app.addEventListener('keydown', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.id !== 'answer-input') return;
  // 日本語入力の変換中は判定しない
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Escape' && openNo !== null && !locked) {
    openNo = null;
    render();
    return;
  }
  if (e.key !== 'Enter' || !game || locked) return;
  e.preventDefault();
  const panel = document.getElementById('answer-panel');
  if (game.set.format === '言葉あつめ') {
    const result = game.answerWord(input.value);
    if (result === 'correct') input.value = '';
    handleResult(result, panel);
  } else if (openNo !== null) {
    handleResult(game.answerFill(openNo, input.value), panel);
  }
});

// 管理者コマンド
window.addEventListener(
  'keydown',
  (e) => {
    if (!e.ctrlKey || !e.shiftKey) return;
    const handled = ['KeyP', 'KeyR', 'KeyN', 'KeyH', 'KeyF'];
    if (!handled.includes(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    switch (e.code) {
      case 'KeyP':
        if (phase === 'playing' && game && game.status === 'playing') {
          game.paused = !game.paused;
          render();
          broadcast();
        }
        break;
      case 'KeyR':
        if (phase !== 'title') void goSelect();
        break;
      case 'KeyN':
        if (phase === 'playing' && game?.active && !locked) {
          game.forceCorrect(openNo ?? undefined);
          handleResult('correct', document.getElementById('answer-panel'));
        }
        break;
      case 'KeyH':
        showHelp = !showHelp;
        render();
        break;
      case 'KeyF':
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
        break;
    }
  },
  true,
);

createSoundPanel(focusInput);
render();
broadcast();
