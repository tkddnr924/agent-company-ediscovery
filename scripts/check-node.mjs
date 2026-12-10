// Avant de lancer le bureau : la bonne version de Node, et Devin CLI installé.
// Le vrai contrôle (avec la version) est fait par le serveur (server/devin.ts) ; ici on prévient seulement.
import { accessSync, constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 18)) {
  console.error(`\n  Node.js 22.18 이상이 필요해요 (지금 버전: ${process.versions.node}).`);
  console.error('  https://nodejs.org 에서 최신 버전을 설치한 다음 « npm start »를 다시 실행해 주세요.\n');
  process.exit(1);
}
const exe = process.platform === 'win32' ? 'devin.exe' : 'devin';
const candidates = [
  process.env.DEVIN_BIN,
  // Windows : la CLI est quelque part sous %LOCALAPPDATA%\devin (le serveur la cherche en détail)
  process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'devin') : '',
  process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Devin', 'resources', 'app', 'extensions', 'windsurf', 'devin', 'bin', exe) : '',
  path.join(os.homedir(), '.local', 'bin', exe),
  ...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe)),
];
const found = candidates.some((c) => { if (!c) return false; try { accessSync(c, constants.X_OK); return true; } catch { return false; } });
if (!found) {
  console.warn('\n  ⚠  Devin CLI를 찾을 수 없어요. 사무실은 데모로 열려요.');
  console.warn('  Devin Desktop에서 Cmd+Shift+P → « Install Devin CLI »를 실행하고, 터미널에서 « devin auth login »으로 로그인한 다음 « npm start »를 다시 실행해 주세요.');
  console.warn('  다른 위치에 있으면 DEVIN_BIN=/경로/devin npm start 로 알려 주세요.\n');
}
