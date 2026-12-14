// Le panneau de droite : le plan de Max, l'équipe au travail (ce que chacun fait, son rapport),
// les rendus (les fichiers produits) et le fil de ce qui se passe. Sans mission : comment ça marche.
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ROLES } from '../../shared/activity.ts';
import type { Role } from '../../shared/protocol.ts';
import { sfx } from '../audio/sfx.ts';
import { robotSprite } from '../engine/robots.ts';
import { teamList, useOffice, type AgentView } from '../state/store.ts';
import { fmtDate, fmtDuration, tilde } from './format.ts';
import { ACT_ICON, Icon } from './icons.tsx';
import { FileActions } from './Rooms.tsx';
import { tidy } from './tidy.ts';

export function Avatar({ role, size = 32 }: { role: Role; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 20, 24);
    g.drawImage(robotSprite(role, 'stand', 'down', 0, 'open'), 0, 0);
  }, [role]);
  return <canvas ref={ref} width={20} height={24} className="avatar" style={{ width: size * (20 / 24), height: size }} />;
}

/** Le nom d'un métier, précédé de sa couleur (la même que son coin dans le bureau). */
export function RoleName({ role }: { role: Role }) {
  return <span className="role-name" style={{ ['--c' as string]: ROLES[role].color }}><i />{ROLES[role].label}</span>;
}

const STATUS: Record<AgentView['status'], string> = { working: '작업 중', reporting: '보고 중', done: '완료', failed: '실패' };

export function StatusPill({ status }: { status: AgentView['status'] }) {
  return <span className={`pill-status ${status}`}>{STATUS[status]}</span>;
}

export function Panel() {
  const mission = useOffice((s) => s.mission);
  return (
    <aside className="panel">
      {mission ? (
        <>
          <PlanSection />
          <TeamSection />
          <FilesSection />
          <AttachSection />
          <FeedSection />
        </>
      ) : <Welcome />}
    </aside>
  );
}

function Welcome() {
  const missions = useOffice((s) => s.missions);
  const dir = useOffice((s) => s.dir);
  const send = useOffice((s) => s.send);
  const connection = useOffice((s) => s.connection);
  return (
    <>
      {connection === 'live' && (
        <section className="card">
          <h3>내 사무실</h3>
          <p className="small muted path">{tilde(dir)}</p>
          <div className="row">
            <button className="btn small" onClick={() => send({ t: 'open_root' })}><Icon name="folder" size={14} />폴더 열기</button>
            <button className="btn small" onClick={() => { sfx('open'); useOffice.setState({ rules: {} }); send({ t: 'rules' }); }}><Icon name="fileText" size={14} />사무실 규칙</button>
          </div>
          <p className="small muted">규칙에는 팀이 나에 대해 알아야 할 내용을 적어요. Max가 미션마다 먼저 읽어요.</p>
        </section>
      )}
      {missions.length > 0 && (
        <section className="card">
          <h3>최근 미션</h3>
          {missions.slice(0, 4).map((m) => (
            <div key={m.id} className="mini-mission">
              <div><b>{m.title}</b><span className="small muted">{fmtDate(m.createdAt)}, {fmtDuration(m.workMs)}, 결과물 {m.files.length}개</span></div>
              <div className="row">
                <button className="btn small" onClick={() => { sfx('click'); send({ t: 'replay', missionId: m.id }); }}><Icon name="play" size={12} />다시 보기</button>
                <button className="btn small ghost" onClick={() => send({ t: 'open', missionId: m.id })}>폴더</button>
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function PlanList({ big }: { big?: boolean }) {
  const plan = useOffice((s) => s.plan);
  return (
    <ul className={`plan ${big ? 'big' : ''}`}>
      {plan.map((p, i) => (
        <li key={i} className={p.status}>
          <i>{p.status === 'completed' && <Icon name="check" size={11} />}</i>
          <span>{p.text}</span>
        </li>
      ))}
    </ul>
  );
}

function PlanSection() {
  const plan = useOffice((s) => s.plan);
  if (!plan.length) return null;
  const done = plan.filter((p) => p.status === 'completed').length;
  return (
    <section className="card">
      <h3>계획 <span className="count">{done}/{plan.length}</span></h3>
      <PlanList />
    </section>
  );
}

function TeamSection() {
  const team = useOffice(useShallow(teamList));
  if (!team.length) {
    return (
      <section className="card">
        <h3>팀</h3>
        <p className="small muted">Max가 요청을 읽고 누구를 부를지 고르는 중이에요…</p>
      </section>
    );
  }
  const active = team.filter((a) => a.status === 'working' || a.status === 'reporting').length;
  return (
    <section className="card">
      <h3>팀 <span className="count">{active ? `${active}명 작업 중` : `${team.length}명 참여`}</span></h3>
      <div className="team">
        {team.map((a) => <AgentRow key={a.id} a={a} />)}
      </div>
    </section>
  );
}

function AgentRow({ a }: { a: AgentView }) {
  const working = a.status === 'working' || a.status === 'reporting';
  return (
    <button className={`agent ${a.status}`} onClick={() => { sfx('open'); useOffice.setState({ modal: { kind: 'agent', id: a.id } }); }}>
      <Avatar role={a.role} size={28} />
      <span className="agent-id">
        <span className="agent-line"><b>{a.name}</b><RoleName role={a.role} /></span>
        <span className="agent-now">
          {working
            ? <>{a.act && <Icon name={ACT_ICON[a.act.kind]} size={13} />}{a.act?.label ?? '자리에 앉는 중…'}</>
            : `${a.task}${a.leftAt ? `, ${fmtDuration(a.leftAt - a.hiredAt)}` : ''}`}
        </span>
      </span>
      <StatusPill status={a.status} />
    </button>
  );
}

export function FileList() {
  const files = useOffice((s) => s.files);
  const mission = useOffice((s) => s.mission);
  const send = useOffice((s) => s.send);
  const replaying = useOffice((s) => s.replaying);
  if (!mission) return null;
  return <FileActions files={files} missionId={mission.id} disabled={replaying} send={send} />;
}

function FilesSection() {
  const files = useOffice((s) => s.files.length);
  const mission = useOffice((s) => s.mission);
  const send = useOffice((s) => s.send);
  const replaying = useOffice((s) => s.replaying);
  return (
    <section className="card">
      <h3>
        결과물 <span className="count">{files}개</span>
        {mission && !replaying && <button className="link-btn" onClick={() => send({ t: 'open', missionId: mission.id })}><Icon name="folder" size={13} />폴더</button>}
      </h3>
      {files ? <FileList /> : <p className="small muted">팀이 만든 파일이 여기에 들어와요. 미션 폴더에도 저장돼요.</p>}
    </section>
  );
}

/** Ce que tu as joint (archives décompressées comprises), rangé dans « 첨부/ » de la mission. */
function AttachSection() {
  const mission = useOffice((s) => s.mission);
  const send = useOffice((s) => s.send);
  const replaying = useOffice((s) => s.replaying);
  const list = mission?.attachments;
  if (!mission || !list?.length) return null;
  const total = mission.attached ?? list.length;
  return (
    <section className="card">
      <h3>
        첨부 <span className="count">{total}개</span>
        {!replaying && <button className="link-btn" onClick={() => send({ t: 'open', missionId: mission.id, file: '첨부' })}><Icon name="folder" size={13} />폴더</button>}
      </h3>
      <div className="attach-list"><FileActions files={list} missionId={mission.id} disabled={replaying} send={send} /></div>
      {total > list.length && <p className="small muted">처음 {list.length}개만 보여요. 나머지는 폴더에서 볼 수 있어요.</p>}
    </section>
  );
}

function FeedSection() {
  const feed = useOffice((s) => s.feed);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [feed.length]);
  return (
    <section className="card">
      <h3>실시간 기록</h3>
      <div className="feed" ref={box}>
        {feed.slice(-60).map((l) => (
          <div key={l.id} className={`feed-line ${l.kind}`}>
            <span className="feed-time">{new Date(l.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>
            <span><b>{l.who}</b> {tidy(l.kind === 'chef' || l.kind === 'user' ? l.text.slice(0, 220) : l.text)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
