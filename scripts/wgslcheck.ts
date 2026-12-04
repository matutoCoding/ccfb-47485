import { readFileSync } from 'node:fs';
const src = readFileSync('src/render/gpu.ts', 'utf8');
const m = src.match(/const WGSL = \/\* wgsl \*\/ `([\s\S]*?)`;/);
if (!m) { console.error('未找到 WGSL'); process.exit(1); }
const wgsl = m[1];
const count = (s: string, c: string) => s.split(c).length - 1;
const checks: [string, boolean][] = [
  ['struct Uniforms 声明', wgsl.includes('struct Uniforms')],
  ['vertex 入口 vsMain', wgsl.includes('fn vsMain')],
  ['fragment 入口 fsMain', wgsl.includes('fn fsMain')],
  ['uniform 绑定 group0/binding0', wgsl.includes('@group(0) @binding(0)')],
  ['surface 数组 32', wgsl.includes('array<f32, 32>')],
  ['花括号平衡', count(wgsl, '{') === count(wgsl, '}')],
  ['圆括号平衡', count(wgsl, '(') === count(wgsl, ')')],
  ['JS uniform surface 偏移 index 16', src.includes('f32[16 + i]')],
];
let fail = 0;
for (const [n, ok] of checks) { console.log(`  ${ok ? '✓' : '✗'} ${n}`); if (!ok) fail++; }
console.log(fail === 0 ? '\n✅ WGSL 静态检查通过\n' : '\n❌ 检查失败\n');
process.exit(fail ? 1 : 0);
