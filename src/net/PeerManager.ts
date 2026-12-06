import type { CardinalDir, Dir8, Elevation } from "../engine/Collision";
import type { MatchSelection } from "../scenes/SelectScene";

interface PeerJsDataConnection {
  open: boolean;
  send(data: unknown): void;
  close(): void;
  on(event: "open" | "close", cb: () => void): void;
  on(event: "data", cb: (data: unknown) => void): void;
  on(event: "error", cb: (err: unknown) => void): void;
}

interface PeerJsInstance {
  destroy(): void;
  connect(id: string, opts?: { reliable?: boolean }): PeerJsDataConnection;
  on(event: "open", cb: (id: string) => void): void;
  on(event: "connection", cb: (conn: PeerJsDataConnection) => void): void;
  on(event: "disconnected" | "close", cb: () => void): void;
  on(event: "error", cb: (err: unknown) => void): void;
}

interface PeerJsConstructor {
  new (id?: string, options?: Record<string, unknown>): PeerJsInstance;
}

export interface NetFighterSnap {
  x: number;
  y: number;
  dir: CardinalDir;
  aimDir: Dir8;
  elev: Elevation;
  hp: number;
  ki: number;
  fly: boolean;
  ss: boolean;
  dead: boolean;
  stun: number;
  guard: boolean;
  charge: boolean;
  guiding: boolean;
  state: string;
  anim: string;
  fi: number;
  jz: number;
  vh: number;
}

export interface NetBeamSnap {
  o: "p1" | "p2";
  ox: number;
  oy: number;
  dir: Dir8;
  angle: number;
  el: Elevation;
  len: number;
  clash: boolean;
  ste: boolean;
  ratio: number;
}

export interface NetProjSnap {
  o: "p1" | "p2";
  x: number;
  y: number;
  dir: Dir8;
  el: Elevation;
  kind: "basic" | "special";
  dmg: number;
}

export interface NetOrbSnap {
  o: "p1" | "p2";
  kind: "genki_dama" | "supernova";
  x: number;
  y: number;
  tx: number;
  ty: number;
  el: Elevation;
  rad: number;
  fly: boolean;
}

export interface NetReticleSnap {
  o: "p1" | "p2";
  kind: "death_beam" | "supernova";
  x: number;
  y: number;
  el: Elevation;
  rad: number;
  prog: number;
}

export interface NetArenaSnapshot {
  f: [NetFighterSnap, NetFighterSnap];
  beams: NetBeamSnap[];
  projs: NetProjSnap[];
  orbs: NetOrbSnap[];
  rets: NetReticleSnap[];
  rocks: number[];
  clash: { x: number; y: number; bal: number; rem: number } | null;
  winId: "p1" | "p2" | null;
  winLbl: string | null;
}

export type NetMessage =
  | { t: "start"; sel: MatchSelection }
  | { t: "in"; mask: number }
  | { t: "st"; snap: NetArenaSnapshot }
  | { t: "rematch" }
  | { t: "menu" };

export type PeerRole = "host" | "guest" | null;
export type PeerStatus =
  | "idle"
  | "creating"
  | "waiting"
  | "connecting"
  | "connected"
  | "error";

const PEER_PREFIX = "dbz-arena-remake-";
const ROOM_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

export class PeerManager {
  role: PeerRole = null;
  roomCode = "";
  status: PeerStatus = "idle";
  errorMessage = "";

  private peer: PeerJsInstance | null = null;
  private conn: PeerJsDataConnection | null = null;
  private readonly onStatusChange: () => void;
  private readonly onMessage: (msg: NetMessage) => void;

  constructor(params: {
    onStatusChange: () => void;
    onMessage: (msg: NetMessage) => void;
  }) {
    this.onStatusChange = params.onStatusChange;
    this.onMessage = params.onMessage;
  }

  get isConnected(): boolean {
    return this.status === "connected" && Boolean(this.conn?.open);
  }

  private getPeerCtor(): PeerJsConstructor | null {
    const ctor = (globalThis as { Peer?: PeerJsConstructor }).Peer;
    return typeof ctor === "function" ? ctor : null;
  }

  private setStatus(status: PeerStatus, error = ""): void {
    this.status = status;
    this.errorMessage = error;
    this.onStatusChange();
  }

  createRoom(): void {
    this.disconnect();
    const PeerCtor = this.getPeerCtor();
    if (!PeerCtor) {
      this.setStatus("error", "PeerJS indisponivel (verifique internet)");
      return;
    }

    this.role = "host";
    this.roomCode = generateRoomCode();
    this.setStatus("creating");

    const peer = new PeerCtor(`${PEER_PREFIX}${this.roomCode}`);
    this.peer = peer;

    peer.on("open", () => {
      if (this.peer !== peer) return;
      this.setStatus("waiting");
    });

    peer.on("connection", (conn) => {
      if (this.peer !== peer) return;
      if (this.conn && this.conn !== conn) {
        this.conn.close();
      }
      this.attachConnection(conn);
    });

    peer.on("error", (err) => {
      if (this.peer !== peer) return;
      this.setStatus("error", this.formatError(err));
    });
  }

  joinRoom(rawCode: string): void {
    const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 4) {
      this.setStatus("error", "Digite os 4 caracteres da sala");
      return;
    }

    this.disconnect();
    const PeerCtor = this.getPeerCtor();
    if (!PeerCtor) {
      this.setStatus("error", "PeerJS indisponivel (verifique internet)");
      return;
    }

    this.role = "guest";
    this.roomCode = clean.slice(0, 4);
    this.setStatus("connecting");

    const peer = new PeerCtor();
    this.peer = peer;

    peer.on("open", () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(`${PEER_PREFIX}${this.roomCode}`, {
        reliable: false,
      });
      this.attachConnection(conn);
    });

    peer.on("error", (err) => {
      if (this.peer !== peer) return;
      this.setStatus("error", this.formatError(err));
    });
  }

  private attachConnection(conn: PeerJsDataConnection): void {
    this.conn = conn;

    conn.on("open", () => {
      if (this.conn !== conn) return;
      this.setStatus("connected");
    });

    conn.on("data", (data) => {
      if (this.conn !== conn || !data || typeof data !== "object") return;
      const msg = data as NetMessage;
      if (typeof msg.t === "string") {
        this.onMessage(msg);
      }
    });

    conn.on("close", () => {
      if (this.conn !== conn) return;
      this.conn = null;
      if (this.role === "host" && this.peer) {
        this.setStatus("waiting");
      } else {
        this.setStatus("error", "Conexao encerrada");
      }
    });

    conn.on("error", (err) => {
      if (this.conn !== conn) return;
      this.setStatus("error", this.formatError(err));
    });
  }

  send(msg: NetMessage): void {
    if (!this.conn || !this.conn.open) return;
    try {
      this.conn.send(msg);
    } catch {
      // Ignore transient WebRTC send errors
    }
  }

  disconnect(): void {
    if (this.conn) {
      this.conn.close();
      this.conn = null;
    }
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.role = null;
    this.roomCode = "";
    this.setStatus("idle");
  }

  private formatError(err: unknown): string {
    if (err && typeof err === "object" && "type" in err) {
      const type = String((err as { type: unknown }).type);
      if (type === "peer-unavailable") return "Sala nao encontrada";
      if (type === "unavailable-id") return "Codigo em uso, tente novamente";
      return `Erro P2P: ${type}`;
    }
    return err instanceof Error ? err.message : "Falha na conexao P2P";
  }
}
