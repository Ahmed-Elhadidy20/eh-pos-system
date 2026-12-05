import { Component, computed, input } from '@angular/core';

/** Simple dependency-free SVG bar chart. */
@Component({
  selector: 'app-bar-chart',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" class="chart" role="img">
      @for (g of grid(); track g.y) {
        <line [attr.x1]="62" [attr.x2]="w" [attr.y1]="g.y" [attr.y2]="g.y" stroke="var(--border)" />
        <text [attr.x]="56" [attr.y]="g.y + 4" text-anchor="end" class="t">{{ g.label }}</text>
      }
      @for (b of bars(); track b.label) {
        <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="6" [attr.fill]="color()" />
        <text [attr.x]="b.x + b.w / 2" [attr.y]="h - 8" text-anchor="middle" class="t">{{ b.label }}</text>
      }
    </svg>
  `,
  styles: [`.chart { width: 100%; height: auto; } .t { font-size: 14px; fill: var(--muted); font-family: inherit; }`],
})
export class BarChart {
  labels = input.required<string[]>();
  values = input.required<number[]>();
  color = input('var(--brand)');
  protected readonly w = 600;
  protected readonly h = 240;
  private readonly max = computed(() => Math.max(1, ...this.values()) * 1.1);
  protected grid = computed(() =>
    [0, 1, 2, 3, 4].map((i) => ({
      y: 20 + ((this.h - 50) * i) / 4,
      label: new Intl.NumberFormat('ar-EG', { notation: 'compact' }).format(this.max() * (1 - i / 4)),
    })),
  );
  protected bars = computed(() => {
    const n = this.values().length;
    const slot = (this.w - 76) / n;
    const bw = Math.min(40, slot * 0.6);
    return this.values().map((v, i) => {
      const bh = ((this.h - 50) * v) / this.max();
      return { label: this.labels()[i], x: 68 + i * slot + (slot - bw) / 2, w: bw, y: this.h - 30 - bh, h: bh };
    });
  });
}

/** Smooth-ish area/line chart. */
@Component({
  selector: 'app-line-chart',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" class="chart" role="img">
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" [attr.stop-color]="color()" stop-opacity="0.35" />
          <stop offset="100%" [attr.stop-color]="color()" stop-opacity="0" />
        </linearGradient>
      </defs>
      @for (g of grid(); track g.y) {
        <line [attr.x1]="62" [attr.x2]="w" [attr.y1]="g.y" [attr.y2]="g.y" stroke="var(--border)" />
        <text [attr.x]="56" [attr.y]="g.y + 4" text-anchor="end" class="t">{{ g.label }}</text>
      }
      <path [attr.d]="area()" [attr.fill]="'url(#' + gid + ')'" />
      <path [attr.d]="line()" fill="none" [attr.stroke]="color()" stroke-width="3" stroke-linejoin="round" />
      @for (p of pts(); track p.label) {
        <circle [attr.cx]="p.x" [attr.cy]="p.y" r="4" [attr.fill]="color()" />
        <text [attr.x]="p.x" [attr.y]="h - 8" text-anchor="middle" class="t">{{ p.label }}</text>
      }
    </svg>
  `,
  styles: [`.chart { width: 100%; height: auto; } .t { font-size: 14px; fill: var(--muted); font-family: inherit; }`],
})
export class LineChart {
  labels = input.required<string[]>();
  values = input.required<number[]>();
  color = input('var(--brand)');
  protected readonly gid = 'g' + Math.random().toString(36).slice(2, 8);
  protected readonly w = 600;
  protected readonly h = 240;
  private readonly max = computed(() => Math.max(1, ...this.values()) * 1.1);
  protected grid = computed(() =>
    [0, 1, 2, 3, 4].map((i) => ({
      y: 20 + ((this.h - 50) * i) / 4,
      label: new Intl.NumberFormat('ar-EG', { notation: 'compact' }).format(this.max() * (1 - i / 4)),
    })),
  );
  protected pts = computed(() => {
    const n = this.values().length;
    const step = (this.w - 100) / Math.max(1, n - 1);
    return this.values().map((v, i) => ({
      label: this.labels()[i],
      x: 80 + i * step,
      y: this.h - 30 - ((this.h - 50) * v) / this.max(),
    }));
  });
  protected line = computed(() => this.pts().map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' '));
  protected area = computed(() => {
    const p = this.pts();
    return `${this.line()} L${p[p.length - 1].x},${this.h - 30} L${p[0].x},${this.h - 30} Z`;
  });
}

/** Donut chart with legend. */
@Component({
  selector: 'app-donut',
  standalone: true,
  template: `
    <div class="wrap">
      <svg viewBox="0 0 120 120" class="d">
        @for (s of segs(); track s.label) {
          <circle cx="60" cy="60" r="44" fill="none" [attr.stroke]="s.color" stroke-width="18"
            [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.off" transform="rotate(-90 60 60)" />
        }
        <text x="60" y="65" text-anchor="middle" class="c">{{ total() }}</text>
      </svg>
      <ul>
        @for (s of segs(); track s.label) {
          <li><i [style.background]="s.color"></i>{{ s.label }} <b>{{ s.pct }}٪</b></li>
        }
      </ul>
    </div>
  `,
  styles: [`
    .wrap { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; justify-content: center; }
    .d { width: 150px; } .c { font-size: 18px; font-weight: 800; fill: var(--text); font-family: inherit; }
    ul { list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
    li { display: flex; align-items: center; gap: 8px; } i { width: 12px; height: 12px; border-radius: 4px; display: inline-block; }
  `],
})
export class Donut {
  labels = input.required<string[]>();
  values = input.required<number[]>();
  readonly palette = ['#4f46e5', '#06b6d4', '#f59e0b', '#ef4444', '#10b981', '#a855f7'];
  protected total = computed(() => new Intl.NumberFormat('ar-EG').format(this.values().reduce((a, b) => a + b, 0)));
  protected segs = computed(() => {
    const sum = this.values().reduce((a, b) => a + b, 0) || 1;
    const C = 2 * Math.PI * 44;
    let acc = 0;
    return this.values().map((v, i) => {
      const len = (v / sum) * C;
      const seg = {
        label: this.labels()[i], color: this.palette[i % this.palette.length],
        dash: `${Math.max(0, len - 2)} ${C}`, off: -acc, pct: Math.round((v / sum) * 100),
      };
      acc += len;
      return seg;
    });
  });
}
