# 에이전트 사무실 (eDiscovery)

원하는 일을 말하면 진짜 Claude Code 에이전트 팀이 픽셀 아트 사무실에서 일하는 모습을 보여 주는 내부용 도구예요.
eDiscovery(법적 보존, 수집, 검색, 내보내기) 업무에 맞춘 부서로 구성돼 있어요.

[Le Bureau des agents](https://github.com/devlikemasta/bureau-des-agents)(MIT)를 바탕으로 한국어화, eDiscovery 부서, 새 UI를 적용했어요.

## 설치와 실행

필요한 것: [Node.js](https://nodejs.org) 22.18 이상, 로그인된 [Claude Code](https://claude.com/claude-code).

```bash
git clone https://github.com/tkddnr924/agent-company-ediscovery.git
cd agent-company-ediscovery
npm install
npm start
```

브라우저에서 http://localhost:4848 이 열려요. 끄려면 터미널에서 `Ctrl + C`.

미션이 "Failed to authenticate"로 멈추면 Claude Code 로그인이 풀린 거예요. 터미널에서 `claude` → `/login`.

## 부서

| 구역 | 부서 | 자리 | 하는 일 |
|---|---|---|---|
| 가운데 | Max (프로젝트 매니저) | 1 | 계획, 부서 배정, 진행 관리 |
| 1구역 | Everlaw | 1 | 업로드, 검색, 코딩 폼, 검토 배치, 프로덕션, API |
| 1구역 | Microsoft Purview | 1 | M365 eDiscovery, 보존, KQL 검색, 내보내기 |
| 1구역 | Slack | 1 | 보존 정책, Legal Hold, Discovery API |
| 1구역 | Google Workspace | 1 | Google Vault, 보존, 검색, 내보내기 |
| 2구역 | QA | 1 | 코드와 보고서 품질 검토 |
| 2구역 | 코드 개발 | 1 | 스크립트, API 연동, 자동화 |
| 2구역 | 리서치 | 1 | 공식 문서, 규정, 사례 조사 |
| 2구역 | 기타 잡무 | 1 | 나머지 일 |
| 3구역 | 보안 | 1 | 결과물의 개인정보, 실제 회사 정보, 비밀 키 검수 |
| 3구역 | Digital Forensics | 1 | 이미징·해시, 아티팩트 분석, 타임라인, 관리 연속성 |
| 4구역 | eDiscovery | 2 | EDRM 절차 설계, 플랫폼 조율, 문서 검토(관련성·특권·민감도) |
| 4구역 | 문서 작업 | 2 | 조사 파일을 근거로 Markdown 보고서 작성 |

## 미션 진행 순서

1. 전문 부서가 조사해서 `조사-*.md`로 저장
2. 문서 작업 부서가 조사 파일만 근거로 `보고서.md` 작성
3. QA가 검토(`QA-보고서.md`), 필요하면 수정
4. 코드가 있으면 QA가 코드도 검토
5. 보안 부서가 모든 결과물 검수(`보안검수.md`), 통과한 것만 전달

사무실 규칙(`Règlement du bureau.md`)과 미션 결과물은 프로젝트 안의 `Documents/` 폴더에 저장돼요(`Documents/Missions/`). 이 폴더는 이 사무실 전용이고, `.gitignore`에 들어 있어서 저장소에 올라가지 않아요.

## 스킬

`.claude/skills/`에 스킬이 들어 있어요(버전: `skills-lock.json`).

- **글쓰기**: `i-have-adhd`, `ponytail`, `humanizer`. 서버가 시작할 때 읽어서 Max와 문서 작업 부서의 지시문에 붙여요.
- **디자인**: `impeccable`, `frontend-design`, `emil-design-eng`, `ui-ux-pro-max`, `unslop`. 이 저장소에서 Claude Code로 UI를 고칠 때 써요.

스킬을 바꾼 뒤에는 사무실을 다시 시작하세요.

## 사용법

- 오른쪽 패널의 **사무실 규칙**에 회사와 업무 맥락을 적어 두면 Max가 미션마다 먼저 읽어요. 실제 개인정보나 고객 정보는 적지 마세요.
- 로봇, 칠판, 프린터(결과물), 서가(지난 미션) 등을 클릭하면 상세 창이 열려요.
- 단축키: `H` 지난 미션, `T` 둘러보기, `F` 촬영 모드, `V` 세로 화면, `N` 낮/저녁/밤, `J` 주크박스, `M` 소리, `Esc` 닫기.
- 미션은 내 Claude 구독으로 돌아가요.

## 개발

- `npm run dev`: 핫 리로드(http://localhost:5174)
- `npm run check`: 타입 검사
- 구조와 규칙은 [CLAUDE.md](CLAUDE.md), 제품 정보는 [PRODUCT.md](PRODUCT.md)

## 라이선스와 출처

MIT([LICENSE](LICENSE)). 원본: [devlikemasta/bureau-des-agents](https://github.com/devlikemasta/bureau-des-agents).
음악과 Max의 음성(프랑스어)은 원본 프로젝트의 파일이에요(ElevenLabs Music, Google Lyria, ElevenLabs 음성). 효과음은 [ZzFX](https://github.com/KilledByAPixel/ZzFX)(MIT),
글꼴은 Pixelify Sans(OFL)와 [Pretendard](https://github.com/orioncactus/pretendard)(OFL), 아이콘은 [Lucide](https://lucide.dev)(ISC)예요.
