// 领域模型类型定义

export type CupShape = 'straight' | 'tumbler' | 'jar';
export type VesselMaterial = 'glass' | 'ceramic' | 'metal';
export type WaxKind = 'soy' | 'coconut' | 'bees';

export interface Vessel {
  id: string;
  name: string;
  shape: CupShape;
  /** 上口内径 mm */
  diameter: number;
  material: VesselMaterial;
  /** 杯壁厚度 mm */
  wallThickness: number;
  /** 杯高 mm */
  height: number;
  /** 初始注蜡高度 mm */
  fillHeight: number;
  note?: string;
}

export interface WaxBlend {
  id: string;
  name: string;
  /** 三种蜡质量分数,和为 1 */
  ratio: Record<WaxKind, number>;
  /** 香精添加比例 (质量分数,如 0.06 表示 6%) */
  fragranceLoad: number;
  note?: string;
}

export interface Wick {
  id: string;
  name: string;
  /** 烛芯型号,如 CD-12 */
  model: string;
  /** 标称直径 mm */
  thickness: number;
  /** 建议适配杯径下限/上限 mm */
  fitMin: number;
  fitMax: number;
  note?: string;
}

export interface Recipe {
  id: string;
  name: string;
  vesselId: string;
  waxId: string;
  wickId: string;
  createdAt: number;
  updatedAt: number;
  note?: string;
}

/** 某一时刻的熔池采样 */
export interface SimSample {
  /** 已燃烧时间 s */
  t: number;
  /** 熔池直径 mm(取液体区最大径向跨度) */
  poolDiameter: number;
  /** 中心熔池深度 mm(自初始蜡面起向下) */
  poolDepth: number;
  /** 当前蜡面半径 mm(中心线处) */
  centerSurfaceZ: number;
  /** 径向蜡面轮廓(网格列数长度),mm,自杯底起 */
  surface: number[];
  /** 火焰高度 mm */
  flameHeight: number;
  /** 瞬时发热功率 W */
  power: number;
  /** 0-1 冒烟指数 */
  smoke: number;
  /** 已消耗蜡质量 g */
  consumedG: number;
}

export type IssueCode = 'tunnel' | 'drown' | 'smoke' | 'drip';

export interface DiagnosisIssue {
  code: IssueCode;
  level: 'ok' | 'warn' | 'bad';
  title: string;
  detail: string;
}

export interface DiagnosisReport {
  score: number;
  issues: DiagnosisIssue[];
  /** 熔池到达杯壁的时间 s,null 表示 4 小时内未到达 */
  wallReachTime: number | null;
  /** 4h 末熔池直径 / 杯内径 */
  finalFillRatio: number;
  /** 4h 末中心熔深 mm */
  finalDepth: number;
  /** 峰值冒烟指数 */
  peakSmoke: number;
  /** 淹芯累计时长 s */
  drownSeconds: number;
}

export interface SimResult {
  recipeId: string;
  durationSec: number;
  wallReachTime: number | null;
  samples: SimSample[];
  diagnosis: DiagnosisReport;
  /** 结束时刻温度场(逐列,列长 nr),用于截面云图 */
  finalTemps: number[];
  gridNr: number;
  gridNz: number;
  cellMm: number;
  elapsedMs: number;
}

export interface LibraryExport {
  format: 'candle-lab-export';
  version: 1;
  exportedAt: number;
  vessels: Vessel[];
  waxes: WaxBlend[];
  wicks: Wick[];
  recipes: Recipe[];
}
