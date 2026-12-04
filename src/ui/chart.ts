// Canvas2D 轻量折线图
import { fmtTime } from './dom';

export interface ChartSeries {
  label: string;
  color: string;
  points: { x: number; y: number }[];
  /** 纵轴单位 */
  unit?: string;
}

export function lineChart(
  canvas: HTMLCanvasElement,
  series: ChartSeries[],
  opts: { yLabel?: string; xMax?: number; markX?: number | null; markLabel?: string } = {},
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const cw = W - padL - padR;
  const ch = H - padT - padB;

  const xMax = opts.xMax ?? Math.max(...series.flatMap((s) => s.points.map((p) => p.x)), 1);
  const yMax = Math.max(...series.flatMap((s) => s.points.map((p) => p.y)), 1) * 1.12;

  // 网格与坐标
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '10px system-ui';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) {
    const y = padT + (ch * g) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    const val = yMax * (1 - g / 4);
    ctx.fillText(val.toFixed(val >= 10 ? 0 : 1), 4, y + 3);
  }
  for (let g = 0; g <= 4; g++) {
    const x = padL + (cw * g) / 4;
    ctx.fillText(fmtTime((xMax * g) / 4), x - 10, H - 8);
  }

  // 到达杯壁标记线
  if (opts.markX != null && opts.markX > 0) {
    const mx = padL + (opts.markX / xMax) * cw;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,190,90,0.8)';
    ctx.beginPath();
    ctx.moveTo(mx, padT);
    ctx.lineTo(mx, padT + ch);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffbe5a';
    ctx.fillText(opts.markLabel ?? '到壁', mx + 4, padT + 10);
  }

  // 曲线
  for (const s of series) {
    if (!s.points.length) continue;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    s.points.forEach((p, i) => {
      const x = padL + (p.x / xMax) * cw;
      const y = padT + ch - (p.y / yMax) * ch;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    // 端点
    const last = s.points[s.points.length - 1];
    const lx = padL + (last.x / xMax) * cw;
    const ly = padT + ch - (last.y / yMax) * ch;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 图例
  let lx = padL;
  ctx.font = '11px system-ui';
  for (const s of series) {
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 2, 10, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(`${s.label}${s.unit ? ` (${s.unit})` : ''}`, lx + 14, 7);
    lx += ctx.measureText(`${s.label}${s.unit ? ` (${s.unit})` : ''}`).width + 26;
  }
}
