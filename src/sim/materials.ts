// 蜡材、烛芯、容器材料的物性参数(经验值,服务于工程级趋势仿真)
import type { VesselMaterial, WaxBlend, WaxKind } from '../types';

export interface WaxProps {
  /** 固态密度 kg/m3 */
  density: number;
  /** 液态密度 kg/m3 */
  densityLiquid: number;
  /** 熔点(凝固点)K */
  meltK: number;
  /** 潜热 J/kg */
  latent: number;
  /** 固态导热 W/(m·K) */
  kSolid: number;
  /** 液态导热 W/(m·K) */
  kLiquid: number;
  /** 固态比热 J/(kg·K) */
  cpSolid: number;
  /** 液态比热 J/(kg·K) */
  cpLiquid: number;
  /** 运动粘度 mm2/s(液态,影响挂壁与烛泪) */
  viscosity: number;
}

// 数据来源:常见蜡烛蜡材手册物性的工程折中值
export const WAX_PROPS: Record<WaxKind, WaxProps> = {
  soy: {
    density: 920, densityLiquid: 880,
    meltK: 51 + 273.15, latent: 165000,
    kSolid: 0.23, kLiquid: 0.18,
    cpSolid: 1900, cpLiquid: 2200,
    viscosity: 52,
  },
  coconut: {
    density: 910, densityLiquid: 870,
    meltK: 27 + 273.15, latent: 135000,
    kSolid: 0.21, kLiquid: 0.17,
    cpSolid: 1800, cpLiquid: 2100,
    viscosity: 28,
  },
  bees: {
    density: 960, densityLiquid: 925,
    meltK: 63 + 273.15, latent: 175000,
    kSolid: 0.28, kLiquid: 0.22,
    cpSolid: 2000, cpLiquid: 2300,
    viscosity: 78,
  },
};

export const WAX_LABEL: Record<WaxKind, string> = {
  soy: '大豆蜡',
  coconut: '椰子蜡',
  bees: '蜂蜡',
};

export interface BlendedProps {
  density: number;
  densityLiquid: number;
  meltK: number;
  latent: number;
  kSolid: number;
  kLiquid: number;
  cpSolid: number;
  cpLiquid: number;
  viscosity: number;
  /** 混合蜡有效体积热容(固态)J/(m3·K) */
  volCpSolid: number;
  volCpLiquid: number;
  /** 单位体积潜热 J/m3 */
  volLatent: number;
}

/** 按质量分数加权混合(潜热/比热/熔点按质量加权,导热按体积分数近似) */
export function blendWax(blend: WaxBlend): BlendedProps {
  const r = blend.ratio;
  const kinds = Object.keys(r) as WaxKind[];
  const weighted = (pick: (p: WaxProps) => number) =>
    kinds.reduce((s, k) => s + r[k] * pick(WAX_PROPS[k]), 0);

  const density = weighted((p) => p.density);
  const densityLiquid = weighted((p) => p.densityLiquid);
  const meltK = weighted((p) => p.meltK);
  const latent = weighted((p) => p.latent);
  const cpSolid = weighted((p) => p.cpSolid);
  const cpLiquid = weighted((p) => p.cpLiquid);
  const viscosity = weighted((p) => p.viscosity);

  // 导热系数:体积分数加权(密度不同,质量分数需换算)
  const volFrac = (k: WaxKind) => (r[k] / WAX_PROPS[k].density) /
    kinds.reduce((s, kk) => s + r[kk] / WAX_PROPS[kk].density, 0);
  const kSolid = kinds.reduce((s, k) => s + volFrac(k) * WAX_PROPS[k].kSolid, 0);
  const kLiquid = kinds.reduce((s, k) => s + volFrac(k) * WAX_PROPS[k].kLiquid, 0);

  // 香精会轻微降低导热、提高粘度
  const f = blend.fragranceLoad;
  return {
    density, densityLiquid, meltK, latent,
    kSolid: kSolid * (1 - 0.35 * f),
    kLiquid: kLiquid * (1 - 0.35 * f),
    cpSolid, cpLiquid,
    viscosity: viscosity * (1 + 2.2 * f),
    volCpSolid: density * cpSolid,
    volCpLiquid: densityLiquid * cpLiquid,
    volLatent: density * latent,
  };
}

export interface VesselMatProps {
  /** 杯壁导热 W/(m·K) */
  kWall: number;
  /** 透光率 0-1(玻璃透光,陶瓷金属不透) */
  transparency: number;
  label: string;
}

export const VESSEL_MAT: Record<VesselMaterial, VesselMatProps> = {
  glass: { kWall: 1.0, transparency: 0.82, label: '玻璃' },
  ceramic: { kWall: 0.9, transparency: 0, label: '陶瓷' },
  metal: { kWall: 55, transparency: 0, label: '金属' },
};

export const SHAPE_LABEL: Record<string, string> = {
  straight: '直筒杯',
  tumbler: '收底 Tumbler',
  jar: '宽口罐',
};

export const ROOM_K = 25 + 273.15;
