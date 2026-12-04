// Canvas2D 回退渲染器:接口与 GpuRenderer 保持一致
import type { RenderState } from './render-state';

export class CpuRenderer {
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法获取 2D 上下文');
    this.ctx = ctx;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(s: RenderState): void {
    this.resize();
    const ctx = this.ctx;
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    const cx = W / 2;
    const cupW = Math.min(W * 0.62, H * 0.5);
    const cupH = cupW * 1.18;
    const bottom = H * 0.82;
    const top = bottom - cupH;

    // 背景
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a1620');
    bg.addColorStop(1, '#0e0c12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const tint = rgb(s.tint);
    const surfAt = (xn: number) => {
      const a = Math.min(Math.abs(xn), 0.999);
      const fi = a * (s.surface.length - 1);
      const i0 = Math.floor(fi);
      const fr = fi - i0;
      const h = (s.surface[i0] * (1 - fr) + (s.surface[Math.min(i0 + 1, s.surface.length - 1)] ?? s.surface[i0]) * fr);
      return bottom - h * cupH;
    };

    // 蜡体路径
    ctx.beginPath();
    ctx.moveTo(cx - cupW * 0.93, bottom);
    for (let k = 0; k <= 40; k++) {
      const xn = -0.93 + (1.86 * k) / 40;
      ctx.lineTo(cx + xn * cupW, surfAt(xn));
    }
    ctx.lineTo(cx + cupW * 0.93, bottom);
    ctx.closePath();
    const waxGrad = ctx.createLinearGradient(0, top, 0, bottom);
    waxGrad.addColorStop(0, shade(tint, 1.12));
    waxGrad.addColorStop(1, shade(tint, 0.7));
    ctx.fillStyle = waxGrad;
    ctx.fill();

    // 液态熔池:沿引擎表面轮廓(中心下沉)填充,熔深可忽略时不绘制
    if (s.poolRatio > 0.04 && s.depthNorm > 0.005) {
      const pr = Math.min(0.93, s.poolRatio * 0.93);
      // 凹陷区底深按真实熔深比例(相对杯高),中心最深、边缘回到蜡面
      const dipPx = s.depthNorm * cupH;
      ctx.beginPath();
      ctx.moveTo(cx - pr * cupW, surfAt(-pr));
      for (let k = 0; k <= 30; k++) {
        const xn = -pr + (2 * pr * k) / 30;
        ctx.lineTo(cx + xn * cupW, surfAt(xn) - 1);
      }
      for (let k = 30; k >= 0; k--) {
        const xn = -pr + (2 * pr * k) / 30;
        // 碗状熔池:中心下沉 dipPx,向边缘回升到蜡面
        const bowl = dipPx * Math.pow(1 - Math.abs(xn) / pr, 1.4);
        ctx.lineTo(cx + xn * cupW, surfAt(xn) + bowl);
      }
      ctx.closePath();
      const lg = ctx.createRadialGradient(cx, surfAt(0), 4, cx, surfAt(0), pr * cupW);
      lg.addColorStop(0, 'rgba(255,210,150,0.5)');
      lg.addColorStop(1, 'rgba(120,70,30,0.3)');
      ctx.fillStyle = lg;
      ctx.fill();
      // 熔池边缘亮线
      ctx.strokeStyle = 'rgba(255,200,130,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 杯壁
    const wallColor = s.material === 'metal' ? '#b8b2a8'
      : s.material === 'ceramic' ? '#cfc7bb'
      : 'rgba(200,225,235,0.35)';
    ctx.strokeStyle = wallColor;
    ctx.lineWidth = s.material === 'metal' ? 3 : 4;
    ctx.beginPath();
    ctx.moveTo(cx - cupW, bottom + 2);
    ctx.lineTo(cx - cupW, top);
    ctx.moveTo(cx + cupW, bottom + 2);
    ctx.lineTo(cx + cupW, top);
    ctx.stroke();
    // 杯口
    ctx.beginPath();
    ctx.ellipse(cx, top, cupW * 1.04, cupW * 0.09, 0, 0, Math.PI * 2);
    ctx.strokeStyle = shade(wallColor, 1.15);
    ctx.lineWidth = 3;
    ctx.stroke();
    // 杯底
    ctx.beginPath();
    ctx.ellipse(cx, bottom, cupW, cupW * 0.08, 0, 0, Math.PI);
    ctx.stroke();

    // 玻璃透光高光
    if (s.transparency > 0.3) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - cupW * 0.82, top + 12);
      ctx.lineTo(cx - cupW * 0.82, bottom - 20);
      ctx.stroke();
    }

    // 烛泪挂壁
    if (s.drip > 0.1) {
      ctx.fillStyle = shade(tint, 0.95);
      for (const side of [-1, 1]) {
        const dx = cx + side * cupW * 0.88;
        const dy = surfAt(0.88);
        ctx.beginPath();
        ctx.ellipse(dx, dy + 14 * s.drip, 4, 8 + 10 * s.drip, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 烛芯
    const baseY = surfAt(0);
    ctx.strokeStyle = '#2a2018';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.lineTo(cx, baseY - 12);
    ctx.stroke();

    // 火焰
    const fh = 26 * s.flame;
    const sway = Math.sin(s.time * 7.3) * 3 * s.flame + Math.sin(s.time * 13.1) * 1.5;
    const fy = baseY - 12;
    const flameGrad = ctx.createLinearGradient(cx, fy - fh, cx, fy);
    flameGrad.addColorStop(0, 'rgba(255,120,40,0.05)');
    flameGrad.addColorStop(0.5, 'rgba(255,150,50,0.9)');
    flameGrad.addColorStop(1, 'rgba(255,235,160,0.95)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(cx + sway * 0.4, fy - fh);
    ctx.quadraticCurveTo(cx + 8 + sway, fy - fh * 0.4, cx, fy);
    ctx.quadraticCurveTo(cx - 8 + sway, fy - fh * 0.4, cx + sway * 0.4, fy - fh);
    ctx.fill();
    // 蓝色焰根
    ctx.fillStyle = 'rgba(90,130,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, fy - 2, 3.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 烟雾
    if (s.smoke > 0.05) {
      for (let k = 0; k < 5; k++) {
        const age = (s.time * 0.25 + k / 5) % 1;
        const sy = fy - fh - age * 70;
        const sx = cx + Math.sin(s.time + k * 2) * (6 + age * 16);
        ctx.fillStyle = `rgba(120,120,125,${0.22 * s.smoke * (1 - age)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 6 + age * 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  destroy(): void {
    /* 无需释放资源 */
  }
}

function rgb(c: [number, number, number]): string {
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
}
function shade(hex: string, f: number): string {
  const m = hex.match(/\d+/g);
  if (!m) return hex;
  return `rgb(${m.slice(0, 3).map((v) => Math.min(255, Math.round(+v * f))).join(',')})`;
}
