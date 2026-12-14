// Le chef du bureau = un vrai Devin CLI, lancé comme serveur ACP (« devin acp ») : il parle JSON-RPC
// ligne par ligne (Agent Client Protocol, https://agentclientprotocol.com) :
//   - le bureau ouvre une séance (session/new, ou session/resume pour reprendre une mission) ;
//   - chaque message de l'utilisateur est un session/prompt, qui se termine quand Max a fini son tour ;
//   - Devin raconte tout en notifications session/update : texte, réflexion, plan, outils, sous-agents ;
//   - quand il a besoin d'une permission, il la demande (session/request_permission) et attend la réponse.
// Il tourne avec le compte connecté à Devin (devin auth login) ou la clé WINDSURF_API_KEY.
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { accessSync, appendFileSync, constants, readdirSync, type Dirent } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { cut, describeTool, NAMES, permissionText, roleOfType, ROLES, type ToolCall } from '../shared/activity.ts';
import type { OfficeEvent, PlanItem, Role } from '../shared/protocol.ts';

export interface DevinBinary { path: string; version: string }

/** Une image donnée à Max dans le message même (base64 sans l'en-tête « data: »). */
export interface ImageAttachment { name: string; mime: string; data: string }

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 30000 }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr || err.message).trim())) : resolve(stdout || stderr)));
  });
}

/**
 * Trouve l'exécutable `devin` (sans passer par les alias du terminal). Celui qu'installe Devin Desktop
 * (« Install Devin CLI ») est dans ~/.local/bin. Un exécutable trouvé compte même si `--version`
 * échoue (premier lancement, mise à jour en cours) : on l'utilise, et on affiche pourquoi.
 */
export async function findDevin(): Promise<DevinBinary | null> {
  const home = os.homedir();
  const exe = process.platform === 'win32' ? 'devin.exe' : 'devin';
  const fromPath = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe));
  const candidates = [
    process.env.DEVIN_BIN,
    // Windows : la CLI vit quelque part sous %LOCALAPPDATA%\devin (bin\, cli\bin\… selon la version) : on cherche
    ...(process.platform === 'win32' ? findUnder(path.join(process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'), 'devin'), exe, 4) : []),
    // la CLI livrée avec Devin Desktop (dans l'application elle-même)
    ...(process.platform === 'win32'
      ? [path.join(process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'), 'Programs', 'Devin', 'resources', DESKTOP_CLI, exe)]
      : process.platform === 'darwin'
        ? ['/Applications', path.join(home, 'Applications')].map((d) => path.join(d, 'Devin.app', 'Contents', 'Resources', DESKTOP_CLI, exe))
        : []),
    path.join(home, '.local', 'bin', exe), ...fromPath, path.join(home, '.devin', 'bin', exe), '/opt/homebrew/bin/devin', '/usr/local/bin/devin',
  ];
  let fallback: DevinBinary | null = null;
  for (const c of new Set(candidates.filter((x): x is string => !!x))) {
    try { accessSync(c, constants.X_OK); } catch { continue; }
    try {
      const out = (await run(c, ['--version'])).trim().split('\n')[0] ?? '';
      return { path: c, version: out.replace(/^devin(\s+cli)?\s*/i, '') || out || '?' };
    } catch (e) {
      console.warn(`  ⚠  ${c} --version 실패: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
      fallback ??= { path: c, version: '버전 확인 실패' };
    }
  }
  return fallback;
}

/** Où Devin Desktop range sa CLI, à l'intérieur de l'application (sous resources\ sur Windows, Contents/Resources/ sur macOS). */
const DESKTOP_CLI = path.join('app', 'extensions', 'windsurf', 'devin', 'bin');

/** Les fichiers `name` sous `dir` (profondeur limitée), les moins profonds d'abord. */
function findUnder(dir: string, name: string, depth: number): string[] {
  const out: string[] = [];
  let level = [dir];
  for (let d = 0; d <= depth && level.length; d++) {
    const next: string[] = [];
    for (const cur of level) {
      let entries: Dirent[];
      try { entries = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        const p = path.join(cur, e.name);
        if (e.isFile() && e.name.toLowerCase() === name.toLowerCase()) out.push(p);
        else if (e.isDirectory() && !/^(node_modules|logs?|cache|temp|tmp)$/i.test(e.name)) next.push(p);
      }
    }
    level = next;
  }
  return out;
}

export interface ProcessOptions {
  bin: string;
  cwd: string;
  /** normal, accept-edits, smart ou dangerous */
  permissionMode: string;
  model?: string;
  /** la séance à reprendre (mission déjà commencée) */
  resume?: string;
  /** les consignes de Max : en consignes système si Devin l'accepte, sinon en tête du premier message */
  instructions: string;
}

type Json = Record<string, any>;
type RpcId = string | number;

/** Ce que le processus remonte au Normalizer. */
export interface ProcessHooks {
  ready(info: { sessionId: string; model: string; lost: boolean }): void;
  update(sessionId: string, update: Json): void;
  permission(requestId: string, params: Json): void;
  turnEnd(r: { stopReason?: string; error?: string }): void;
  /** la séance n'a pas pu s'ouvrir (pas connecté, version trop ancienne…) */
  failed(message: string): void;
}

const errText = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as Json).message) : String(e));
/** ACP : auth_required (-32000), ou un message qui demande de se connecter. */
const isAuthError = (e: unknown) => (e as Json)?.code === -32000 || /auth|log ?in|\/login|credential|unauthori[sz]ed/i.test(errText(e));
/** BUREAU_ACP_LOG=/chemin/fichier : chaque ligne JSON-RPC échangée avec Devin y est copiée (pour comprendre un souci). */
const ACP_LOG = process.env.BUREAU_ACP_LOG;
const trace = (dir: string, line: string) => { if (ACP_LOG) try { appendFileSync(ACP_LOG, `${new Date().toISOString()} ${dir} ${line}\n`); } catch { /* journal facultatif */ } };

/** Le processus Devin d'une mission. */
export class DevinProcess {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private stderr = '';
  private exited = false;
  private nextId = 1;
  private calls = new Map<number, { resolve: (v: Json) => void; reject: (e: Json) => void }>();
  /** les demandes de Devin qui attendent notre réponse : identifiant texte → identifiant JSON-RPC */
  private incoming = new Map<string, RpcId>();
  private sessionId = '';
  private queue: { text: string; images: ImageAttachment[] }[] = [];
  private images = false;
  /** les consignes de Max sont à mettre en tête du prochain message (nouvelle séance sans consignes système) */
  private prefix = '';
  /** session/load rejoue l'historique : on ne le montre pas une seconde fois */
  private replaying = false;
  /** les façons de se connecter que Devin annonce (initialize) ; on ne s'en sert que s'il demande une connexion */
  private authMethods: Json[] = [];
  private authDone = false;

  private opts: ProcessOptions;
  private hooks: ProcessHooks;
  private onExit: (code: number | null, signal: string | null, stderr: string) => void;

  constructor(opts: ProcessOptions, hooks: ProcessHooks, onExit: (code: number | null, signal: string | null, stderr: string) => void) {
    this.opts = opts;
    this.hooks = hooks;
    this.onExit = onExit;
  }

  get alive() { return !!this.proc && !this.exited; }

  start() {
    const o = this.opts;
    const args = ['acp'];
    if (o.model) args.push('--model', o.model);
    const env: NodeJS.ProcessEnv = { ...process.env, BUREAU_DES_AGENTS: '1', DEVIN_PERMISSION_MODE: o.permissionMode };
    const p = spawn(o.bin, args, { cwd: o.cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = p;
    readline.createInterface({ input: p.stdout }).on('line', (line) => {
      if (!line.trim()) return;
      trace('<-', line);
      let m: Json;
      try { m = JSON.parse(line); } catch { return; }
      this.receive(m);
    });
    p.stderr.on('data', (b: Buffer) => { this.stderr = (this.stderr + b.toString()).slice(-4000); });
    const done = (code: number | null, signal: string | null) => {
      if (this.exited) return;
      this.exited = true;
      for (const c of this.calls.values()) c.reject({ message: 'Devin CLI가 멈췄어요.' });
      this.calls.clear();
      this.onExit(code, signal, this.stderr);
    };
    // « close » arrive une fois la sortie entièrement lue (contrairement à « exit »)
    p.on('close', (code, signal) => done(code, signal));
    // impossible de lancer devin (supprimé, plus exécutable…) : c'est une fin, en erreur
    p.on('error', (e) => { this.stderr += String(e); done(1, null); });
    p.stdin.on('error', () => { /* processus déjà parti : « close » s'en charge */ });
    void this.open();
  }

  // ── JSON-RPC ──
  private write(o: Json) {
    if (!this.alive) return false;
    const line = JSON.stringify({ jsonrpc: '2.0', ...o });
    trace('->', line);
    this.proc!.stdin.write(line + '\n');
    return true;
  }

  /**
   * Devin demande une connexion (auth_required) : on lui dit de prendre le compte déjà connecté
   * (authenticate avec une méthode « agent » annoncée), puis on refait la demande une fois.
   */
  private async authed(method: string, params: Json): Promise<Json> {
    try {
      return await this.call(method, params);
    } catch (e) {
      if (this.authDone || !isAuthError(e)) throw e;
      this.authDone = true;
      const methods = this.authMethods.filter((m) => !m.type || m.type === 'agent');
      if (!methods.length) throw e;
      let last: unknown = e;
      for (const m of methods) {
        try { await this.call('authenticate', { methodId: String(m.id) }); return await this.call(method, params); } catch (err) { last = err; }
      }
      throw last;
    }
  }

  private call(method: string, params: Json): Promise<Json> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      if (!this.write({ id, method, params })) { reject({ message: 'Devin CLI가 실행 중이 아니에요.' }); return; }
      this.calls.set(id, { resolve, reject });
    });
  }

  private receive(m: Json) {
    if (m.method && m.id !== undefined && m.id !== null) {
      // une demande de Devin
      const key = String(m.id);
      if (m.method === 'session/request_permission') {
        this.incoming.set(key, m.id);
        this.hooks.permission(key, m.params ?? {});
      } else {
        // rien d'autre n'a été annoncé (fichiers, terminal…) : on refuse tout de suite pour ne pas le bloquer
        this.write({ id: m.id, error: { code: -32601, message: '에이전트 사무실에서 지원하지 않는 요청이에요' } });
      }
    } else if (m.method) {
      if (m.method === 'session/update' && !this.replaying) this.hooks.update(String(m.params?.sessionId ?? ''), m.params?.update ?? {});
    } else if (typeof m.id === 'number') {
      const c = this.calls.get(m.id);
      if (!c) return;
      this.calls.delete(m.id);
      if (m.error) c.reject(m.error);
      else c.resolve(m.result ?? {});
    }
  }

  /** Répond à une demande de Devin (permission). */
  respond(requestId: string, result: Json) {
    const id = this.incoming.get(requestId);
    if (id === undefined) return;
    this.incoming.delete(requestId);
    this.write({ id, result });
  }

  // ── La séance ──
  private async open() {
    const o = this.opts;
    try {
      const init = await this.call('initialize', {
        protocolVersion: 1,
        // le bureau ne prête ni ses fichiers ni un terminal : Devin travaille lui-même dans le dossier de la mission
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, subagents: {} },
        clientInfo: { name: 'agent-office', title: '(Virtual) Digital Forensics & eDiscovery', version: '1.0.0' },
      });
      const caps = (init.agentCapabilities ?? {}) as Json;
      const sc = (caps.sessionCapabilities ?? {}) as Json;
      this.images = !!caps.promptCapabilities?.image;
      this.authMethods = Array.isArray(init.authMethods) ? init.authMethods : [];
      const systemPrompt = sc.systemPrompt ? { mode: 'append', content: [{ type: 'text', text: o.instructions }] } : undefined;
      const base = { cwd: o.cwd, mcpServers: [], ...(systemPrompt ? { systemPrompt } : {}) };
      let res: Json | null = null;
      let lost = false;
      if (o.resume) {
        try {
          if (sc.resume) res = await this.authed('session/resume', { ...base, sessionId: o.resume });
          else if (caps.loadSession) {
            this.replaying = true;
            try { res = await this.authed('session/load', { ...base, sessionId: o.resume }); } finally { this.replaying = false; }
          }
          if (res) this.sessionId = o.resume;
        } catch (e) { if (isAuthError(e)) throw e; res = null; }
        lost = !res;
      }
      if (!res) {
        res = await this.authed('session/new', base);
        this.sessionId = String(res.sessionId ?? '');
        if (!systemPrompt) this.prefix = o.instructions;
      }
      await this.applyMode(res);
      this.hooks.ready({ sessionId: this.sessionId, model: modelOf(res) || o.model || '', lost });
      for (const q of this.queue.splice(0)) this.prompt(q.text, q.images);
    } catch (e) {
      this.queue = [];
      const msg = errText(e);
      const methods = this.authMethods.map((m) => m.name || m.id).join(', ');
      this.hooks.failed(isAuthError(e)
        ? `Devin이 로그인을 요구해요: « ${msg} »${methods ? ` (로그인 방법: ${methods})` : ''}. 터미널에서 « devin auth status »로 확인하고, 필요하면 « devin auth login »을 실행해 주세요.`
        : `Devin CLI를 시작할 수 없어요: ${msg}`);
      this.stop();
    }
  }

  /** Le mode de permission voulu, s'il existe sous ce nom dans la séance (sinon DEVIN_PERMISSION_MODE suffit). */
  private async applyMode(res: Json) {
    const modes = res.modes as Json | undefined;
    const want = this.opts.permissionMode;
    if (!modes || modes.currentModeId === want || !Array.isArray(modes.availableModes)) return;
    if (!modes.availableModes.some((m: Json) => m.id === want)) return;
    try { await this.call('session/set_mode', { sessionId: this.sessionId, modeId: want }); } catch { /* on garde le mode de départ */ }
  }

  send(text: string, images: ImageAttachment[] = []) {
    if (!this.alive) return false;
    if (!this.sessionId) this.queue.push({ text, images });
    else this.prompt(text, images);
    return true;
  }

  private prompt(text: string, images: ImageAttachment[]) {
    const body = this.prefix ? `${this.prefix}\n\n---\n\n# 사장님의 요청\n\n${text}` : text;
    this.prefix = '';
    const prompt: Json[] = [
      ...(this.images ? images.map((i) => ({ type: 'image', mimeType: i.mime, data: i.data })) : []),
      { type: 'text', text: body },
    ];
    this.authed('session/prompt', { sessionId: this.sessionId, prompt })
      .then((r) => this.hooks.turnEnd({ stopReason: String(r.stopReason ?? '') }))
      .catch((e) => this.hooks.turnEnd({ error: errText(e) }));
  }

  /** Arrête le tour en cours (les demandes de permission ouvertes sont annulées par le bureau). */
  interrupt() {
    if (this.sessionId) this.write({ method: 'session/cancel', params: { sessionId: this.sessionId } });
  }

  stop() {
    if (!this.alive) return;
    this.proc!.stdin.end();
    const p = this.proc!;
    setTimeout(() => { if (!this.exited) p.kill('SIGTERM'); }, 5000);
  }

  /** Arrêt immédiat (quand le pont s'arrête). */
  kill() {
    if (this.alive) this.proc!.kill('SIGTERM');
  }
}

/** Le modèle de la séance, s'il est annoncé (models ou options de configuration). */
function modelOf(res: Json): string {
  if (typeof res.models?.currentModelId === 'string') return res.models.currentModelId;
  const opt = Array.isArray(res.configOptions) ? res.configOptions.find((o: Json) => o.id === 'model' || o.category === 'model') : null;
  return typeof opt?.currentValue === 'string' ? opt.currentValue : '';
}

export interface TurnResult { ok: boolean; text: string; ms: number; subtype: string }

const textOf = (c: unknown): string => {
  if (!c) return '';
  if (Array.isArray(c)) return c.map(textOf).join('');
  const b = c as Json;
  if (b.type === 'text') return String(b.text ?? '');
  if (b.type === 'content') return textOf(b.content);
  return '';
};

interface Tool extends ToolCall { who: string; id: string; spawn: boolean; hired: boolean; done: boolean; emitted: boolean }

const isSpawn = (t: ToolCall) => t.name === 'run_subagent' || (!t.name && /subagent/i.test(t.title) && typeof (t.input.profile ?? t.input.task) === 'string');

/**
 * Traduit ce que raconte Devin (ACP) en événements du bureau.
 * `who` vaut « chef » (la séance principale) ou l'identifiant du membre de l'équipe : l'appel run_subagent
 * qui l'a fait venir. Sa séance enfant (subagent_update) lui est rattachée.
 */
export class Normalizer {
  private root = '';
  private whoOfSession = new Map<string, string>();
  private tools = new Map<string, Tool>();
  /** les appels run_subagent pas encore rattachés à une séance enfant, dans l'ordre */
  private unlinked: string[] = [];
  private typing = new Map<string, { id: string; text: string }>();
  private typingSentAt = new Map<string, number>();
  private thinking = new Set<string>();
  /** le dernier message complet de chacun (le rapport d'un membre de l'équipe) */
  private lastSaid = new Map<string, string>();
  private reported = new Set<string>();
  private hiredAt = new Map<string, number>();
  private toolCount = new Map<string, number>();
  private pending = new Map<string, Json[]>();
  private turnStartedAt = 0;
  /** les membres de l'équipe présents (appelés, pas encore repartis) */
  readonly present = new Set<string>();
  /** qui a écrit quel fichier en dernier (pour attribuer les fichiers du dossier) */
  readonly writers = new Map<string, string>();
  /** vrai dès que la séance Devin est ouverte */
  started = false;
  sessionId = '';

  private emit: (ev: OfficeEvent) => void;
  private onResult: (r: TurnResult) => void;
  private folder: string;
  /** les prénoms déjà pris dans cette mission (partagés entre les reprises) */
  private names: Set<string>;

  constructor(opts: { emit: (ev: OfficeEvent) => void; onResult: (r: TurnResult) => void; folder: string; names: Set<string> }) {
    this.emit = opts.emit;
    this.onResult = opts.onResult;
    this.folder = opts.folder;
    this.names = opts.names;
  }

  hasRequest(requestId: string) { return this.pending.has(requestId); }
  forgetRequest(requestId: string) { this.pending.delete(requestId); }
  pendingRequests() { return [...this.pending.keys()]; }

  /** La réponse ACP à une demande de permission : l'option « une fois » qui correspond au choix. */
  outcome(requestId: string, allow: boolean): Json {
    const options = this.pending.get(requestId) ?? [];
    const kinds = allow ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'];
    for (const k of kinds) {
      const o = options.find((x) => x?.kind === k);
      if (o) return { outcome: { outcome: 'selected', optionId: String(o.optionId) } };
    }
    return { outcome: { outcome: 'cancelled' } };
  }

  /** Un nouveau message part : le tour commence. */
  turnStarted() { this.turnStartedAt = Date.now(); }

  private pickName(role: Role) {
    const name = NAMES[role].find((n) => !this.names.has(n)) ?? `${ROLES[role].label} ${this.names.size + 1}`;
    this.names.add(name);
    return name;
  }

  private whoOf(sessionId: string): string | null {
    if (sessionId === this.root) return 'chef';
    return this.whoOfSession.get(sessionId) ?? null;
  }

  // ── Ce que remonte le processus ──
  ready(info: { sessionId: string; model: string; lost: boolean }) {
    this.started = true;
    this.root = info.sessionId;
    this.sessionId = info.sessionId;
    if (info.lost) this.emit({ k: 'error', message: '이전 대화를 찾을 수 없어요. 새 대화로 이어서 할게요.' });
    this.emit({ k: 'init', model: info.model, auth: 'Devin' });
  }

  failed(message: string) {
    this.emit({ k: 'error', message });
    this.onResult({ ok: false, text: '', ms: 0, subtype: 'error' });
  }

  update(sessionId: string, u: Json) {
    if (u.sessionUpdate === 'subagent_update') { this.subagent(sessionId, u); return; }
    const who = this.whoOf(sessionId);
    if (who === null) return;
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': this.chunk(who, String(u.messageId ?? ''), textOf(u.content)); break;
      case 'agent_thought_chunk':
        if (!this.thinking.has(who)) { this.thinking.add(who); this.emit({ k: 'think', who }); }
        break;
      case 'tool_call': this.flush(who); this.toolCall(sessionId, who, u); break;
      case 'tool_call_update': this.toolUpdate(sessionId, who, u); break;
      case 'plan':
        if (who === 'chef' && Array.isArray(u.entries)) {
          const items: PlanItem[] = (u.entries as Json[]).map((e) => ({
            text: cut(e.content ?? '', 90),
            status: e.status === 'completed' ? 'completed' : e.status === 'in_progress' ? 'in_progress' : 'pending',
          }));
          this.emit({ k: 'plan', items });
        }
        break;
    }
  }

  permission(requestId: string, params: Json) {
    const sid = String(params.sessionId ?? '');
    const who = this.whoOf(sid) ?? 'chef';
    const tc = (params.toolCall ?? {}) as Json;
    const known = this.tools.get(`${sid}/${tc.toolCallId}`);
    const t = known ? this.merge(known, tc) : this.read(tc);
    this.pending.set(requestId, Array.isArray(params.options) ? params.options : []);
    const { label, detail, full } = permissionText(t, this.folder);
    this.emit({ k: 'ask', who, requestId, tool: t.name || t.kind || 'tool', label, detail, full });
  }

  turnEnd(r: { stopReason?: string; error?: string }) {
    const ok = !r.error && r.stopReason === 'end_turn';
    for (const who of [...this.typing.keys()]) this.flush(who);
    // le tour de Max est fini : ceux qui travaillaient encore quittent leur poste
    for (const id of [...this.present]) this.leave(id, ok);
    if (r.error) this.emit({ k: 'error', message: r.error });
    this.onResult({ ok, text: '', ms: this.turnStartedAt ? Date.now() - this.turnStartedAt : 0, subtype: r.error ? 'error' : r.stopReason ?? '' });
  }

  // ── Le texte ──
  private chunk(who: string, messageId: string, text: string) {
    if (!text) return;
    const cur = this.typing.get(who);
    if (cur && messageId && cur.id && cur.id !== messageId) this.flush(who);
    const next = { id: messageId, text: (this.typing.get(who)?.text ?? '') + text };
    this.typing.set(who, next);
    const now = Date.now();
    if (now - (this.typingSentAt.get(who) ?? 0) > 120) {
      this.typingSentAt.set(who, now);
      this.emit({ k: 'typing', who, text: next.text });
    }
  }

  /** Le message en cours d'écriture est complet : il devient une bulle. */
  private flush(who: string) {
    this.thinking.delete(who);
    const cur = this.typing.get(who);
    if (!cur) return;
    this.typing.delete(who);
    if (!cur.text.trim()) return;
    this.lastSaid.set(who, cur.text);
    this.emit({ k: 'say', who, text: cur.text });
  }

  // ── Les outils ──
  private read(u: Json): ToolCall {
    const input = u.rawInput && typeof u.rawInput === 'object' && !Array.isArray(u.rawInput) ? (u.rawInput as Record<string, unknown>) : {};
    const loc = Array.isArray(u.locations) ? u.locations[0] : null;
    return {
      name: String(u.name ?? u._meta?.toolName ?? u._meta?.tool_name ?? ''),
      kind: String(u.kind ?? ''),
      title: String(u.title ?? ''),
      input,
      path: typeof loc?.path === 'string' ? loc.path : '',
    };
  }

  /** Ajoute ce qu'une mise à jour apporte (entrée complète, titre…) à un appel connu. */
  private merge(t: Tool, u: Json): Tool {
    const n = this.read(u);
    if (n.name) t.name = n.name;
    if (n.kind) t.kind = n.kind;
    if (n.title) t.title = n.title;
    if (Object.keys(n.input).length) t.input = n.input;
    if (n.path) t.path = n.path;
    return t;
  }

  private toolCall(sid: string, who: string, u: Json) {
    const id = `${sid}/${u.toolCallId}`;
    const t: Tool = { ...this.read(u), who, id, spawn: false, hired: false, done: false, emitted: false };
    t.spawn = who === 'chef' && isSpawn(t);
    this.tools.set(id, t);
    this.progress(t, u);
  }

  private toolUpdate(sid: string, who: string, u: Json) {
    const id = `${sid}/${u.toolCallId}`;
    const known = this.tools.get(id);
    if (!known) { this.toolCall(sid, who, u); return; }
    const t = this.merge(known, u);
    if (!t.spawn && who === 'chef' && isSpawn(t)) t.spawn = true;
    this.progress(t, u);
  }

  private progress(t: Tool, u: Json) {
    const status = String(u.status ?? '');
    const finished = status === 'completed' || status === 'failed';
    if (t.spawn) {
      // un membre de l'équipe arrive dès qu'on sait qui appeler (le profil peut arriver après le titre)
      if (!t.hired && (Object.keys(t.input).length || finished)) this.hire(t);
      for (const c of Array.isArray(u.content) ? (u.content as Json[]) : []) {
        if (c?.type === 'session' && typeof c.sessionId === 'string') this.link(c.sessionId, t.id);
      }
      if (finished && !t.done) {
        t.done = true;
        this.unlinked = this.unlinked.filter((x) => x !== t.id);
        this.leave(t.id, status === 'completed', textOf(u.content));
      }
      return;
    }
    if (!t.emitted) {
      t.emitted = true;
      const { kind, label, detail } = describeTool(t);
      if ((kind === 'write' || kind === 'edit') && detail) {
        this.writers.set(path.isAbsolute(detail) ? detail : path.join(this.folder, detail), t.who);
      }
      this.toolCount.set(t.who, (this.toolCount.get(t.who) ?? 0) + 1);
      this.emit({ k: 'act', who: t.who, id: t.id, kind, tool: t.name || t.kind || 'tool', label, detail });
    }
    if (finished && !t.done) {
      t.done = true;
      this.emit({ k: 'act_done', who: t.who, id: t.id, ok: status === 'completed' });
    }
  }

  // ── L'équipe ──
  private hire(t: Tool) {
    t.hired = true;
    const i = t.input;
    const str = (...keys: string[]) => { for (const k of keys) if (typeof i[k] === 'string' && (i[k] as string).trim()) return i[k] as string; return ''; };
    const type = str('profile', 'subagent_profile', 'agent', 'agent_type', 'subagent_type', 'subagent') || t.title;
    const role = roleOfType(type);
    this.present.add(t.id);
    this.unlinked.push(t.id);
    this.hiredAt.set(t.id, Date.now());
    this.emit({
      k: 'hire', id: t.id, role, type: ROLES[role].type || type, name: this.pickName(role),
      task: cut(str('title', 'description', 'name') || ROLES[role].label, 48),
      prompt: cut(str('task', 'prompt', 'instructions', 'message', 'query'), 2000),
    });
  }

  private link(child: string, memberId: string) {
    if (this.whoOfSession.has(child)) return;
    this.whoOfSession.set(child, memberId);
    this.unlinked = this.unlinked.filter((x) => x !== memberId);
  }

  /** Une séance enfant : on la rattache au membre appelé, et son état dit quand il a fini. */
  private subagent(parent: string, u: Json) {
    const child = String(u.sessionId ?? '');
    if (!child) return;
    if (!this.whoOfSession.has(child)) {
      const owner = this.whoOf(parent);
      if (owner === null) return;
      if (owner !== 'chef') this.link(child, owner); // un sous-agent d'un sous-agent travaille pour le même membre
      else if (this.unlinked.length) this.link(child, this.unlinked[0]);
      else {
        // une séance enfant sans appel run_subagent visible : on fait venir quelqu'un quand même
        const role = roleOfType(`${u.title ?? ''} ${u.description ?? ''}`);
        this.present.add(child);
        this.hiredAt.set(child, Date.now());
        this.whoOfSession.set(child, child);
        this.emit({ k: 'hire', id: child, role, type: ROLES[role].type, name: this.pickName(role), task: cut(u.title || ROLES[role].label, 48), prompt: cut(u.description, 2000) });
      }
    }
    const state = u.state as Json | undefined;
    if (state?.state === 'idle') {
      const who = this.whoOfSession.get(child)!;
      this.flush(who);
      this.leave(who, state.stopReason !== 'cancelled' && state.stopReason !== 'refusal');
    }
  }

  private leave(id: string, ok: boolean, fallback = '') {
    if (!this.present.has(id)) return;
    this.flush(id);
    if (!this.reported.has(id)) {
      const text = this.lastSaid.get(id) || fallback;
      if (text.trim()) { this.reported.add(id); this.emit({ k: 'report', who: id, text: text.slice(0, 20000) }); }
    }
    this.present.delete(id);
    this.emit({ k: 'leave', who: id, ok, tokens: 0, tools: this.toolCount.get(id) ?? 0, ms: Date.now() - (this.hiredAt.get(id) ?? Date.now()) });
  }
}
