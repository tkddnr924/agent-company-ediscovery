// Les métiers du bureau, et la traduction en coréen de ce que fait vraiment chaque agent :
// chaque outil de Devin CLI devient une action (une icône, une animation, une bulle).
import type { ActKind, MissionStats, OfficeEvent, Role } from './protocol.ts';

export interface RoleInfo {
  /** le nom du métier, tel qu'il s'affiche dans le bureau */
  label: string;
  color: string;
  /** le profil de sous-agent Devin (.devin/agents/<type>.md) qui fait ce métier */
  type: string;
  what: string;
}

export const ROLES: Record<Role, RoleInfo> = {
  chef: { label: '프로젝트 매니저', color: '#FF8A3D', type: '', what: '요청을 받아 계획을 세우고, 일을 나누고, 결과물을 합쳐요.' },
  everlaw: { label: 'Everlaw', color: '#E879F9', type: 'everlaw', what: 'Everlaw: 데이터 업로드, 검색, 코딩 폼, 검토 배치, 프로덕션, Everlaw API.' },
  purview: { label: 'Microsoft Purview', color: '#2DD4BF', type: 'purview', what: 'Purview eDiscovery: 케이스, 보존(Hold), 콘텐츠 검색, KQL, 내보내기, 감사 로그.' },
  slack: { label: 'Slack', color: '#E01E5A', type: 'slack', what: 'Slack 데이터 보존, Discovery API, 내보내기, 법적 보존.' },
  gws: { label: 'Google Workspace', color: '#FBBC04', type: 'gws', what: 'Google Vault: 보존 규칙, 법적 보존, 검색, 내보내기(Gmail, Drive, Chat).' },
  ediscovery: { label: 'eDiscovery', color: '#818CF8', type: 'ediscovery', what: 'EDRM 전 단계 설계와 플랫폼 간 조율, 문서 검토(관련성, 특권, 민감도 분류).' },
  forensics: { label: 'Digital Forensics', color: '#FDBA74', type: 'forensics', what: '증거 이미징·해시 검증, 아티팩트 분석, 타임라인, 관리 연속성 문서화.' },
  redaction: { label: '문서 작업', color: '#A98BFF', type: 'redacteur', what: '절차서, 보고서, 체크리스트, 정책 문서, 요약.' },
  code: { label: '코드 개발', color: '#3DDC97', type: 'developpeur', what: '스크립트, 자동화, API 연동, 데이터 처리 도구.' },
  review: { label: 'QA', color: '#B4F05A', type: 'qa', what: '품질 검토: 코드(버그, 보안, 무결성)와 보고서(정확성, 누락, 출처).' },
  security: { label: '보안', color: '#F87171', type: 'security', what: '보안 검수: 개인정보, 회사 민감 정보, 비밀 키, 권한·접근 위험 점검.' },
  recherche: { label: '리서치', color: '#4FB3FF', type: 'chercheur', what: '인터넷 조사: 공식 문서, 규정, 판례, 사례, 출처.' },
  renfort: { label: '기타 잡무', color: '#9AA3B5', type: 'generaliste', what: '다른 부서가 맡기 어려운 모든 일.' },
};

/** Les outils Devin CLI de chaque métier (le chef a tous ceux de la séance). */
const RESEARCH = ['web_search', 'webfetch', 'read', 'write', 'edit', 'glob', 'grep'];
export const ROLE_TOOLS: Record<Role, string[]> = {
  chef: ['run_subagent', 'todo_write', 'read', 'write', 'edit', 'glob', 'grep', 'web_search', 'webfetch', 'exec'],
  everlaw: [...RESEARCH, 'exec'],
  purview: [...RESEARCH, 'exec'],
  slack: [...RESEARCH, 'exec'],
  gws: [...RESEARCH, 'exec'],
  ediscovery: RESEARCH,
  forensics: [...RESEARCH, 'exec'],
  redaction: ['read', 'write', 'edit', 'glob', 'grep', 'exec'],
  code: ['read', 'write', 'edit', 'glob', 'grep', 'exec', 'webfetch'],
  review: ['read', 'write', 'glob', 'grep', 'exec', 'webfetch'],
  security: ['read', 'write', 'glob', 'grep'],
  recherche: ['web_search', 'webfetch', 'read', 'write', 'glob', 'grep'],
  renfort: [...RESEARCH, 'exec'],
};

/** Ce que veut dire chaque outil (pour la fiche des métiers). */
export const TOOL_INFO: Record<string, string> = {
  run_subagent: '팀원을 불러요', todo_write: '계획을 쓰고 체크해요', read: '파일을 읽어요', write: '파일을 만들어요',
  edit: '파일을 고쳐요', glob: '파일을 찾아요', grep: '파일 안을 검색해요', web_search: '인터넷을 검색해요',
  webfetch: '웹페이지를 읽어요', exec: '명령을 실행해요',
};

/** Le métier d'un agent, d'après le profil que le chef a appelé (ou un texte qui le nomme). */
export function roleOfType(type: string): Role {
  const t = type.trim().toLowerCase();
  for (const [role, info] of Object.entries(ROLES) as [Role, RoleInfo][]) if (info.type && info.type === t) return role;
  for (const [role, info] of Object.entries(ROLES) as [Role, RoleInfo][]) if (info.type && new RegExp(`\\b${info.type}\\b`).test(t)) return role;
  return 'renfort';
}

/** Les prénoms des robots, par métier (jamais deux fois le même dans une mission). */
export const NAMES: Record<Role, string[]> = {
  chef: ['Max'],
  everlaw: ['AJ', 'Jordan', 'Riley'],
  purview: ['Satya', 'Bill', 'Paul', 'Amy', 'Brad', 'Judson'],
  slack: ['Stewart', 'Cal', 'Serguei', 'April', 'Denise'],
  gws: ['Larry', 'Sergey', 'Sundar', 'Diane', 'Ruth'],
  ediscovery: ['Agatha', 'Hercule', 'Sherlock', 'Jessica', 'Perry'],
  forensics: ['Dana', 'Gil', 'Quincy', 'Abby', 'Horatio'],
  redaction: ['Colette', 'Victor', 'Simone', 'Jules', 'George'],
  code: ['Ada', 'Linus', 'Grace', 'Alan', 'Margaret', 'Dennis'],
  review: ['Marie', 'Blaise', 'Émilie', 'Gaspard', 'Edsger'],
  security: ['Bruce', 'Kevin', 'Moxie', 'Whitfield'],
  recherche: ['Iris', 'Hugo', 'Léa', 'Malo', 'Zoé', 'Noé', 'Inès', 'Tom', 'Jade', 'Sacha', 'Lou', 'Nils'],
  renfort: ['Bob', 'Lulu', 'Gaston', 'Nina', 'Momo', 'Kiki'],
};

const base = (p: unknown) => (typeof p === 'string' ? p.split(/[\\/]/).filter(Boolean).pop() ?? p : '');
export const cut = (s: unknown, n = 60) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
export const host = (u: unknown) => {
  try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch { return cut(u, 40); }
};

const MCP_NAMES: Record<string, string> = {
  gmail: 'Gmail', google_drive: 'Google Drive', notion: 'Notion', google_calendar: 'Google 캘린더', calendar: 'Google 캘린더',
  slack: 'Slack', github: 'GitHub', stripe: 'Stripe', hubspot: 'HubSpot', airtable: 'Airtable',
};

/** Le nom lisible d'un connecteur MCP : mcp__google_drive__search → Google Drive */
export function mcpName(tool: string): { server: string; action: string } {
  const parts = tool.split('__');
  const raw = (parts[1] ?? '').replace(/^plugin_[^_]+_/, '');
  const server = MCP_NAMES[raw.toLowerCase()] ?? raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return { server, action: (parts[2] ?? '').replace(/[_-]+/g, ' ') };
}

/** Un appel d'outil tel que Devin le raconte (ACP) : nom, catégorie ACP, titre, entrée, fichier touché. */
export interface ToolCall { name: string; kind: string; title: string; input: Record<string, unknown>; path: string }

/** La première valeur texte trouvée sous l'une de ces clés (les noms exacts varient selon l'outil). */
function first(i: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = i[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return v.join(' ');
  }
  return '';
}
const PATH_KEYS = ['file_path', 'path', 'filePath', 'target_file', 'file', 'notebook_path'];

/** L'action, sa phrase (courte, pour la bulle) et le détail complet (pour le panneau). */
export function describeTool(t: ToolCall): { kind: ActKind; label: string; detail: string } {
  const i = t.input;
  const name = t.name.toLowerCase();
  const file = first(i, PATH_KEYS) || t.path;
  const title = cut(t.title, 44);
  const read = () => ({ kind: 'read' as const, label: file ? `${cut(base(file), 36)} 읽는 중` : title || '파일을 읽는 중', detail: file || t.title });
  const write = () => ({ kind: 'write' as const, label: file ? `${cut(base(file), 36)} 쓰는 중` : title || '파일을 쓰는 중', detail: file });
  const edit = () => ({ kind: 'edit' as const, label: file ? `${cut(base(file), 34)} 고치는 중` : title || '파일을 고치는 중', detail: file });
  const web = () => {
    const u = first(i, ['url', 'uri']) || t.title;
    return { kind: 'web' as const, label: `${host(u)} 읽는 중`, detail: u };
  };
  const exec = () => {
    const c = first(i, ['command', 'cmd', 'commandLine', 'script']);
    const one = c.replace(/\s+/g, ' ').trim();
    const label = one && one.length <= 34 ? `« ${one} »` : cut(first(i, ['description']) || one || t.title, 40);
    return { kind: 'bash' as const, label: `${label} 실행 중`, detail: c || t.title };
  };
  if (name.startsWith('mcp__')) {
    const { server, action } = mcpName(name);
    return { kind: 'mcp', label: `${server} 사용 중`, detail: action };
  }
  switch (name) {
    case 'web_search':
    case 'web': {
      const q = first(i, ['query', 'q', 'search_query']) || t.title;
      return { kind: 'search', label: `« ${cut(q, 44)} » 검색 중`, detail: q };
    }
    case 'webfetch':
    case 'fetch':
    case 'browser': return web();
    case 'read':
    case 'notebook_read': return read();
    case 'grep': {
      const p = first(i, ['pattern', 'query', 'regex']);
      return { kind: 'read', label: p ? `« ${cut(p, 30)} » 찾는 중` : '파일 안을 찾는 중', detail: [p, first(i, ['path'])].filter(Boolean).join(' · ') };
    }
    case 'glob':
    case 'ls': return { kind: 'read', label: '폴더를 뒤지는 중', detail: first(i, ['pattern', 'glob', 'path']) };
    case 'write': return write();
    case 'edit':
    case 'apply_patch':
    case 'notebook_edit': return edit();
    case 'exec':
    case 'bash':
    case 'shell': return exec();
    case 'todo_write': return { kind: 'plan', label: '계획을 업데이트하는 중', detail: '' };
    case 'skill': return { kind: 'skill', label: `${cut(first(i, ['skill', 'name']) || t.title, 24)} 방법을 쓰는 중`, detail: '' };
    case 'read_subagent': return { kind: 'other', label: '팀원 보고를 확인하는 중', detail: '' };
  }
  // un outil sans nom connu : on se fie à la catégorie ACP
  switch (t.kind) {
    case 'read': return read();
    case 'edit':
    case 'delete':
    case 'move': return edit();
    case 'search': return /web|internet/i.test(t.title) ? { kind: 'search', label: `${title} 검색 중`, detail: t.title } : { kind: 'read', label: title || '찾는 중', detail: t.title };
    case 'execute': return exec();
    case 'fetch': return web();
    case 'think': return { kind: 'plan', label: title || '생각하는 중', detail: '' };
  }
  return { kind: 'other', label: title || `${t.name || '도구'} 사용 중`, detail: '' };
}

export const emptyStats = (): MissionStats => ({ agents: 0, searches: 0, pages: 0, reads: 0, writes: 0, commands: 0 });

/** Les compteurs de la mission (recherches, pages lues…), mis à jour événement par événement. */
export function countStats(s: MissionStats, ev: OfficeEvent) {
  if (ev.k === 'hire') s.agents++;
  if (ev.k !== 'act') return;
  if (ev.kind === 'search') s.searches++;
  else if (ev.kind === 'web') s.pages++;
  else if (ev.kind === 'read') s.reads++;
  else if (ev.kind === 'write' || ev.kind === 'edit') s.writes++;
  else if (ev.kind === 'bash') s.commands++;
}

/** Remplace le chemin du dossier de la mission par « . » partout où il apparaît en entier. */
export function relToFolder(text: string, folder: string): string {
  if (!folder) return text;
  const esc = folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(esc + '(?=$|[/"\'\\s])', 'g'), '.').replace(/(^|[\s"'])\.\//g, '$1');
}

/** La commande telle qu'elle sera lancée, juste rendue lisible (le dossier de la mission devient « . »). Rien n'est caché. */
export function readableCommand(cmd: unknown, folder: string): string {
  return relToFolder(String(cmd ?? ''), folder).trim().replace(/^cd\s+(?:"\."|'\.'|\.)\s*&&\s*/, '');
}

const FULL_MAX = 72;

/**
 * La demande de permission : la phrase de la bulle, le détail complet, et `full`
 * (vrai seulement si la bulle montre toute l'action : on peut alors répondre directement dans la bulle).
 */
export function permissionText(t: ToolCall, folder: string): { label: string; detail: string; full: boolean } {
  const d = describeTool(t);
  if (d.kind === 'bash') {
    const c = readableCommand(d.detail, folder);
    const full = c.length > 0 && c.length <= FULL_MAX && !c.includes('\n');
    return { label: `« ${full ? c : cut(c, 48)} » 실행해도 될까요?`, detail: c, full };
  }
  if ((d.kind === 'write' || d.kind === 'edit') && d.detail) {
    const raw = d.detail;
    const relative = !/^([/~]|[A-Za-z]:[\\/])/.test(raw);
    const rel = relative ? raw : relToFolder(raw, folder);
    const inside = !rel.split(/[\\/]/).includes('..') && (relative || (!!folder && (raw.startsWith(folder + '/') || raw.startsWith(folder + '\\'))));
    return { label: `${inside ? rel : raw} ${d.kind === 'write' ? '파일을 써도' : '파일을 고쳐도'} 될까요?`, detail: raw, full: inside && rel.length <= FULL_MAX };
  }
  if (d.kind === 'web') return { label: `${host(d.detail)} 읽어도 될까요?`, detail: d.detail, full: false };
  const detail = relToFolder(JSON.stringify(t.input, null, 2), folder);
  const clipped = detail.length > 1500 ? detail.slice(0, 1499) + '…' : detail;
  if (t.name.startsWith('mcp__')) {
    const { server, action } = mcpName(t.name);
    return { label: `${server} (${action}) 사용해도 될까요?`, detail: clipped, full: false };
  }
  return { label: `${cut(t.title || t.name || '이 작업', 48)}, 해도 될까요?`, detail: clipped, full: false };
}
