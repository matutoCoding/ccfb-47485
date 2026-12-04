// 渲染器共享状态(WebGPU 与 2D 回退渲染器通用)
import type { CupShape, VesselMaterial } from '../types';

export interface RenderState {
  /** 动画时间 s */
  time: number;
  /** 火焰高度归一化 0.6-1.6 */
  flame: number;
  /** 冒烟指数 0-1 */
  smoke: number;
  /** 杯壁透光率 0-1 */
  transparency: number;
  /** 熔池半径 / 杯内半径 0-1 */
  poolRatio: number;
  /** 中心熔深 / 杯高 0-1 */
  depthNorm: number;
  /** 杯型 0 直筒 1 tumbler 2 罐形(材质另传) */
  shape: number;
  material: VesselMaterial;
  cupShape: CupShape;
  /** 淹芯 0-1 */
  drown: number;
  /** 挂壁风险 0-1 */
  drip: number;
  /** 蜡色 RGB 0-1 */
  tint: [number, number, number];
  /** 蜡面轮廓,26 个归一化高度(自杯底) */
  surface: number[];
}
