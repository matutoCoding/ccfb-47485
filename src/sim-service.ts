// 仿真服务:组装引擎输入、运行并缓存结果
import type { Recipe, SimResult } from './types';
import { runSimulation, type EngineInput } from './sim/engine';
import { findVessel, findWax, findWick, state } from './state';

export function buildEngineInput(recipe: Recipe): EngineInput | null {
  const vessel = findVessel(recipe.vesselId);
  const wax = findWax(recipe.waxId);
  const wick = findWick(recipe.wickId);
  if (!vessel || !wax || !wick) return null;
  return { vessel, wax, wick };
}

export function runRecipe(recipe: Recipe, durationSec = 4 * 3600, useCache = true): SimResult | null {
  if (useCache) {
    const cached = state.simCache.get(recipe.id);
    if (cached && cached.durationSec === durationSec) return cached;
  }
  const input = buildEngineInput(recipe);
  if (!input) return null;
  const result = runSimulation(input, durationSec);
  result.recipeId = recipe.id;
  state.simCache.set(recipe.id, result);
  return result;
}

export function getCached(recipeId: string): SimResult | undefined {
  return state.simCache.get(recipeId);
}
