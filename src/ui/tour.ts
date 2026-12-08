// La visite guidée : Max présente son bureau, coin par coin, en sous-titres. La caméra suit,
// et s'il n'y a pas de mission en cours, une équipe de démonstration s'installe le temps de la visite.
import { camera, world } from '../engine/instance.ts';
import { useOffice } from '../state/store.ts';

const STEPS: { text: string; shot: [number, number, number] }[] = [
  { text: '제 사무실에 온 걸 환영해요! 저는 팀장 Max예요. 여기서는 AI 에이전트 팀이 밤낮으로 당신을 위해 일해요.', shot: [176, 186, 1.9] },
  { text: '왼쪽 위는 플랫폼 전문가들이에요. Everlaw, Microsoft Purview, Slack, Google Workspace를 한 명씩 맡아요.', shot: [56, 96, 1.7] },
  { text: '오른쪽 위에는 QA와 코드 개발, 리서치, 기타 잡무 부서가 있어요.', shot: [288, 96, 1.7] },
  { text: 'QA는 코드와 보고서를 모두 검토해요. 버그, 누락, 출처를 꼼꼼히 봐요.', shot: [264, 76, 2] },
  { text: '왼쪽 아래는 보안과 디지털 포렌식이에요. 결과물을 검수하고, 증거와 타임라인을 다뤄요.', shot: [56, 184, 1.9] },
  { text: '오른쪽 아래는 eDiscovery 전문가들과 문서 작업 부서예요. 절차를 설계하고 보고서를 써요.', shot: [264, 184, 1.8] },
  { text: '이 칠판에 미션마다 계획을 적어요. 그리고 모든 보고서는 제 책상으로 와요.', shot: [176, 46, 2.05] },
  { text: '원하는 걸 말해 주세요. 제가 팀을 꾸릴게요. 당신은 지켜보기만 하면 돼요.', shot: [176, 128, 1] },
];

let run = 0;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function startTour() {
  const id = ++run;
  const st = useOffice.getState();
  useOffice.setState({ modal: null, showFinal: false });
  const demo = !st.busySince;
  if (demo) world.demoTeam(true);
  for (let i = 0; i < STEPS.length; i++) {
    if (run !== id) return;
    const s = STEPS[i];
    camera.shot(s.shot[0], s.shot[1], s.shot[2], 60);
    useOffice.setState({ tour: { step: i, text: s.text } });
    if (i === 0 || i === STEPS.length - 1) world.chef.happyUntil = world.time + 2;
    // on laisse le temps de lire
    await wait(900 + s.text.length * 38);
    await wait(350);
  }
  if (run !== id) return;
  endTour(demo);
}

function endTour(demo: boolean) {
  useOffice.setState({ tour: null });
  camera.wide(2);
  if (demo) world.demoTeam(false);
}

export function stopTour() {
  if (!useOffice.getState().tour) return;
  run++;
  endTour(true);
}
