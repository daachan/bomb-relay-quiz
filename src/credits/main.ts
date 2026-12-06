// 画像の出典（クレジット）のページ
// 各問題セットの CREDITS.md を読み、見出し・文章・表だけの簡単な Markdown として表示する

interface RawCredit {
  id: string;
  title: string;
  markdown: string;
}

const BASE = import.meta.env.BASE_URL;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 1 行の中の `コード` と [文字](URL) を HTML にする。images/ の画像は小さく見せる */
function inline(text: string, setId: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, (_, code: string) => {
      if (/^images\/[^/]+\.(png|jpe?g|gif|webp|svg)$/i.test(code)) {
        const src = `${BASE}questions/${encodeURIComponent(setId)}/${code.split('/').map(encodeURIComponent).join('/')}`;
        return `<img class="thumb" src="${src}" alt="" loading="lazy" />`;
      }
      return `<code>${code}</code>`;
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function render(credit: RawCredit): string {
  const out: string[] = [`<section><h2>${escapeHtml(credit.title)}</h2>`];
  const lines = credit.markdown.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('|')) {
      // 表：1 行目が見出し、2 行目は区切り（|---|）
      const rows: string[] = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      i--;
      const [head, , ...body] = rows;
      out.push(
        '<table><thead><tr>' +
          cells(head).map((c) => `<th>${inline(c, credit.id)}</th>`).join('') +
          '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + cells(r).map((c) => `<td>${inline(c, credit.id)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>',
      );
    } else if (line.startsWith('#') || line.trim() === '') {
      // 「# 画像の出典」などの見出しは、問題セット名の見出しに置きかえているので出さない
    } else {
      // 続けて書かれた行は 1 つの段落にまとめる
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() !== '' && !lines[i].startsWith('|') && !lines[i].startsWith('#')) {
        para.push(lines[i++]);
      }
      i--;
      out.push(`<p>${inline(para.join(''), credit.id)}</p>`);
    }
  }
  out.push('</section>');
  return out.join('');
}

async function main(): Promise<void> {
  const list = document.getElementById('list')!;
  try {
    const res = await fetch(`${BASE}api/credits.json`, { cache: 'no-store' });
    const credits = (await res.json()) as RawCredit[];
    list.innerHTML = credits.map(render).join('');
  } catch (e) {
    console.error(e);
    list.innerHTML = '<p class="lead">出典を読み込めませんでした。</p>';
  }
}

void main();
