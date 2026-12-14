// Le contrat entre le bureau (navigateur) et le pont (serveur Node qui pilote Devin CLI).
// Tout passe par une seule connexion WebSocket, en JSON. Syntaxe « effaçable » uniquement :
// ce fichier est lu tel quel par Node (sans compilation) et par Vite.

/** Les métiers du bureau. « chef » = l'agent principal, celui à qui tu parles. */
export type Role = 'chef' | 'everlaw' | 'purview' | 'slack' | 'gws' | 'ediscovery' | 'forensics' | 'redaction' | 'code' | 'review' | 'security' | 'recherche' | 'renfort';

/** Ce que fait un agent à un instant : sert à l'animation, à l'icône et à la bulle. */
export type ActKind = 'search' | 'web' | 'read' | 'write' | 'edit' | 'bash' | 'plan' | 'skill' | 'mcp' | 'other';

export interface PlanItem { text: string; status: 'pending' | 'in_progress' | 'completed' }

/** Un fichier produit par l'équipe, dans le dossier de la mission. */
export interface FileInfo { path: string; name: string; ext: string; size: number; at: number; by: string }

export interface MissionStats { agents: number; searches: number; pages: number; reads: number; writes: number; commands: number }

export type MissionStatus = 'working' | 'done' | 'stopped' | 'error';

export interface MissionInfo {
  id: string;
  title: string;
  prompt: string;
  /** le dossier de la mission, sur ton ordinateur */
  folder: string;
  createdAt: number;
  endedAt?: number;
  /** temps de travail cumulé (toutes les reprises comprises) */
  workMs: number;
  status: MissionStatus;
  sessionId?: string;
  model?: string;
  stats: MissionStats;
  files: FileInfo[];
  /** les fichiers joints par l'utilisateur (dans « 첨부/ », archives décompressées comprises), au plus MAX_ATTACHED_LIST */
  attachments?: FileInfo[];
  /** le nombre total de fichiers joints (la liste ci-dessus peut être coupée) */
  attached?: number;
  /** le dernier message du chef, une fois la mission rendue */
  final?: string;
}

/**
 * Ce qui se passe dans le bureau. `who` vaut « chef » ou l'identifiant d'un agent de l'équipe
 * (l'identifiant de l'appel run_subagent qui l'a fait venir).
 */
export type OfficeEvent =
  | { k: 'start'; text: string }
  | { k: 'init'; model: string; auth: string }
  | { k: 'think'; who: string }
  | { k: 'typing'; who: string; text: string }
  | { k: 'say'; who: string; text: string }
  | { k: 'plan'; items: PlanItem[] }
  | { k: 'hire'; id: string; role: Role; type: string; name: string; task: string; prompt: string }
  | { k: 'act'; who: string; id: string; kind: ActKind; tool: string; label: string; detail: string }
  | { k: 'act_done'; who: string; id: string; ok: boolean }
  /** le rapport qu'un agent rend au chef */
  | { k: 'report'; who: string; text: string }
  /** un agent a fini son travail et quitte son poste */
  | { k: 'leave'; who: string; ok: boolean; tokens: number; tools: number; ms: number }
  | { k: 'file'; file: FileInfo; isNew: boolean }
  /** full = la bulle montre l'action en entier (sinon, on répond dans le panneau, où tout est affiché) */
  | { k: 'ask'; who: string; requestId: string; tool: string; label: string; detail: string; full: boolean }
  | { k: 'ask_done'; requestId: string; allow: boolean; cancelled?: boolean }
  | { k: 'end'; ok: boolean; text: string; ms: number; stopped?: boolean }
  | { k: 'error'; message: string };

/** Un événement daté, tel qu'il est enregistré. */
export interface Logged { at: number; ev: OfficeEvent }

export interface DevinInfo { found: boolean; version?: string; path?: string }

/** Une version enregistrée d'un fichier rendu (à chaque modification par l'équipe). */
export interface VersionInfo { id: string; at: number; size: number; by: string }

/** Un passage d'un agent au bureau (pour l'historique de l'équipe). */
export interface TeamEntry {
  missionId: string;
  missionTitle: string;
  at: number;
  id: string;
  name: string;
  role: Role;
  task: string;
  status: 'working' | 'done' | 'failed';
  tools: number;
  tokens: number;
  ms: number;
  report: string;
}

export interface Settings {
  /** le cerveau du chef : '' = le modèle par défaut de Devin */
  chefModel: string;
  /** le cerveau de l'équipe : '' (modèle de sous-agent par défaut de Devin), un modèle, ou inherit (le même que le chef) */
  teamModel: string;
  /** auto : l'équipe décide seule et ne demande que pour les gestes risqués ; ask : elle demande avant chaque commande */
  permission: 'auto' | 'ask';
}

/**
 * Un fichier joint, envoyé par POST /upload?name=… avant le message. Il attend sur le serveur jusqu'à
 * l'envoi (« attachments » = ces id). Une archive (zip, 7z, rar, tar) est décompressée dès la réception.
 */
export interface Upload {
  id: string;
  name: string;
  size: number;
  kind: 'image' | 'archive' | 'file';
  /** archive : le nombre de fichiers décompressés */
  files?: number;
  /** archive : pourquoi elle n'a pas pu être décompressée (le fichier reste joint) */
  error?: string;
  /** archive chiffrée : le mot de passe se donne par POST /upload/unlock?id=… (corps = le mot de passe) */
  locked?: boolean;
}

export const MAX_ATTACHMENTS = 10;
export const MAX_UPLOAD_BYTES = 2 * 1024 ** 3;
export const MAX_ATTACHED_LIST = 500;

// ── Navigateur → serveur ──
export type ClientMsg =
  | { t: 'start'; prompt: string; attachments?: string[] }
  | { t: 'say'; text: string; attachments?: string[] }
  | { t: 'stop' }
  | { t: 'answer'; requestId: string; allow: boolean }
  | { t: 'new' }
  | { t: 'open'; missionId: string; file?: string }
  /** ouvre le dossier du bureau ; « rules » lit et « rules_save » enregistre son règlement */
  | { t: 'open_root' }
  | { t: 'rules' }
  | { t: 'rules_save'; text: string }
  | { t: 'read'; missionId: string; file: string; version?: string }
  | { t: 'versions'; missionId: string; file: string }
  | { t: 'team_history' }
  | { t: 'replay'; missionId: string }
  | { t: 'settings'; settings: Partial<Settings> };

// ── Serveur → navigateur ──
export type ServerMsg =
  | { t: 'hello'; devin: DevinInfo; dir: string; settings: Settings; missions: MissionInfo[]; current: { mission: MissionInfo; log: Logged[] } | null; build?: string }
  | { t: 'mission'; mission: MissionInfo }
  | { t: 'ev'; missionId: string; at: number; ev: OfficeEvent }
  | { t: 'closed'; missionId: string }
  | { t: 'replay'; mission: MissionInfo; log: Logged[] }
  | { t: 'file_text'; missionId: string; file: string; text: string; truncated: boolean; version?: string }
  | { t: 'versions'; missionId: string; file: string; list: VersionInfo[] }
  | { t: 'team_history'; entries: TeamEntry[] }
  | { t: 'settings'; settings: Settings }
  | { t: 'rules'; text: string }
  | { t: 'toast'; kind: 'info' | 'error'; text: string };
