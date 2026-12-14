// Petits formats d'affichage, en français.
export const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 ${String(s % 60).padStart(2, '0')}초`;
  return `${Math.floor(m / 60)}시간 ${String(m % 60).padStart(2, '0')}분`;
};

export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const fmtDate = (t: number) => new Date(t).toLocaleString('ko-KR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Les fichiers qu'on peut lire directement dans le bureau. */
export const readable = (ext: string) => ['md', 'txt', 'csv', 'json', 'markdown', 'log', 'eml', 'xml'].includes(ext);

/** Un chemin affichable à l'écran : le dossier personnel devient « ~ » (pas de nom d'utilisateur dans une vidéo). */
export const tilde = (p: string) => p.replace(/^\/(?:Users|home)\/[^/]+/, '~');

// ── Le brief d'un agent : un bloc dense devient des paragraphes et des listes lisibles ──

/** Mots qui finissent par un point sans finir la phrase (« e.g. », « Inc. »…). */
const ABBR = /^(?:etc|vs|mrs?|ms|dr|prof|inc|co|corp|ltd|jr|sr|st|no|cf|al|fig|v)$/i;
const CLOSERS = `"'”’»`;

/** Les fins de phrase de `s` à partir de `from` : l'index juste après la ponctuation (et ses guillemets), avant l'espace. */
function sentenceEnds(s: string, from = 0): number[] {
  const ends: number[] = [];
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (depth === 0 && (c === '.' || c === '!' || c === '?' || c === '。') && i > from && !/\s/.test(s[i - 1])) {
      let j = i + 1;
      while (j < s.length && CLOSERS.includes(s[j])) j++;
      if (j >= s.length || !/\s/.test(s[j])) continue;
      if (c === '.') {
        const word = /[^\s(]+$/.exec(s.slice(from, i))?.[0] ?? '';
        if (/^(?:[A-Za-z]\.)*[A-Za-z]$/.test(word) || /^\d+$/.test(word) || ABBR.test(word)) continue;
      }
      ends.push(j);
    }
  }
  return ends;
}

const splitSentences = (s: string) => {
  const out: string[] = [];
  let start = 0;
  for (const end of sentenceEnds(s)) { out.push(s.slice(start, end).trim()); start = end; }
  out.push(s.slice(start).trim());
  return out.filter(Boolean);
};

/** Une énumération en ligne, « (1) … (2) … » ou « 1) … 2) … », numérotée à partir de 1 (pas « Rule 37(e) »). */
function findList(s: string) {
  const re = /(?<=^|[\s,;:])(\()?(\d{1,2})\)(?=\s)/g;
  const marks: { at: number; end: number }[] = [];
  let paren: boolean | null = null;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const n = Number(m[2]);
    if (n === 1 && marks.length < 2) { marks.length = 0; paren = !!m[1]; }
    else if (n !== marks.length + 1 || !!m[1] !== paren) continue;
    marks.push({ at: m.index, end: m.index + m[0].length });
  }
  return marks.length >= 2 ? marks : null;
}

/** Une ligne de prose : une phrase par paragraphe, et les énumérations en liste numérotée. */
function proseBlocks(line: string): string[] {
  const marks = findList(line);
  if (!marks) return splitSentences(line);
  const last = marks[marks.length - 1];
  const stop = sentenceEnds(line, last.end)[0] ?? line.length;
  const list = marks
    .map((m, i) => line.slice(m.end, marks[i + 1]?.at ?? stop).trim().replace(/[\s,;]+(?:(?:and|or|및|그리고|또는)\s*)?$/i, ''))
    .map((t, i) => `${i + 1}. ${t}`)
    .join('\n');
  return [...splitSentences(line.slice(0, marks[0].at)), list, ...proseBlocks(line.slice(stop).trim())];
}

/** Le brief d'un agent en markdown lisible ; les lignes déjà en markdown (listes, titres, code) restent telles quelles. */
export function briefToMarkdown(text: string): string {
  const blocks: string[] = [];
  let md: string[] = [];
  let fence = false;
  const flush = () => { if (md.length) blocks.push(md.join('\n')); md = []; };
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence || /^\s*(```|~~~|[-*+>#|]|\d+[.)]\s)/.test(line)) { md.push(line); continue; }
    flush();
    if (line.trim()) blocks.push(...proseBlocks(line.trim()));
  }
  flush();
  return blocks.join('\n\n');
}
