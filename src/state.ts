// 应用级内存状态:实体数据 + 仿真结果缓存
import type { Recipe, SimResult, Vessel, WaxBlend, Wick } from './types';
import { getAll, putOne, deleteOne, STORES } from './db';
import { SEED_RECIPES, SEED_VESSELS, SEED_WAXES, SEED_WICKS } from './seed';

export interface AppState {
  vessels: Vessel[];
  waxes: WaxBlend[];
  wicks: Wick[];
  recipes: Recipe[];
  /** recipeId → 最近一次仿真结果 */
  simCache: Map<string, SimResult>;
}

export const state: AppState = {
  vessels: [],
  waxes: [],
  wicks: [],
  recipes: [],
  simCache: new Map(),
};

export async function loadState(): Promise<void> {
  state.vessels = await getAll<Vessel>('vessels');
  state.waxes = await getAll<WaxBlend>('waxes');
  state.wicks = await getAll<Wick>('wicks');
  state.recipes = await getAll<Recipe>('recipes');
  if (state.vessels.length === 0 && state.recipes.length === 0) {
    await seedAll();
  }
}

async function seedAll(): Promise<void> {
  await Promise.all([
    ...SEED_VESSELS.map((v) => putOne('vessels', v)),
    ...SEED_WAXES.map((v) => putOne('waxes', v)),
    ...SEED_WICKS.map((v) => putOne('wicks', v)),
    ...SEED_RECIPES.map((v) => putOne('recipes', v)),
  ]);
  state.vessels = [...SEED_VESSELS];
  state.waxes = [...SEED_WAXES];
  state.wicks = [...SEED_WICKS];
  state.recipes = [...SEED_RECIPES];
}

export async function saveEntity(store: (typeof STORES)[number], item: { id: string }): Promise<void> {
  await putOne(store, item);
}

export async function removeEntity(store: (typeof STORES)[number], id: string): Promise<void> {
  await deleteOne(store, id);
  if (store === 'recipes') state.simCache.delete(id);
}

export function findVessel(id: string): Vessel | undefined {
  return state.vessels.find((v) => v.id === id);
}
export function findWax(id: string): WaxBlend | undefined {
  return state.waxes.find((v) => v.id === id);
}
export function findWick(id: string): Wick | undefined {
  return state.wicks.find((v) => v.id === id);
}

/** 配方是否被其他配方引用(删除容器/蜡/芯时校验) */
export function usageOf(kind: 'vesselId' | 'waxId' | 'wickId', id: string): Recipe[] {
  return state.recipes.filter((r) => r[kind] === id);
}
