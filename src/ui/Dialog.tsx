// En bas de l'écran, comme dans un jeu de rôle : Max te parle (son texte s'écrit lettre par lettre),
// et tu lui réponds : au clavier ou à la voix. C'est le seul endroit où taper : une demande, et l'équipe s'y met.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ROLES } from '../../shared/activity.ts';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES, type ImageAttachment } from '../../shared/protocol.ts';
import { sfx } from '../audio/sfx.ts';
import { world } from '../engine/instance.ts';
import { robotSprite } from '../engine/robots.ts';
import { useOffice } from '../state/store.ts';
import { Icon, type IconName } from './icons.tsx';
import { tidy } from './tidy.ts';
import { dictationHelp, useDictation } from './voice.ts';

export const EXAMPLES: { label: string; icon: IconName; prompt: string }[] = [
  {
    label: '3개 플랫폼 법적 보존',
    icon: 'shield',
    prompt: '소송이 예상돼요. 직원 3명(가상 예시)에 대해 Microsoft 365, Slack, Google Workspace에서 법적 보존(Legal Hold)을 거는 절차를 플랫폼별로 정리해 줘요. 각 전문가 부서에 한 명씩 맡기고, 문서 작업 부서가 하나의 체크리스트로 합쳐 줘요.',
  },
  {
    label: 'Purview 검색 쿼리',
    icon: 'search',
    prompt: 'Purview eDiscovery(Premium)에서 특정 프로젝트 관련 메일과 Teams 메시지를 찾는 KQL 검색 쿼리를 만들어 줘요. 날짜 범위, 참여자, 키워드 예시를 넣고, 주의할 점도 알려 줘요.',
  },
  {
    label: 'Slack 내보내기 스크립트',
    icon: 'message',
    prompt: 'Slack Discovery API로 특정 채널과 사용자의 메시지를 기간별로 내보내는 Python 스크립트를 만들어 줘요. 코드 리뷰 부서가 보안과 데이터 무결성 관점에서 검토해 줘요.',
  },
  {
    label: 'eDiscovery 플랫폼 비교',
    icon: 'table',
    prompt: 'Microsoft Purview, Slack, Google Vault의 eDiscovery 기능(보존, 검색, 내보내기, 라이선스 조건)을 비교표로 정리해 줘요. 공식 문서 출처를 꼭 붙여 줘요.',
  },
];

const stripMd = (s: string) =>
  tidy(s).replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>]+/g, '').replace(/^\s*[-•]\s+/gm, '• ').replace(/\n{2,}/g, '\n').trim();

/** Le texte de Max, qui s'écrit lettre par lettre, avec un petit « bip » (comme dans les vieux jeux). */
function useTypewriter(text: string, cps = 55) {
  const [n, setN] = useState(0);
  const shown = useRef('');
  useEffect(() => {
    // si le nouveau texte prolonge celui qui s'affiche, on continue ; sinon on recommence
    if (!text.startsWith(shown.current)) setN(0);
  }, [text]);
  useEffect(() => {
    if (n >= text.length) return;
    const t = setTimeout(() => {
      const step = text.length - n > 260 ? 8 : 2;
      setN((x) => Math.min(text.length, x + step));
      if (n % 6 === 0) sfx('blip', 0.85 + Math.random() * 0.3);
    }, (1000 / cps) * 2);
    return () => clearTimeout(t);
  }, [n, text, cps]);
  const out = text.slice(0, Math.min(n, text.length));
  shown.current = out;
  return { out, done: n >= text.length };
}

/** Le visage de Max, en grand, qui cligne des yeux (et sourit quand c'est fini). */
function Portrait({ happy }: { happy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    let blink = 0;
    const draw = () => {
      const chef = world.chef;
      const eyes = happy ? 'happy' : blink > 0 ? 'blink' : chef.eyes === 'blink' ? 'open' : chef.eyes === 'happy' ? 'happy' : chef.eyes;
      g.clearRect(0, 0, 64, 64);
      g.drawImage(robotSprite('chef', 'stand', 'down', 0, eyes), 2, 0, 16, 16, 0, 0, 64, 64);
      if (blink > 0) blink--;
      else if (Math.random() < 0.02) blink = 2;
    };
    draw();
    const t = setInterval(draw, 120);
    return () => clearInterval(t);
  }, [happy]);
  return <canvas ref={ref} width={64} height={64} className="portrait" />;
}

export function Dialog() {
  const connection = useOffice((s) => s.connection);
  const claude = useOffice((s) => s.claude);
  const mission = useOffice((s) => s.mission);
  const busy = useOffice((s) => s.busySince !== null);
  const replaying = useOffice((s) => s.replaying);
  const chef = useOffice((s) => s.chef);
  const final = useOffice((s) => s.final);
  const tour = useOffice((s) => s.tour);

  let text: string;
  if (tour) text = tour.text;
  else if (connection === 'offline') text = 'Claude Code에 연결되지 않았어요. 사무실 폴더에서 « npm start »를 실행해 주세요. 그럼 바로 일을 시작할게요.';
  else if (claude && !claude.found) text = '이 컴퓨터에서 Claude Code를 찾을 수 없어요. 먼저 설치하고(claude.com/claude-code) 로그인한 다음, 사무실을 다시 실행해 주세요.';
  else if (!mission) text = '안녕하세요! 저는 이 사무실의 팀장 Max예요. 필요한 걸 말해 주세요. 제가 팀을 꾸려서, 눈앞에서 바로 일할게요.';
  else if (chef.typing) text = stripMd(chef.typing);
  else if (final && !busy) text = stripMd(final.text) || (final.ok ? '다 됐어요!' : '미션을 멈췄어요.');
  else if (chef.say) text = stripMd(chef.say);
  else text = busy ? '요청을 읽고 있어요…' : '';

  const { out } = useTypewriter(text);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [out]);

  return (
    <footer className="dialog">
      <div className="dialog-box">
        <div className="dialog-face"><Portrait happy={!!final?.ok && !busy} /></div>
        <div className="dialog-main">
          <div className="dialog-name"><b>Max</b><span>프로젝트 매니저</span>{replaying && <em className="pill replay">다시 보기</em>}</div>
          <div className="dialog-text" ref={box}>{out}<span className="caret" /></div>
        </div>
      </div>
      <Composer />
    </footer>
  );
}

export function AskBar() {
  const asks = useOffice(useShallow((s) => Object.values(s.asks)));
  const agents = useOffice((s) => s.agents);
  const send = useOffice((s) => s.send);
  const a = asks[0];
  if (!a) return null;
  const who = a.who === 'chef' ? 'Max' : agents[a.who]?.name ?? '어떤 에이전트';
  const role = a.who === 'chef' ? 'chef' : agents[a.who]?.role ?? 'renfort';
  const answer = (allow: boolean) => { sfx(allow ? 'yes' : 'no'); send({ t: 'answer', requestId: a.requestId, allow }); };
  return (
    <div className="askbar" role="alertdialog" aria-label="권한 요청">
      <div className="askbar-head">
        <Icon name="shieldAlert" size={16} />
        <span><b style={{ color: ROLES[role].color }}>{who}</b>의 허락이 필요해요{asks.length > 1 ? ` (대기 ${asks.length - 1}건 더)` : ''}</span>
      </div>
      <div className="askbar-label">{a.label}</div>
      {!a.full && a.detail && <pre className="askbar-detail">{a.detail}</pre>}
      <div className="askbar-actions">
        <button className="btn" onClick={() => answer(false)}>거절</button>
        <button className="btn primary" onClick={() => answer(true)}>허락</button>
      </div>
    </div>
  );
}

function Composer() {
  const mission = useOffice((s) => s.mission);
  const busy = useOffice((s) => s.busySince !== null);
  const replaying = useOffice((s) => s.replaying);
  const send = useOffice((s) => s.send);
  const draft = useOffice((s) => s.draft);
  const demo = useOffice((s) => s.connection === 'demo');
  const [text, setText] = useState('');
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const textRef = useRef(text);
  textRef.current = text;

  /** Joindre des images (bouton, coller, glisser-déposer) : formats lus par Claude, 5 Mo et 6 images au plus. */
  const addImages = async (files: File[]) => {
    const { toast } = useOffice.getState();
    const picked = files.filter((f) => f.type.startsWith('image/'));
    if (!picked.length) return;
    const ok = picked.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= MAX_IMAGE_BYTES);
    if (ok.length < picked.length) toast('error', `PNG, JPG, GIF, WEBP 이미지만, 한 장에 ${MAX_IMAGE_BYTES / 1024 / 1024}MB까지 붙일 수 있어요.`);
    const read = await Promise.all(ok.map(async (f): Promise<ImageAttachment> => {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { name: f.name || 'image', mime: f.type, data: btoa(bin) };
    }));
    setImages((cur) => {
      const next = [...cur, ...read];
      if (next.length > MAX_IMAGES) toast('error', `이미지는 한 번에 ${MAX_IMAGES}장까지 보낼 수 있어요.`);
      return next.slice(0, MAX_IMAGES);
    });
  };

  // un exemple choisi ailleurs (ou « demander une retouche ») remplit la zone de texte
  useEffect(() => {
    if (!draft) return;
    setText(draft === ' ' ? '' : draft);
    useOffice.setState({ draft: '' });
    setTimeout(() => area.current?.focus(), 30);
  }, [draft]);

  const getBase = useCallback(() => textRef.current, []);
  const dict = useDictation(getBase, setText);

  const mode: 'new' | 'steer' | 'retouch' = !mission ? 'new' : busy ? 'steer' : 'retouch';
  const placeholder = mode === 'new'
    ? 'Max에게 원하는 걸 말해 주세요… (예: Purview에서 직원 3명 메일에 법적 보존 거는 절차 정리해 줘)'
    : mode === 'steer' ? 'Max에게 덧붙일 말이 있나요? 다음 단계 사이에 읽을 거예요.' : 'Max에게 수정을 부탁하거나… 새 미션을 시작해 보세요.';

  const canSend = (!!text.trim() || images.length > 0) && !replaying;
  const submit = () => {
    if (!canSend) return;
    const t = text.trim();
    if (dict.listening) dict.stop();
    sfx('send');
    const imgs = images.length ? images : undefined;
    if (mode === 'new') send({ t: 'start', prompt: t, images: imgs });
    else send({ t: 'say', text: t, images: imgs });
    setText('');
    setImages([]);
  };

  return (
    <div
      className={`composer ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => { if (!replaying && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (!replaying) void addImages([...e.dataTransfer.files]); }}
    >
      {images.length > 0 && (
        <div className="attachments">
          {images.map((img, i) => (
            <figure key={i} className="attachment" title={img.name}>
              <img src={`data:${img.mime};base64,${img.data}`} alt={img.name} />
              <button aria-label={`${img.name} 빼기`} onClick={() => setImages((cur) => cur.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>
            </figure>
          ))}
        </div>
      )}
      <div className={`composer-row ${dict.listening ? 'listening' : ''}`}>
        <textarea
          ref={area}
          value={text}
          rows={2}
          placeholder={demo ? '데모 버전이에요. 진짜 버전은 내 컴퓨터에서 Claude Code로 돌아가요.' : replaying ? '다시 보는 중…' : placeholder}
          disabled={replaying}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
            if (files.length) { e.preventDefault(); void addImages(files); }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
          }}
        />
        <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={(e) => { void addImages([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <button className="mic" title="이미지 첨부 (붙여넣기, 끌어다 놓기도 돼요)" aria-label="이미지 첨부" disabled={replaying} onClick={() => picker.current?.click()}>
          <Icon name="paperclip" size={18} />
        </button>
        <button
          className={`mic ${dict.listening ? 'on' : ''}`}
          title={dict.listening ? '받아쓰기 멈추기' : '말로 입력하기 (한국어)'}
          aria-label="말로 입력하기"
          disabled={replaying}
          onClick={() => (dict.listening ? dict.stop() : dict.start())}
        >
          <Icon name="mic" size={18} />
        </button>
        {busy && !replaying ? (
          <>
            {canSend && <button className="btn primary send" onClick={submit}><Icon name="arrowUp" size={15} />보내기</button>}
            <button className="btn stop" onClick={() => { sfx('click'); send({ t: 'stop' }); }}><Icon name="stop" size={14} />멈추기</button>
          </>
        ) : (
          <button className="btn primary send" disabled={!canSend} onClick={submit}>
            <Icon name="arrowUp" size={15} />{mode === 'new' ? '시작하기' : '보내기'}
          </button>
        )}
        {mode === 'retouch' && !replaying && (
          <button className="btn ghost" title="이 미션을 정리하고 처음부터 다시 시작해요" onClick={() => { sfx('click'); send({ t: 'new' }); }}><Icon name="plus" size={15} />새 미션</button>
        )}
      </div>
      {dict.problem && (
        <div className="hint" onClick={dict.clearProblem}>{dictationHelp(dict.problem)}</div>
      )}
    </div>
  );
}
