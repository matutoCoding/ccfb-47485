// 首批测试数据:7 容器 + 6 蜡方 + 6 烛芯 + 12 配方
// 配方刻意覆盖:标准合格、隧道、淹芯、冒烟、挂壁等典型工况
import type { Recipe, Vessel, WaxBlend, Wick } from './types';

export const SEED_VESSELS: Vessel[] = [
  { id: 'v-tumbler-70', name: '经典 Tumbler 70', shape: 'tumbler', diameter: 70, material: 'glass', wallThickness: 3, height: 85, fillHeight: 70, note: '工作室主力杯型' },
  { id: 'v-straight-60', name: '直口试香杯 60', shape: 'straight', diameter: 60, material: 'glass', wallThickness: 2.5, height: 75, fillHeight: 62 },
  { id: 'v-straight-80', name: '直筒大杯 80', shape: 'straight', diameter: 80, material: 'glass', wallThickness: 3, height: 95, fillHeight: 80 },
  { id: 'v-jar-90', name: '宽口罐 90', shape: 'jar', diameter: 90, material: 'glass', wallThickness: 3.5, height: 100, fillHeight: 82 },
  { id: 'v-ceramic-65', name: '陶瓷香氛杯 65', shape: 'straight', diameter: 65, material: 'ceramic', wallThickness: 5, height: 80, fillHeight: 66, note: '厚壁,热损大' },
  { id: 'v-tin-75', name: '马口铁旅行罐 75', shape: 'straight', diameter: 75, material: 'metal', wallThickness: 0.4, height: 55, fillHeight: 45 },
  { id: 'v-slim-50', name: '细长伴手礼杯 50', shape: 'straight', diameter: 50, material: 'glass', wallThickness: 2, height: 90, fillHeight: 78 },
];

export const SEED_WAXES: WaxBlend[] = [
  { id: 'w-soy100', name: '纯大豆蜡 464', ratio: { soy: 1, coconut: 0, bees: 0 }, fragranceLoad: 0.06, note: '基线配方' },
  { id: 'w-coco80-bee20', name: '椰蜡 80 / 蜂蜡 20', ratio: { soy: 0, coconut: 0.8, bees: 0.2 }, fragranceLoad: 0.08 },
  { id: 'w-soy70-coco30', name: '大豆 70 / 椰蜡 30', ratio: { soy: 0.7, coconut: 0.3, bees: 0 }, fragranceLoad: 0.07 },
  { id: 'w-bee50-soy50', name: '蜂蜡 50 / 大豆 50', ratio: { soy: 0.5, coconut: 0, bees: 0.5 }, fragranceLoad: 0.05, note: '高熔点硬蜡' },
  { id: 'w-coco60-soy40', name: '椰蜡 60 / 大豆 40', ratio: { soy: 0.4, coconut: 0.6, bees: 0 }, fragranceLoad: 0.10, note: '高香精负载' },
  { id: 'w-triple', name: '三合一经典方', ratio: { soy: 0.5, coconut: 0.35, bees: 0.15 }, fragranceLoad: 0.08 },
];

export const SEED_WICKS: Wick[] = [
  { id: 'k-cd6', name: 'CD-6 烛芯', model: 'CD-6', thickness: 1.2, fitMin: 50, fitMax: 62 },
  { id: 'k-cd10', name: 'CD-10 烛芯', model: 'CD-10', thickness: 1.6, fitMin: 60, fitMax: 75 },
  { id: 'k-cd14', name: 'CD-14 烛芯', model: 'CD-14', thickness: 2.0, fitMin: 72, fitMax: 88 },
  { id: 'k-cd18', name: 'CD-18 烛芯', model: 'CD-18', thickness: 2.4, fitMin: 82, fitMax: 100 },
  { id: 'k-eco4', name: 'ECO-4 木片感纸芯', model: 'ECO-4', thickness: 1.0, fitMin: 40, fitMax: 55 },
  { id: 'k-lx16', name: 'LX-16 维稳芯', model: 'LX-16', thickness: 1.8, fitMin: 65, fitMax: 82 },
];

const now = Date.now();
export const SEED_RECIPES: Recipe[] = [
  { id: 'r-01', name: '01 标杆款 · 豆蜡 Tumbler', vesselId: 'v-tumbler-70', waxId: 'w-soy100', wickId: 'k-cd10', createdAt: now, updatedAt: now, note: '预期均衡,对照组' },
  { id: 'r-02', name: '02 细芯大杯 · 隧道风险', vesselId: 'v-straight-80', waxId: 'w-bee50-soy50', wickId: 'k-cd6', createdAt: now, updatedAt: now, note: '芯过细+高熔点,刻意制造隧道' },
  { id: 'r-03', name: '03 粗芯小杯 · 冒烟积碳', vesselId: 'v-straight-60', waxId: 'w-coco60-soy40', wickId: 'k-cd18', createdAt: now, updatedAt: now, note: '芯过粗+高香精,刻意制造冒烟' },
  { id: 'r-04', name: '04 深杯软蜡 · 淹芯风险', vesselId: 'v-jar-90', waxId: 'w-coco80-bee20', wickId: 'k-cd14', createdAt: now, updatedAt: now, note: '低熔点椰蜡液池深' },
  { id: 'r-05', name: '05 厚壁陶瓷 · 热损挑战', vesselId: 'v-ceramic-65', waxId: 'w-triple', wickId: 'k-lx16', createdAt: now, updatedAt: now },
  { id: 'r-06', name: '06 金属旅行罐 · 快熔款', vesselId: 'v-tin-75', waxId: 'w-soy70-coco30', wickId: 'k-cd10', createdAt: now, updatedAt: now, note: '金属导热快,熔池应迅速到壁' },
  { id: 'r-07', name: '07 细长伴手礼 · 适配款', vesselId: 'v-slim-50', waxId: 'w-coco80-bee20', wickId: 'k-cd6', createdAt: now, updatedAt: now },
  { id: 'r-08', name: '08 大罐三合一 · 大火焰', vesselId: 'v-jar-90', waxId: 'w-triple', wickId: 'k-cd18', createdAt: now, updatedAt: now },
  { id: 'r-09', name: '09 Tumbler 高香精装', vesselId: 'v-tumbler-70', waxId: 'w-coco60-soy40', wickId: 'k-lx16', createdAt: now, updatedAt: now },
  { id: 'r-10', name: '10 蜂蜡硬蜡直筒 · 慢熔', vesselId: 'v-straight-80', waxId: 'w-bee50-soy50', wickId: 'k-cd14', createdAt: now, updatedAt: now },
  { id: 'r-11', name: '11 纸芯小杯 · 温和燃烧', vesselId: 'v-straight-60', waxId: 'w-soy70-coco30', wickId: 'k-eco4', createdAt: now, updatedAt: now },
  { id: 'r-12', name: '12 陶瓷杯细芯 · 极端隧道', vesselId: 'v-ceramic-65', waxId: 'w-bee50-soy50', wickId: 'k-eco4', createdAt: now, updatedAt: now, note: '最坏工况组合' },
];
