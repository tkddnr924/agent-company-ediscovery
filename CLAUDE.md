# 에이전트 사무실 (eDiscovery): Claude Code 작업 노트

진짜 Devin CLI 하위 에이전트들이 픽셀 아트 사무실에서 eDiscovery 업무를 하는 모습을 보여 주는 내부용 도구예요.
[Le Bureau des agents](https://github.com/devlikemasta/bureau-des-agents)(MIT)를 바탕으로 한국어, eDiscovery 부서, 새 UI로 바꿨어요.
코드를 고치기 전에 이 파일과 `PRODUCT.md`를 먼저 읽으세요.

## 명령

- `npm install`, `npm start`: Node 확인, 클라이언트 빌드, http://localhost:4848 서버 실행, 브라우저 열기.
- `npm run dev`: 서버 + Vite 핫 리로드(http://localhost:5174).
- `npm run check`: 타입 검사(클라이언트, 서버). `npm run build`: 빌드. 둘 다 통과해야 해요.
- 환경 변수: `PORT`(서버 포트), `BUREAU_DIR`(데이터 폴더, 기본값은 프로젝트 안 `Documents/`, git에서 제외).

Node 22.18 이상이 서버 TypeScript를 바로 실행해요(타입 제거). `server/`와 `shared/`에서는 import에 `.ts` 확장자를 붙이고,
`enum`, `namespace`, 매개변수 프로퍼티처럼 실제 컴파일이 필요한 문법은 쓰지 마세요.

## 구조

- **`server/devin.ts`**: `devin acp` 프로세스와 JSON-RPC(ACP) 연결(`DevinProcess`), ACP 업데이트를 사무실 이벤트로 바꾸는 `Normalizer`.
  `run_subagent` 호출 = 팀원 출근(hire), `subagent_update`의 자식 세션 = 그 팀원의 작업, `plan` = 계획, `session/request_permission` = 권한 말풍선.
- **`server/team.ts`**: 부서(하위 에이전트) 정의, 각 부서의 지시문, Max(프로젝트 매니저)의 지시문과 일하는 순서.
  `writeTeamFiles()`가 미션 폴더에 `.devin/agents/<type>.md`(부서 프로필)와 `.devin/config.json`(권한, 설정 가져오기 끔)을 써요.
  부서 지시문과 순서를 바꾸려면 여기를 고쳐요.
- **`server/attach.ts`**: 첨부 파일. 브라우저가 `POST /upload?name=`으로 먼저 올리면 `.bureau/uploads/<id>/`에 두고, 압축 파일(zip, 7z, rar, tar)은 바로 풀어요. 암호가 걸리면 칩에 암호 칸이 뜨고 `POST /upload/unlock?id=`로 다시 풀어요(암호는 저장 안 함).
  ZIP은 Node로 직접 읽고(CP949 이름, CRC 확인), 나머지는 7-Zip → bsdtar/tar → unzip 순서로 써요. 메시지를 보내면 미션 폴더 `첨부/`로 옮기고 Max에게 목록을 줘요.
  `첨부/`는 결과물 감시에서 빠지고, 패널의 "첨부" 섹션에 보여요.
- **`shared/activity.ts`**: 부서 이름, 색, 하위 에이전트 타입, Devin 도구 목록(`ROLE_TOOLS`), 로봇 이름, 도구 호출 → 말풍선(`describeTool`).
- **`shared/protocol.ts`**: 서버와 브라우저 사이 메시지, `Role` 타입.
- **`src/engine/`**: 픽셀 아트 사무실(캔버스 352 × 256). 부서 구역과 책상은 `layout.ts`, 간판은 `room.ts`/`hits.ts`,
  책상 소품은 `furniture.ts`, 로봇 액세서리는 `robots.ts`.
- **`src/ui/`**: React 화면. 아이콘은 `icons.tsx`(Lucide 경로) 하나만 써요. 이모지를 아이콘으로 쓰지 마세요.
- **`src/styles.css`**: 화면 바깥 UI. **`src/office.css`**: 사무실 위에 뜨는 말풍선, 태그(사무실 범위).

## 부서와 작업 흐름

부서: Everlaw, Microsoft Purview, Slack, Google Workspace, QA(코드·문서 검토, 내부 키 `review`), 코드 개발, 리서치, 기타 잡무,
보안, Digital Forensics(각 1자리), eDiscovery, 문서 작업(각 2자리).

문서 미션 순서(Max 지시문에 있음):
1. 전문 부서가 조사해서 `조사-*.md`로 저장
2. 문서 작업 부서가 조사 파일만 근거로 `보고서.md` 작성
3. QA가 `QA-보고서.md`로 검토, 필요하면 문서 작업 부서가 수정
4. 코드가 있으면 QA가 코드도 검토
5. 보안 부서가 모든 결과물의 개인정보, 실제 회사 정보, 비밀 키를 검수(`보안검수.md`). 통과한 것만 전달

결과물은 Markdown(.md)으로 만들어요.

새 부서를 추가할 때 함께 고칠 곳: `shared/protocol.ts`(Role), `shared/activity.ts`(ROLES, ROLE_TOOLS, NAMES),
`server/team.ts`(TEAM, Max 지시문의 팀 목록), `src/engine/layout.ts`(ZONES, desk), `src/engine/room.ts`·`hits.ts`(간판),
`src/ui/Rooms.tsx`·`Strips.tsx`(부서 목록). 간판은 3×5 픽셀 글꼴이라 영문 대문자만 돼요.

## 스킬 (`.claude/skills/`)

- 부서 프로필에는 스킬이 자동으로 붙지 않아요. 그래서 `server/team.ts`가 서버 시작 때 SKILL.md를 읽어
  지시문에 붙이고, 참고 파일을 읽을 수 있게 `.devin/config.json`에서 `.claude/skills/` 읽기를 허용해요. 스킬을 바꾸면 서버를 다시 시작하세요.
- **글쓰기 스킬**: `i-have-adhd`, `ponytail`, `humanizer` → Max와 문서 작업 부서(`TEAM` 항목의 `writing: true`).
- **업무 스킬**(`ROLE_SKILLS`): Purview `purview-ediscovery`, `purview-audit`, `purview-for-m365`, `kql` ·
  eDiscovery `legal-hold`, `privilege-log-review`, `legal-risk-assessment` · Forensics `acquiring-disk-image-with-dd-and-dcfldd`,
  `incident-response` · 보안 `security-review`, `pii-detect` · QA `code-review` · 문서 작업 `legal-writing`, `docx` ·
  코드 `powershell-master`. 부서를 부를 때마다 이 내용이 들어가서 토큰이 늘어요.
- **find-skills**: 부서에 맞는 스킬을 찾을 때 써요(`npx skills find <키워드>`).
- **디자인 스킬**: `impeccable`, `frontend-design`, `emil-design-eng`, `ui-ux-pro-max`, `unslop`. 이 저장소의 UI를 고칠 때 써요.
  디자인 방향은 "카테고리 표준"(Linear, Vercel, Raycast 수준)이에요. 제품 정보는 `PRODUCT.md`.
- 스킬 버전은 `skills-lock.json`에 있어요. 업데이트: `npx skills update`.

## 규칙

- **한국어, 해요체, 짧은 문장**: 사용자가 읽는 모든 글.
- **사무실 픽셀 아트는 바꾸지 않아요**(사용자가 만족함). UI 변경은 바깥 화면만.
- **UI**: 강조색은 파란색 하나(`--accent`), 글꼴은 Pretendard. 그라데이션, 번짐 효과, 이모지 아이콘 금지.
- **전체 경로나 사용자 이름을 화면에 보이지 않기**: `tidy()`(`src/ui/tidy.ts`), `tilde()`(`src/ui/format.ts`).
- **가볍게**: 미션 중 최대 24fps, 대기 중 8fps, 탭이 숨으면 그리지 않음. 무거운 라이브러리 금지.
- **보안**: 서버는 127.0.0.1에서만 듣고 WebSocket origin을 확인해요. 팀은 부서별 도구만 쓰고(`allowed-tools`), 폴더 밖 쓰기와
  위험한 명령은 Devin 권한 모드가 사용자에게 물어봐요. 만든 사이트는 `/apercu/` 샌드박스(CSP `sandbox`)에서 보여요. 결과물에 실제 개인정보나 회사 정보를 넣지 않아요.
- **zustand**: 새 배열이나 객체를 돌려주는 셀렉터는 `useShallow`를 써요.

## Devin 없이 테스트하기

ACP 형식(필드 이름, `run_subagent` 입력, 서브에이전트 이벤트)은 문서 기준으로 맞췄고 실제 Devin으로는 아직 검증하지 않았어요.
`Normalizer`는 이름이 다른 필드도 받아들이게 되어 있어요. 실제 Devin에서 말풍선이나 출근이 이상하면 `server/devin.ts`부터 보세요.

녹화된 미션은 그대로 다시 재생돼요(`H` → 다시 재생). 브라우저 콘솔의 `window.__bureau`로 스토어, 월드, 카메라,
`playReplay(mission, log, speed)`에 접근할 수 있어요. 데모 미션은 `public/demo/mission.json`(원본 프랑스어 녹화)이에요.
