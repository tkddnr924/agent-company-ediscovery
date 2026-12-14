// En bas de l'écran, comme dans un jeu de rôle : Max te parle (son texte s'écrit lettre par lettre),
// et tu lui réponds : au clavier. C'est le seul endroit où taper : une demande, et l'équipe s'y met.
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ROLES } from '../../shared/activity.ts';
import { MAX_ATTACHMENTS, MAX_UPLOAD_BYTES, type Upload } from '../../shared/protocol.ts';
import { sfx } from '../audio/sfx.ts';
import { world } from '../engine/instance.ts';
import { robotSprite } from '../engine/robots.ts';
import { useOffice } from '../state/store.ts';
import { fmtSize } from './format.ts';
import { fileIcon, Icon } from './icons.tsx';
import { tidy } from './tidy.ts';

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
  const devin = useOffice((s) => s.devin);
  const mission = useOffice((s) => s.mission);
  const busy = useOffice((s) => s.busySince !== null);
  const replaying = useOffice((s) => s.replaying);
  const chef = useOffice((s) => s.chef);
  const final = useOffice((s) => s.final);
  const tour = useOffice((s) => s.tour);

  let text: string;
  if (tour) text = tour.text;
  else if (connection === 'offline') text = 'Devin CLI에 연결되지 않았어요. 사무실 폴더에서 « npm start »를 실행해 주세요. 그럼 바로 일을 시작할게요.';
  else if (devin && !devin.found) text = '이 컴퓨터에서 Devin CLI를 찾을 수 없어요. Devin Desktop에서 Cmd+Shift+P → « Install Devin CLI »를 실행하고, 터미널에서 « devin auth login »으로 로그인한 다음 사무실을 다시 실행해 주세요.';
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

/** Un fichier joint dans la zone de saisie : il part au serveur tout de suite (les archives y sont décompressées). */
interface Pending { key: number; name: string; size: number; preview?: string; abort: AbortController; up?: Upload; error?: string; unlocking?: boolean }

let pendingSeq = 0;

/** Envoie un fichier au pont (corps brut) : il le garde jusqu'au message. */
async function uploadFile(file: File, signal: AbortSignal): Promise<Upload> {
  const r = await fetch(`/upload?name=${encodeURIComponent(file.name || 'file')}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal,
  });
  const j = await r.json().catch(() => ({})) as Partial<Upload> & { error?: string };
  if (!r.ok) throw new Error(j.error || '파일을 올리지 못했어요.');
  return j as Upload;
}

/** La petite ligne sous le nom d'un fichier joint. */
function pendingInfo(p: Pending) {
  if (p.error) return p.error;
  if (!p.up) return '올리는 중…';
  if (p.up.locked) return `${p.up.error} 암호를 넣으면 풀어요.`;
  if (p.up.kind === 'archive') return p.up.error ? `압축 해제 실패 · ${p.up.error}` : `압축 풀림 · 파일 ${p.up.files ?? 0}개`;
  return fmtSize(p.size);
}

function Composer() {
  const mission = useOffice((s) => s.mission);
  const busy = useOffice((s) => s.busySince !== null);
  const replaying = useOffice((s) => s.replaying);
  const send = useOffice((s) => s.send);
  const draft = useOffice((s) => s.draft);
  const demo = useOffice((s) => s.connection === 'demo');
  const [text, setText] = useState('');
  const [items, setItems] = useState<Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const noAttach = replaying || demo;

  const patch = (key: number, p: Partial<Pending>) => setItems((cur) => cur.map((it) => (it.key === key ? { ...it, ...p } : it)));

  /** Joindre des fichiers (bouton, coller, glisser-déposer n'importe où) : tout type, archives décompressées par le pont. */
  const addFiles = (files: File[]) => {
    if (noAttach || !files.length) return;
    const { toast } = useOffice.getState();
    const room = Math.max(0, MAX_ATTACHMENTS - items.length);
    if (files.length > room) toast('error', `파일은 한 번에 ${MAX_ATTACHMENTS}개까지 보낼 수 있어요.`);
    for (const file of files.slice(0, room)) {
      if (file.size > MAX_UPLOAD_BYTES) { toast('error', `${file.name}: 파일 하나는 ${MAX_UPLOAD_BYTES / 1024 ** 3}GB까지 보낼 수 있어요.`); continue; }
      const key = ++pendingSeq;
      const abort = new AbortController();
      const preview = file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(file.name) ? URL.createObjectURL(file) : undefined;
      setItems((cur) => [...cur, { key, name: file.name || 'file', size: file.size, preview, abort }]);
      uploadFile(file, abort.signal).then(
        (up) => patch(key, { up }),
        (e: unknown) => { if (!abort.signal.aborted) patch(key, { error: e instanceof Error && e.message !== 'Failed to fetch' ? e.message : '파일을 올리지 못했어요.' }); },
      );
    }
  };
  const addRef = useRef(addFiles);
  addRef.current = addFiles;

  /** Le mot de passe d'une archive chiffrée : le pont la décompresse avec, sans le garder. */
  const unlock = async (p: Pending, password: string) => {
    if (!p.up || !password) return;
    patch(p.key, { unlocking: true });
    try {
      const r = await fetch(`/upload/unlock?id=${p.up.id}`, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: password });
      const j = await r.json().catch(() => ({})) as Partial<Upload> & { error?: string };
      if (!r.ok) throw new Error(j.error || '암호를 확인하지 못했어요.');
      patch(p.key, { up: j as Upload, unlocking: false });
    } catch (e) {
      patch(p.key, { unlocking: false });
      useOffice.getState().toast('error', e instanceof Error ? e.message : '암호를 확인하지 못했어요.');
    }
  };

  const remove = (p: Pending) => {
    p.abort.abort();
    if (p.preview) URL.revokeObjectURL(p.preview);
    // déjà reçu : le pont l'oublie tout de suite
    if (p.up) void fetch(`/upload?id=${p.up.id}`, { method: 'DELETE' }).catch(() => {});
    setItems((cur) => cur.filter((it) => it.key !== p.key));
  };

  // Glisser des fichiers n'importe où dans la fenêtre : ils vont dans la zone de saisie
  // (sinon le navigateur ouvrirait le fichier à la place du bureau).
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); setDragging(true); };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      const dt = e.dataTransfer!;
      const folders = new Set([...dt.items].map((i) => i.webkitGetAsEntry()).filter((en) => en?.isDirectory).map((en) => en!.name));
      if (folders.size) useOffice.getState().toast('error', '폴더는 바로 넣을 수 없어요. 압축(zip, 7z)해서 넣어 주세요.');
      addRef.current([...dt.files].filter((f) => !folders.has(f.name)));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  // un exemple choisi ailleurs (ou « demander une retouche ») remplit la zone de texte
  useEffect(() => {
    if (!draft) return;
    setText(draft === ' ' ? '' : draft);
    useOffice.setState({ draft: '' });
    setTimeout(() => area.current?.focus(), 30);
  }, [draft]);

  const mode: 'new' | 'steer' | 'retouch' = !mission ? 'new' : busy ? 'steer' : 'retouch';
  const placeholder = mode === 'new'
    ? 'Max에게 원하는 걸 말해 주세요… (예: Purview에서 직원 3명 메일에 법적 보존 거는 절차 정리해 줘)'
    : mode === 'steer' ? 'Max에게 덧붙일 말이 있나요? 다음 단계 사이에 읽을 거예요.' : 'Max에게 수정을 부탁하거나… 새 미션을 시작해 보세요.';

  const uploading = items.some((p) => (!p.up && !p.error) || p.unlocking);
  const ready = items.filter((p) => p.up);
  const canSend = (!!text.trim() || ready.length > 0) && !uploading && !replaying;
  const submit = () => {
    if (!canSend) return;
    const t = text.trim();
    sfx('send');
    const attachments = ready.length ? ready.map((p) => p.up!.id) : undefined;
    if (mode === 'new') send({ t: 'start', prompt: t, attachments });
    else send({ t: 'say', text: t, attachments });
    for (const p of items) if (p.preview) URL.revokeObjectURL(p.preview);
    setText('');
    setItems([]);
  };

  return (
    <div className={`composer ${dragging && !noAttach ? 'dragging' : ''}`}>
      {dragging && !noAttach && <div className="drop-hint"><Icon name="paperclip" size={14} />여기에 놓으면 첨부돼요. zip, 7z는 자동으로 풀어요.</div>}
      {items.length > 0 && (
        <div className="attachments">
          {items.map((p) => (p.preview && !p.error ? (
            <figure key={p.key} className={`attachment ${p.up ? '' : 'loading'}`} title={p.name}>
              <img src={p.preview} alt={p.name} />
              <button aria-label={`${p.name} 빼기`} onClick={() => remove(p)}><Icon name="x" size={12} /></button>
            </figure>
          ) : (
            <div key={p.key} className={`attachment chip ${p.up ? '' : 'loading'} ${p.up?.locked ? 'locked' : p.error || p.up?.error ? 'failed' : ''}`} title={p.name}>
              <span className="file-icon"><Icon name={p.up?.locked ? 'lock' : fileIcon(p.name.split('.').pop()?.toLowerCase() ?? '')} size={15} /></span>
              <span className="chip-id"><b>{p.name}</b><span>{pendingInfo(p)}</span></span>
              {p.up?.locked && (
                <form className="unlock" onSubmit={(e) => { e.preventDefault(); void unlock(p, String(new FormData(e.currentTarget).get('pw') ?? '')); }}>
                  <input name="pw" type="password" placeholder="압축 암호" autoComplete="off" autoFocus disabled={p.unlocking} aria-label={`${p.name} 암호`} />
                  <button type="submit" className="btn small primary" disabled={p.unlocking}>{p.unlocking ? '푸는 중…' : '풀기'}</button>
                </form>
              )}
              <button aria-label={`${p.name} 빼기`} onClick={() => remove(p)}><Icon name="x" size={12} /></button>
            </div>
          )))}
        </div>
      )}
      <div className="composer-row">
        <textarea
          ref={area}
          value={text}
          rows={2}
          placeholder={demo ? '데모 버전이에요. 진짜 버전은 내 컴퓨터에서 Devin CLI로 돌아가요.' : replaying ? '다시 보는 중…' : placeholder}
          disabled={replaying}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (files.length) { e.preventDefault(); addFiles(files); }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
          }}
        />
        <input ref={picker} type="file" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <button className="mic" title="파일 첨부: 이미지, 문서, zip·7z 압축 파일 (붙여넣기, 끌어다 놓기도 돼요)" aria-label="파일 첨부" disabled={noAttach} onClick={() => picker.current?.click()}>
          <Icon name="paperclip" size={18} />
        </button>
        {busy && !replaying ? (
          <>
            {(canSend || uploading) && <button className="btn primary send" disabled={!canSend} onClick={submit}><Icon name="arrowUp" size={15} />보내기</button>}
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
    </div>
  );
}
