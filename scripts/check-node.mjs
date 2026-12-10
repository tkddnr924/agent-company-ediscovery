// Avant de lancer le bureau : la bonne version de Node, et Devin CLI installé.
import { execFileSync } from 'node:child_process';
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 18)) {
  console.error(`\n  Node.js 22.18 이상이 필요해요 (지금 버전: ${process.versions.node}).`);
  console.error('  https://nodejs.org 에서 최신 버전을 설치한 다음 « npm start »를 다시 실행해 주세요.\n');
  process.exit(1);
}
try {
  execFileSync('devin', ['--version'], { stdio: 'ignore', timeout: 15000 });
} catch {
  console.warn('\n  ⚠  Devin CLI를 찾을 수 없어요. 사무실은 데모로 열려요.');
  console.warn('  설치(curl -fsSL https://cli.devin.ai/install.sh | bash)하고 « devin auth login »으로 로그인한 다음 « npm start »를 다시 실행해 주세요.\n');
}
