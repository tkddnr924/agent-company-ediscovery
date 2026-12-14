// Les fichiers joints aux messages pour Max. Le navigateur envoie chaque fichier (POST /upload) avant le
// message : il attend dans « .bureau/uploads/<id>/ ». Une archive (zip, 7z, rar, tar) est décompressée dès
// la réception, à côté d'elle. À l'envoi du message, tout passe dans « 첨부/ » du dossier de la mission.
//
// Les ZIP sont lus ici (Node seul) : les noms en coréen sans drapeau UTF-8 (CP949, l'Explorateur Windows)
// restent lisibles, et chaque fichier est vérifié (CRC). Le reste (7z, rar, tar, ZIP chiffré autrement)
// passe par un outil installé : 7-Zip (7zz, 7z, 7za), sinon bsdtar/tar (macOS, Windows 10+), sinon unzip.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { cp, mkdir, open, readdir, readFile, rename, rm, stat, unlink, writeFile, type FileHandle } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { PassThrough, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { MAX_ATTACHMENTS, MAX_UPLOAD_BYTES, type FileInfo, type Upload } from '../shared/protocol.ts';
import type { ImageAttachment } from './devin.ts';

/** Un nom de fichier sûr (Windows compris), sans point au début. */
export const cleanName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');

const ARCHIVE = /\.(zip|7z|rar|tar|tgz|tbz2?|txz|tar\.gz|tar\.bz2|tar\.xz)$/i;
const IMAGE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
/** au plus pour une archive (imbriquées comprises) : au-delà, on ne garde rien de décompressé */
const MAX_FILES = 20_000;
const MAX_BYTES = 4 * 1024 ** 3;
/** une archive dans une archive dans une archive : on s'arrête là */
const MAX_DEPTH = 3;
const TOOL_TIMEOUT_MS = 10 * 60 * 1000;
/** les images vont aussi dans le message lui-même (Max les voit sans outil) */
const MAX_INLINE_IMAGES = 6;
const MAX_INLINE_IMAGE_BYTES = 5 * 1024 * 1024;
/** les chemins d'une archive cités dans le message pour Max */
const LISTED_PER_ARCHIVE = 15;

const ext = (name: string) => path.extname(name).slice(1).toLowerCase();
const archiveBase = (name: string) => name.replace(ARCHIVE, '') || 'archive';
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

const LOCKED = '암호가 걸려 있어요.';
/** une archive chiffrée : on demande le mot de passe (Upload.locked) */
class Locked extends Error {}

class TooBig extends Error {
  constructor() { super(`압축을 푼 내용이 너무 커요. 파일 ${MAX_FILES.toLocaleString('ko-KR')}개, ${MAX_BYTES / 1024 ** 3}GB까지 풀 수 있어요.`); }
}

interface Budget { files: number; bytes: number }

/** Ce qu'un envoi apporte à la mission : la note pour Max, les images, la liste des fichiers. */
export interface Taken { note: string; images: ImageAttachment[]; files: FileInfo[]; count: number; total: number }

export class Uploads {
  private root: string;
  private pending = new Map<string, Upload>();

  constructor(root: string) { this.root = root; }

  /** Au démarrage, ce qui attendait encore (bureau coupé avant l'envoi) part à la poubelle. */
  async init() {
    await rm(this.root, { recursive: true, force: true });
    await mkdir(this.root, { recursive: true });
  }

  /** Reçoit un fichier (le corps de la requête), et décompresse les archives. */
  async receive(req: IncomingMessage, rawName: string): Promise<Upload> {
    if (this.pending.size >= MAX_ATTACHMENTS * 5) throw new Error('보내지 않은 첨부 파일이 너무 많아요. 메시지를 보내거나 사무실을 다시 시작해 주세요.');
    const id = randomUUID();
    const dir = path.join(this.root, id);
    await mkdir(dir, { recursive: true });
    const name = cleanName(path.basename(rawName.replace(/\\/g, '/'))).slice(-120) || 'file';
    let size = 0;
    try {
      const limit = new Transform({
        transform(c: Buffer, _enc, cb) {
          size += c.length;
          cb(size > MAX_UPLOAD_BYTES ? new Error(`파일 하나는 ${MAX_UPLOAD_BYTES / 1024 ** 3}GB까지 보낼 수 있어요.`) : null, c);
        },
      });
      await pipeline(req, limit, createWriteStream(path.join(dir, name)));
    } catch (e) {
      await rm(dir, { recursive: true, force: true });
      throw e;
    }
    const up: Upload = { id, name, size, kind: ARCHIVE.test(name) ? 'archive' : IMAGE_MIME[ext(name)] ? 'image' : 'file' };
    if (up.kind === 'archive') await this.extract(up);
    this.pending.set(id, up);
    return up;
  }

  /** Décompresse une archive reçue ; chiffrée sans (bon) mot de passe, elle reste « locked ». */
  private async extract(up: Upload, password?: string) {
    const dir = path.join(this.root, up.id);
    const out = path.join(dir, archiveBase(up.name));
    const budget: Budget = { files: 0, bytes: 0 };
    try {
      await extractTree(path.join(dir, up.name), out, budget, 0, password);
      up.files = budget.files;
      up.error = undefined;
      up.locked = undefined;
    } catch (e) {
      await rm(out, { recursive: true, force: true });
      up.error = e instanceof Error ? e.message : String(e);
      up.locked = e instanceof Locked || undefined;
    }
  }

  /** Le mot de passe d'une archive chiffrée, donné dans la zone de saisie. Il ne sert qu'ici, il n'est gardé nulle part. */
  async unlock(id: string, password: string): Promise<Upload> {
    const up = this.pending.get(id);
    if (!up?.locked) throw new Error('암호를 넣을 압축 파일이 없어요.');
    if (!password) throw new Error('암호를 입력해 주세요.');
    await this.extract(up, password);
    return up;
  }

  /** Oublie un fichier retiré avant l'envoi. */
  async drop(id: string) {
    if (!this.pending.delete(id)) return;
    await rm(path.join(this.root, id), { recursive: true, force: true });
  }

  /** Range les fichiers d'un envoi dans « 첨부/ » de la mission. `room` = combien de fichiers on peut encore lister. */
  async take(ids: string[], folder: string, room: number): Promise<Taken> {
    const dest = path.join(folder, '첨부');
    await mkdir(dest, { recursive: true });
    const lines: string[] = [];
    const images: ImageAttachment[] = [];
    const files: FileInfo[] = [];
    let count = 0;
    let total = 0;
    const list = (rel: string, size: number, at: number) => {
      total++;
      if (files.length < room) files.push({ path: rel, name: rel.slice('첨부/'.length), ext: ext(rel), size, at, by: 'me' });
    };
    for (const id of ids) {
      const up = this.pending.get(id);
      if (!up) continue;
      this.pending.delete(id);
      const dir = path.join(this.root, id);
      const name = await moveFree(path.join(dir, up.name), dest);
      count++;
      list(`첨부/${name}`, up.size, Date.now());
      let line = `- 첨부/${name} (${fmtSize(up.size)})`;
      const mime = IMAGE_MIME[ext(name)];
      if (mime && up.size <= MAX_INLINE_IMAGE_BYTES && images.length < MAX_INLINE_IMAGES) {
        images.push({ name, mime, data: (await readFile(path.join(dest, name))).toString('base64') });
        line += ', 이 메시지에도 이미지로 들어 있어요';
      }
      if (up.kind === 'archive' && up.error) line += `\n  압축을 풀지 못했어요: ${up.error}`;
      else if (up.kind === 'archive') {
        const sub = await moveFree(path.join(dir, archiveBase(up.name)), dest);
        const inside = await walk(path.join(dest, sub));
        line += `\n  압축을 풀어 뒀어요: 첨부/${sub}/ (파일 ${inside.length}개)`;
        for (const f of inside) list(`첨부/${sub}/${f.rel}`, f.size, f.at);
        for (const f of inside.slice(0, LISTED_PER_ARCHIVE)) line += `\n    첨부/${sub}/${f.rel}`;
        if (inside.length > LISTED_PER_ARCHIVE) line += `\n    … 외 ${inside.length - LISTED_PER_ARCHIVE}개`;
      }
      lines.push(line);
      await rm(dir, { recursive: true, force: true });
    }
    const note = count
      ? `[첨부 파일 ${count}개, 미션 폴더의 첨부/ 에 있어요]\n${lines.join('\n')}\n`
        + '첨부 파일은 사용자가 준 원본 자료야. 고치거나 지우지 마. 하위 에이전트가 봐야 하면 경로를 알려 주고 read, grep, glob 도구로 열라고 지시해.'
      : '';
    return { note, images, files, count, total };
  }
}

/** Un nom libre dans `dir` : « a.pdf », sinon « a (2).pdf »… */
function freeName(dir: string, name: string) {
  const e = ARCHIVE.test(name) ? (name.match(ARCHIVE)?.[0] ?? '') : path.extname(name);
  const base = name.slice(0, name.length - e.length);
  let out = name;
  for (let n = 2; existsSync(path.join(dir, out)); n++) out = `${base} (${n})${e}`;
  return out;
}

/** Déplace un fichier ou un dossier dans `dir` (sous un nom libre), et rend ce nom. */
async function moveFree(src: string, dir: string) {
  const name = freeName(dir, path.basename(src));
  const to = path.join(dir, name);
  try {
    await rename(src, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
    await cp(src, to, { recursive: true });
    await rm(src, { recursive: true, force: true });
  }
  return name;
}

/** Les fichiers d'un dossier (chemins relatifs, en « / »), triés. */
async function walk(root: string) {
  const out: { rel: string; size: number; at: number }[] = [];
  for (const d of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!d.isFile()) continue;
    const abs = path.join(d.parentPath, d.name);
    const { size, mtimeMs } = await stat(abs);
    out.push({ rel: path.relative(root, abs).split(path.sep).join('/'), size, at: mtimeMs });
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

// ── La décompression ──

/** Décompresse `archive` dans `out`, puis les archives trouvées dedans (chacune dans un dossier à côté d'elle). */
async function extractTree(archive: string, out: string, budget: Budget, depth: number, password?: string): Promise<void> {
  await mkdir(out, { recursive: true });
  // avec un mot de passe, ce sont les outils qui déchiffrent (ZipCrypto, AES, 7z, rar)
  const done = !password && /\.zip$/i.test(archive) && await unzip(archive, out, budget);
  if (!done) await extractWithTool(archive, out, budget, password);
  if (depth + 1 >= MAX_DEPTH) return;
  for (const d of await readdir(out, { recursive: true, withFileTypes: true })) {
    if (!d.isFile() || !ARCHIVE.test(d.name)) continue;
    const inner = path.join(d.parentPath, d.name);
    const sub = path.join(d.parentPath, freeName(d.parentPath, archiveBase(d.name)));
    try {
      // une archive intérieure a souvent le même mot de passe
      await extractTree(inner, sub, budget, depth + 1, password);
    } catch (e) {
      // une archive intérieure illisible (chiffrée, abîmée) reste telle quelle ; trop gros, on arrête tout
      if (e instanceof TooBig) throw e;
      await rm(sub, { recursive: true, force: true });
    }
  }
}

/** Un chemin d'archive sûr, relatif : null s'il sort du dossier ou s'il ne sert à rien (__MACOSX, .DS_Store). */
function safeRel(name: string): string[] | null {
  const parts = name.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.');
  if (!parts.length || parts.includes('..') || parts[0] === '__MACOSX' || parts[parts.length - 1] === '.DS_Store') return null;
  const clean = parts.map((p) => cleanName(p).slice(0, 200));
  return clean.some((p) => !p) ? null : clean;
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
const cp949 = new TextDecoder('euc-kr');
/** Sans drapeau UTF-8, un nom de ZIP est souvent en CP949 (Windows coréen) : UTF-8 d'abord, sinon CP949. */
function zipName(b: Buffer, flagUtf8: boolean) {
  let s: string;
  if (flagUtf8) s = b.toString('utf8');
  else try { s = utf8.decode(b); } catch { s = cp949.decode(b); }
  return s.normalize('NFC');
}

interface ZipEntry { name: string; method: number; flags: number; crc: number; csize: number; usize: number; offset: number; link: boolean }

const BAD_ZIP = 'ZIP 파일이 손상됐어요.';

async function readAt(fh: FileHandle, len: number, pos: number) {
  const b = Buffer.alloc(len);
  const { bytesRead } = await fh.read(b, 0, len, pos);
  if (bytesRead < len) throw new Error(BAD_ZIP);
  return b;
}

/** Le répertoire central d'un ZIP (ZIP64 compris). */
async function zipEntries(fh: FileHandle): Promise<ZipEntry[]> {
  const { size } = await fh.stat();
  const tailLen = Math.min(size, 65_557);
  if (tailLen < 22) throw new Error(BAD_ZIP);
  const tail = await readAt(fh, tailLen, size - tailLen);
  let e = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error(BAD_ZIP);
  let count = tail.readUInt16LE(e + 10);
  let cdSize = tail.readUInt32LE(e + 12);
  let cdOff = tail.readUInt32LE(e + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {
    if (e < 20 || tail.readUInt32LE(e - 20) !== 0x07064b50) throw new Error(BAD_ZIP);
    const z = await readAt(fh, 56, Number(tail.readBigUInt64LE(e - 20 + 8)));
    if (z.readUInt32LE(0) !== 0x06064b50) throw new Error(BAD_ZIP);
    count = Number(z.readBigUInt64LE(32));
    cdSize = Number(z.readBigUInt64LE(40));
    cdOff = Number(z.readBigUInt64LE(48));
  }
  if (count > MAX_FILES * 2 || cdSize > 256 * 1024 * 1024) throw new TooBig();
  const cd = await readAt(fh, cdSize, cdOff);
  const out: ZipEntry[] = [];
  for (let p = 0, n = 0; n < count; n++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new Error(BAD_ZIP);
    const flags = cd.readUInt16LE(p + 8);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const ent: ZipEntry = {
      name: zipName(cd.subarray(p + 46, p + 46 + nameLen), (flags & 0x800) !== 0),
      method: cd.readUInt16LE(p + 10), flags, crc: cd.readUInt32LE(p + 16),
      csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42),
      // créé sous Unix (version made by = 3) avec le type « lien symbolique » : on ne le suit pas
      link: cd.readUInt8(p + 5) === 3 && ((cd.readUInt32LE(p + 38) >>> 16) & 0o170000) === 0o120000,
    };
    // ZIP64 : les tailles et la position trop grandes sont dans le champ supplémentaire 0x0001
    for (let x = p + 46 + nameLen, end = x + extraLen; x + 4 <= end;) {
      const id = cd.readUInt16LE(x);
      const len = cd.readUInt16LE(x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (ent.usize === 0xffffffff) { ent.usize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (ent.csize === 0xffffffff) { ent.csize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (ent.offset === 0xffffffff) ent.offset = Number(cd.readBigUInt64LE(q));
      }
      x += 4 + len;
    }
    out.push(ent);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Décompresse un ZIP « stored » ou « deflate ». false = méthode inconnue ici : on passe à un outil. */
async function unzip(file: string, out: string, budget: Budget): Promise<boolean> {
  const fh = await open(file, 'r');
  try {
    const entries = await zipEntries(fh);
    if (entries.some((x) => x.flags & 1)) throw new Locked(LOCKED);
    if (entries.some((x) => x.method !== 0 && x.method !== 8)) return false;
    for (const x of entries) {
      const parts = safeRel(x.name);
      if (!parts || x.link) continue;
      const target = path.join(out, ...parts);
      if (x.name.endsWith('/') || x.name.endsWith('\\')) { await mkdir(target, { recursive: true }); continue; }
      if (++budget.files > MAX_FILES || budget.bytes + x.usize > MAX_BYTES) throw new TooBig();
      await mkdir(path.dirname(target), { recursive: true });
      const local = await readAt(fh, 30, x.offset);
      if (local.readUInt32LE(0) !== 0x04034b50) throw new Error(BAD_ZIP);
      if (!x.csize) {
        if (x.usize) throw new Error(BAD_ZIP);
        await writeFile(target, '');
        continue;
      }
      const start = x.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      let crc = 0;
      let bytes = 0;
      // on compte ce qui sort vraiment (pas la taille annoncée) : une « bombe » s'arrête au plafond
      const count = new Transform({
        transform(c: Buffer, _enc, cb) {
          bytes += c.length;
          budget.bytes += c.length;
          crc = zlib.crc32(c, crc);
          cb(budget.bytes > MAX_BYTES ? new TooBig() : null, c);
        },
      });
      const src = createReadStream('', { fd: fh, start, end: start + x.csize - 1, autoClose: false });
      await pipeline(src, x.method === 8 ? zlib.createInflateRaw() : new PassThrough(), count, createWriteStream(target));
      if (crc !== x.crc || bytes !== x.usize) throw new Error(`${BAD_ZIP} (${parts.join('/')})`);
    }
    return true;
  } finally {
    await fh.close();
  }
}

const sevenZip = (a: string, o: string, pw = '') => ['x', '-y', '-bd', `-p${pw}`, `-o${o}`, '--', a];
const bsdtar = (a: string, o: string, pw = '') => [...(pw ? ['--passphrase', pw] : []), '-xf', a, '-C', o];
const TOOLS: [string, (a: string, o: string, pw?: string) => string[]][] = [
  ['7zz', sevenZip], ['7z', sevenZip], ['7za', sevenZip],
  ['bsdtar', bsdtar],
  ['tar', bsdtar],
  ['unzip', (a, o, pw) => ['-qq', '-o', ...(pw ? ['-P', pw] : []), a, '-d', o]],
];

// Promise.withResolvers n'est pas dans la lib TypeScript du serveur (ES2022)
function run(bin: string, args: string[]): Promise<{ code: number | null; err: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    // pas l'option « timeout » de spawn : son minuteur reste armé quand l'outil n'existe pas (ENOENT)
    const timer = setTimeout(() => p.kill(), TOOL_TIMEOUT_MS);
    let err = '';
    p.stderr.on('data', (d: Buffer) => { if (err.length < 4000) err += d.toString(); });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, err }); });
  });
}

/** 7z, rar, tar… avec le premier outil installé qui y arrive. Les liens symboliques sont retirés après coup. */
async function extractWithTool(archive: string, out: string, budget: Budget, password?: string) {
  let found = false;
  let locked = false;
  for (const [bin, args] of TOOLS) {
    let r: { code: number | null; err: string };
    try { r = await run(bin, args(archive, out, password)); } catch { continue; } // pas installé
    found = true;
    if (r.code === 0) {
      for (const d of await readdir(out, { recursive: true, withFileTypes: true })) {
        const abs = path.join(d.parentPath, d.name);
        if (d.isSymbolicLink()) { await unlink(abs); continue; }
        if (!d.isFile()) continue;
        budget.files++;
        budget.bytes += (await stat(abs)).size;
        if (budget.files > MAX_FILES || budget.bytes > MAX_BYTES) throw new TooBig();
      }
      return;
    }
    if (/password|passphrase|encrypt|암호/i.test(r.err)) locked = true;
    // un outil qui échoue peut laisser des morceaux : on repart d'un dossier vide pour le suivant
    await rm(out, { recursive: true, force: true });
    await mkdir(out, { recursive: true });
  }
  if (!found) throw new Error('압축을 풀 프로그램이 없어요. 7-Zip을 설치해 주세요.');
  if (locked) throw new Locked(password ? '암호가 맞지 않아요.' : LOCKED);
  throw new Error('압축 파일이 손상됐거나 이 컴퓨터에서 풀 수 없는 형식이에요. 7-Zip을 설치하면 풀릴 수 있어요.');
}
