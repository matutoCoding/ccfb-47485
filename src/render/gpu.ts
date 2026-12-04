// WebGPU 蜡烛场景渲染器:全屏三角形 + WGSL 片元 SDF 合成
import type { CupShape, VesselMaterial } from '../types';
import type { RenderState } from './render-state';

const WGSL = /* wgsl */ `
struct Uniforms {
  resolution: vec2f,
  time: f32,
  flame: f32,
  smoke: f32,
  transparency: f32,
  poolRatio: f32,
  depthNorm: f32,
  shape: f32,
  drown: f32,
  drip: f32,
  pad0: f32,
  tint: vec3f,
  pad1: f32,
  surface: array<f32, 32>,
};
@group(0) @binding(0) var<uniform> U: Uniforms;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453123);
}
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm(p: vec2f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var k = 0; k < 4; k = k + 1) {
    v = v + a * vnoise(q);
    q = q * 2.03 + vec2f(17.3, 9.1);
    a = a * 0.5;
  }
  return v;
}

fn sdEllipse(p: vec2f, e: vec2f) -> f32 {
  let q = abs(p) / e;
  return (length(q) - 1.0) * min(e.x, e.y);
}

// 表面轮廓(归一化半径 0..1 → 蜡面场景高度)
// 输入 h 为相对初始注蜡面的比例(1.0=初始平面,<1 表示熔化下沉),
// 映射到杯内坐标:初始蜡面约在 y=1.0,杯底 0.05
fn profileH(xn: f32) -> f32 {
  let a = abs(xn);
  let fi = clamp(a, 0.0, 0.999) * 25.0;
  let i0 = i32(fi);
  let fr = fract(fi);
  let h = mix(U.surface[i0], U.surface[min(i0 + 1, 25)], fr);
  // 归一化 1.0 = 初始注蜡面(杯口 y≈1.18 下方约 y=0.98),杯底 0.05
  return 0.05 + h * 0.93;
}

fn sdfScene(p: vec2f) -> f32 {
  // 杯体外轮廓(用于杯壁材质)
  let cup = sdEllipse(p - vec2f(0.0, 0.52), vec2f(1.06, 0.62));
  return cup;
}

@fragment
fn fsMain(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy * 2.0 - U.resolution) / vec2f(U.resolution.y, U.resolution.y);
  // 场景坐标:杯半径=1,杯底 y=0
  let p = vec2f(uv.x * 1.35, uv.y * 1.35 + 0.18);
  let t = U.time;

  // ---------- 背景 ----------
  var col = mix(vec3f(0.055, 0.05, 0.075), vec3f(0.10, 0.085, 0.115), clamp(p.y * 0.5 + 0.5, 0.0, 1.0));
  let flameBase = vec2f(0.0, profileH(0.0) + 0.05 + U.drown * 0.06);
  let glow = exp(-dot(p - flameBase, p - flameBase) * 2.2);
  col = col + vec3f(1.0, 0.55, 0.22) * glow * (0.22 + 0.5 * U.flame) * (0.35 + 0.65 * U.transparency);

  let inside = abs(p.x) < 0.985 && p.y > 0.02 && p.y < 1.22;
  let surfH = profileH(clamp(p.x / 0.985, -0.999, 0.999));
  let xn = abs(p.x) / 0.985;
  let isLiquid = xn < U.poolRatio;

  // ---------- 蜡体 ----------
  if (inside && p.y < surfH + 0.012) {
    let depth = surfH - p.y;
    if (isLiquid) {
      // 液态蜡:中心偏暖、高光带
      let warm = exp(-xn * xn * 3.0) * 0.12;
      var lc = U.tint * (0.82 + warm) + vec3f(0.10, 0.05, 0.02);
      let band = exp(-pow((p.y - surfH + 0.02) * 22.0, 2.0)) * (0.18 + 0.25 * (1.0 - xn));
      lc = lc + vec3f(1.0, 0.92, 0.78) * band;
      let shade = clamp(0.75 + 0.25 * depth, 0.0, 1.0);
      col = lc * shade;
    } else {
      // 固态蜡:哑光奶油色,带薄层纹理
      let n = fbm(vec2f(p.x * 9.0, p.y * 7.0)) * 0.05;
      col = U.tint * (0.92 + n) + vec3f(0.06, 0.05, 0.045);
    }
    // 固液交界亮线
    if (abs(xn - U.poolRatio) < 0.015 && isLiquid == false) {}
    let edge = 1.0 - smoothstep(0.0, 0.02, abs(xn - U.poolRatio));
    col = col + vec3f(0.9, 0.75, 0.55) * edge * 0.25;
  }

  // ---------- 杯壁 ----------
  let wallBand = abs(p.x) > 0.985 && abs(p.x) < 1.09 && p.y > 0.0 && p.y < 1.2;
  if (wallBand) {
    if (U.shape > 1.5) {
      // 金属
      let m = 0.55 + 0.25 * sin(p.y * 22.0 + p.x * 8.0);
      col = vec3f(m * 0.85, m * 0.82, m * 0.78);
    } else if (U.shape > 0.5) {
      // 陶瓷
      col = mix(vec3f(0.82, 0.78, 0.72), vec3f(0.62, 0.58, 0.55), p.y * 0.4);
      col = col + vec3f(1.0, 0.6, 0.3) * glow * 0.12;
    } else {
      // 玻璃:半透明 + 边缘高光线
      let glass = vec3f(0.72, 0.82, 0.88) * (0.10 + 0.18 * U.transparency);
      let rim = 1.0 - smoothstep(0.0, 0.012, abs(abs(p.x) - 1.085));
      col = mix(col, glass + col * 0.7, 0.55 + 0.35 * U.transparency);
      col = col + vec3f(0.9, 0.95, 1.0) * rim * 0.35;
      // 火焰透过杯壁的光
      col = col + vec3f(1.0, 0.62, 0.28) * glow * 0.5 * U.transparency;
    }
  }
  // 杯口椭圆沿
  let rimY = 1.18 + 0.035 * sin(clamp(p.x / 1.1, 0.0, 1.0) * 3.14159);
  if (abs(p.x) < 1.1 && abs(p.y - rimY) < 0.022) {
    let rc = U.shape > 1.5 ? vec3f(0.8, 0.78, 0.74) : vec3f(0.85, 0.9, 0.92);
    col = mix(col, rc, 0.7);
  }
  // 杯底
  if (abs(p.x) < 1.05 && p.y < 0.05 && p.y > -0.02) {
    col = col * 0.55 + vec3f(0.1, 0.09, 0.08) * 0.45;
  }

  // ---------- 烛泪挂壁(内壁) ----------
  if (U.drip > 0.05 && inside && xn > 0.86) {
    let d1 = sdEllipse(p - vec2f(0.9, surfH * 0.82), vec2f(0.035, 0.07 * U.drip + 0.02));
    let d2 = sdEllipse(p - vec2f(-0.92, surfH * 0.68), vec2f(0.028, 0.05 * U.drip + 0.015));
    let dripMask = (1.0 - smoothstep(0.0, 0.015, min(d1, d2))) * U.drip;
    col = mix(col, U.tint * 0.95 + vec3f(0.08, 0.05, 0.03), dripMask * 0.9);
  }

  // ---------- 烛芯 ----------
  let wickTop = flameBase.y + 0.12;
  if (abs(p.x) < 0.014 && p.y > surfH - 0.02 && p.y < wickTop) {
    col = vec3f(0.08, 0.06, 0.05);
  }

  // ---------- 火焰(双泪滴 SDF + 噪声摇曳) ----------
  let sway = (fbm(vec2f(t * 1.7, 3.1)) - 0.5) * 0.10 * U.flame;
  let fh = 0.22 * U.flame;
  let fp = p - flameBase - vec2f(sway, fh * 0.5);
  let body = sdEllipse(fp, vec2f(0.055 + 0.02 * U.flame, fh));
  let tip = sdEllipse(fp - vec2f(sway * 0.6, fh * 0.55), vec2f(0.035, fh * 0.75));
  let flameD = min(body, tip);
  if (flameD < 0.0) {
    let grad = clamp(-flameD / (fh * 1.2), 0.0, 1.0);
    let outer = vec3f(1.0, 0.42, 0.12);
    let inner = vec3f(1.0, 0.85, 0.45);
    var fc = mix(outer, inner, pow(grad, 1.4));
    let blue = 1.0 - smoothstep(0.0, 0.05, length(fp - vec2f(0.0, -fh * 0.35)));
    fc = mix(fc, vec3f(0.35, 0.55, 1.0), blue * 0.55);
    let flick = 0.85 + 0.3 * fbm(vec2f(t * 6.0, p.y * 4.0));
    col = col * 0.25 + fc * flick;
  }

  // ---------- 烟雾 ----------
  if (U.smoke > 0.05) {
    let sp = p - vec2f(sway * 0.4, flameBase.y + fh * 1.4);
    let rise = sp.y;
    let q = vec2f(sp.x * 3.5 + fbm(vec2f(t * 0.6, rise * 2.0)), rise * 1.6 - t * 0.45);
    let sn = fbm(q);
    let smokeMask = smoothstep(0.35, 0.75, sn) * smoothstep(0.05, 0.2, rise) *
      (1.0 - smoothstep(0.55, 0.9, rise)) * U.smoke;
    col = mix(col, vec3f(0.32, 0.31, 0.33), clamp(smokeMask * 0.7, 0.0, 0.75));
  }

  // 暗角
  let vig = 1.0 - 0.35 * dot(uv, uv);
  return vec4f(col * vig, 1.0);
}

@vertex
fn vsMain(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var pos = array<vec2f, 3>(
    vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0),
  );
  return vec4f(pos[vi], 0.0, 1.0);
}
`;

export class GpuRenderer {
  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private pipeline!: GPURenderPipeline;
  private uniformBuffer!: GPUBuffer;
  private bindGroup!: GPUBindGroup;
  private format!: GPUTextureFormat;
  private canvas: HTMLCanvasElement;
  private surfaceLen = 0;

  static async isSupported(): Promise<boolean> {
    return typeof navigator !== 'undefined' && !!navigator.gpu && (await navigator.gpu.requestAdapter()) != null;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  async init(): Promise<void> {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('无可用 WebGPU 适配器');
    this.device = await adapter.requestDevice();
    const ctx = this.canvas.getContext('webgpu');
    if (!ctx) throw new Error('无法获取 WebGPU 上下文');
    this.context = ctx;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    const module = this.device.createShaderModule({ code: WGSL });
    this.pipeline = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vsMain' },
      fragment: { module, entryPoint: 'fsMain', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });
    this.uniformBuffer = this.device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bindGroup = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniformBuffer } }],
    });
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(s: RenderState): void {
    this.resize();
    const buf = new ArrayBuffer(256);
    const dv = new DataView(buf);
    dv.setFloat32(0, this.canvas.width, true);
    dv.setFloat32(4, this.canvas.height, true);
    dv.setFloat32(8, s.time, true);
    dv.setFloat32(12, s.flame, true);
    dv.setFloat32(16, s.smoke, true);
    dv.setFloat32(20, s.transparency, true);
    dv.setFloat32(24, s.poolRatio, true);
    dv.setFloat32(28, s.depthNorm, true);
    dv.setFloat32(32, s.shape, true);
    dv.setFloat32(36, s.drown, true);
    dv.setFloat32(40, s.drip, true);
    dv.setFloat32(48, s.tint[0], true);
    dv.setFloat32(52, s.tint[1], true);
    dv.setFloat32(56, s.tint[2], true);
    const f32 = new Float32Array(buf);
    this.surfaceLen = Math.min(s.surface.length, 32);
    for (let i = 0; i < this.surfaceLen; i++) f32[16 + i] = s.surface[i]; // 偏移 64 字节 → index 16

    this.device.queue.writeBuffer(this.uniformBuffer, 0, buf);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: this.context.getCurrentTexture().createView(),
        clearValue: { r: 0.06, g: 0.05, b: 0.08, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  destroy(): void {
    this.uniformBuffer?.destroy();
  }
}
