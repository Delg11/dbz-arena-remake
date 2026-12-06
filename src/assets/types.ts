export type Point2D = [number, number];

export interface FrameMeta {
  x: number;
  y: number;
  w: number;
  h: number;
  hot_spot: Point2D;
  action_point: Point2D;
}

export interface AnimationDirectionData {
  min_speed: number;
  max_speed: number;
  repeat: number;
  back_to: number;
  frames: string[];
}

export interface AnimationData {
  slot: number;
  directions: Record<string, AnimationDirectionData>;
}

export interface SpriteSheetData {
  name: string;
  image: string;
  sheetWidth: number;
  sheetHeight: number;
  frames: Record<string, FrameMeta>;
  animations: Record<string, AnimationData>;
}

export interface LoadedSpriteSheet {
  data: SpriteSheetData;
  image: HTMLImageElement;
}

export interface ArenaPlacement {
  x: number;
  y: number;
  frameId: string;
  name: string;
}

export interface ArenaSheetData {
  level: number;
  width: number;
  height: number;
  image: string;
  sheetWidth: number;
  sheetHeight: number;
  groundTile: string | null;
  frames: Record<string, FrameMeta>;
  placements: ArenaPlacement[];
}

export interface LoadedArenaSheet {
  data: ArenaSheetData;
  image: HTMLImageElement;
}

export type SpecialType =
  | "kamehameha"
  | "masenko"
  | "kienzan"
  | "homing"
  | "kikoho"
  | "burning"
  | "shield"
  | "death_beam";

export type UltimateType =
  | "genki_dama"
  | "super_masenko"
  | "taiyoken_kienzan"
  | "makankosappo"
  | "shin_kikoho"
  | "heat_dome"
  | "final_explosion"
  | "supernova";

export type PassiveType =
  | "zenkai"
  | "rage"
  | "fast_ki"
  | "regen"
  | "martial"
  | "agile_tp"
  | "pride"
  | "tyrant";

export interface FighterRosterEntry {
  id: string;
  name: string;
  baseSheet: string;
  superSheet: string;
  superLabel: string;
  shotSheet: string;
  beamSheet: string;
  portraitFrame: string;
  voiceKey: string;
  accentColor: string;
  specialType: SpecialType;
  specialName: string;
  ultimateType: UltimateType;
  ultimateName: string;
  passiveType: PassiveType;
  passiveLabel: string;
  maxHp: number;
  speedMult: number;
  powerMult: number;
}

export interface ArenaRosterEntry {
  id: string;
  name: string;
  sheet: string;
  bgm: string;
}

export interface RosterData {
  fighters: FighterRosterEntry[];
  arenas: ArenaRosterEntry[];
}
