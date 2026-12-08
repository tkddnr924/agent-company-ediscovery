// La barre du haut : le nom du bureau, la mission en cours et son chrono, les compteurs (agents,
// recherches, pages lues, rendus), l'énergie de ton abonnement, et les réglages d'affichage.
import { useEffect, useState } from 'react';
import { sfx } from '../audio/sfx.ts';
import { applySound } from '../audio/sound.ts';
import { replaySpeed, stopReplay } from '../net/link.ts';
import { savePref, useOffice, type OfficeState, type Tod } from '../state/store.ts';
import { fmtClock } from './format.ts';
import { Icon, type IconName } from './icons.tsx';
import { startTour } from './tour.ts';

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size }} aria-hidden="true">
      <span className="logo-visor"><i /><i /></span>
    </span>
  );
}

function useTick(on: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setN((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [on]);
}

const TOD_NEXT: Record<Tod, Tod> = { auto: 'day', day: 'evening', evening: 'night', night: 'auto' };
const TOD_ICON: Record<Tod, IconName> = { auto: 'clock', day: 'sun', evening: 'sunset', night: 'moon' };
const TOD_LABEL: Record<Tod, string> = { auto: '내 Mac 시간', day: '낮', evening: '저녁', night: '밤' };
const STATUS_LABEL = { live: '진행 중', done: '완료', error: '오류', stopped: '멈춤' } as const;

function Tool({ icon, label, on, onClick }: { icon: IconName; label: string; on?: boolean; onClick: () => void }) {
  return (
    <button className={`icon-btn ${on ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={onClick}>
      <Icon name={icon} size={17} />
    </button>
  );
}

export function TopBar() {
  const mission = useOffice((s) => s.mission);
  const busySince = useOffice((s) => s.busySince);
  const workMs = useOffice((s) => s.workMs);
  const stats = useOffice((s) => s.stats);
  const files = useOffice((s) => s.files.length);
  const plan = useOffice((s) => s.plan);
  const quota = useOffice((s) => s.quota);
  const replaying = useOffice((s) => s.replaying);
  const connection = useOffice((s) => s.connection);
  const final = useOffice((s) => s.final);
  const vertical = useOffice((s) => s.vertical);
  const filming = useOffice((s) => s.filming);
  const sound = useOffice((s) => s.sound);
  const tod = useOffice((s) => s.tod);
  const musicOn = useOffice((s) => s.music.playing);
  useTick(busySince !== null);
  const elapsed = workMs + (busySince ? Date.now() - busySince : 0);
  const done = plan.filter((p) => p.status === 'completed').length;
  const current = plan.find((p) => p.status === 'in_progress') ?? plan.find((p) => p.status === 'pending');

  const status = !mission ? null : busySince ? 'live' : final?.ok ? 'done' : mission.status === 'error' ? 'error' : 'stopped';
  const toggle = (k: 'vertical' | 'filming' | 'sound') => {
    sfx('click');
    const v = !useOffice.getState()[k];
    useOffice.setState({ [k]: v });
    if (k !== 'filming') savePref(k, v);
    if (k === 'sound') applySound(v);
  };
  const open = (patch: Partial<OfficeState>) => { sfx('open'); useOffice.setState(patch); };

  return (
    <header className="topbar">
      <div className="brand">
        <Logo />
        <b>(Virtual) Digital Forensics &amp; eDiscovery</b>
        {connection === 'demo' && <span className="tag-soft">데모</span>}
      </div>

      <div className="mission-head">
        <span className="crumb-sep" aria-hidden="true">/</span>
        {mission ? (
          <>
            <span className="mission-title" title={mission.prompt}>{mission.title}</span>
            {status && <span className={`status ${status}`}><i />{STATUS_LABEL[status]}</span>}
            <span className="timer" title="작업 시간">{fmtClock(elapsed)}</span>
            {plan.length > 0 && (
              <span className="plan-step" title={current?.text ?? ''}>
                <b>{done}/{plan.length}</b>{current && busySince ? ` ${current.text}` : ' 단계'}
              </span>
            )}
          </>
        ) : <span className="muted">진행 중인 미션이 없어요</span>}
      </div>

      {mission && (
        <div className="stats">
          <span title="부른 에이전트"><Icon name="bot" size={14} />{stats.agents}</span>
          <span title="인터넷 검색"><Icon name="search" size={14} />{stats.searches}</span>
          <span title="읽은 웹페이지"><Icon name="globe" size={14} />{stats.pages}</span>
          <span title="결과물 파일"><Icon name="fileText" size={14} />{files}</span>
        </div>
      )}

      {replaying && (
        <div className="replay-bar">
          <span>다시 보기</span>
          {[1, 2, 4].map((x) => <button key={x} onClick={() => replaySpeed(x)}>×{x}</button>)}
          {connection !== 'demo' && <button onClick={() => { sfx('click'); stopReplay(); }}>나가기</button>}
        </div>
      )}

      <div className="tools">
        {quota && (
          <span className="energy" title={`5시간 구독 사용량: ${Math.round(quota.fiveHour * 100)}% 사용`}>
            <Icon name="zap" size={14} />
            <span className="energy-bar"><i style={{ width: `${Math.max(3, 100 - quota.fiveHour * 100)}%` }} /></span>
          </span>
        )}
        <div className="tool-group">
          <Tool icon="map" label="둘러보기: Max가 사무실을 소개해요 (T)" onClick={() => void startTour()} />
          <Tool icon="users" label="팀 전체: 직무, 도구, 기록" onClick={() => open({ modal: { kind: 'team' } })} />
          <Tool icon="history" label="지난 미션 (H)" onClick={() => open({ historyOpen: true })} />
        </div>
        <div className="tool-group">
          <Tool icon="music" label="주크박스 (J)" on={musicOn} onClick={() => open({ modal: { kind: 'jukebox' } })} />
          <Tool icon={TOD_ICON[tod]} label={`사무실 시간: ${TOD_LABEL[tod]} (N)`} onClick={() => { sfx('click'); const n = TOD_NEXT[tod]; useOffice.setState({ tod: n }); savePref('tod', n); }} />
          <Tool icon={sound ? 'volume' : 'mute'} label={sound ? '소리 끄기 (M)' : '소리 켜기 (M)'} onClick={() => toggle('sound')} />
        </div>
        <div className="tool-group">
          <Tool icon="phone" label="9:16 세로 화면, 릴스 촬영용 (V)" on={vertical} onClick={() => toggle('vertical')} />
          <Tool icon="video" label="촬영 모드: 사무실과 Max만 보여요 (F)" on={filming} onClick={() => toggle('filming')} />
          <Tool icon="sliders" label="설정" onClick={() => open({ settingsOpen: true })} />
        </div>
      </div>
    </header>
  );
}
