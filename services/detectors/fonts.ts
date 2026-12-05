export interface FontProbeResult {
  fonts: string[];
  count: number;
  durationMs: number;
}

export const PROBE_FONT_CANDIDATES: readonly string[] = [
  'Arial',
  'Helvetica',
  'Helvetica Neue',
  'Times New Roman',
  'Courier New',
  'Verdana',
  'Georgia',
  'Palatino',
  'Garamond',
  'Bookman',
  'Comic Sans MS',
  'Trebuchet MS',
  'Arial Black',
  'Impact',
  'Tahoma',
  'Segoe UI',
  'Calibri',
  'Cambria',
  'Consolas',
  'Lucida Console',
  'SF Pro Display',
  'Menlo',
  'Monaco',
  'Roboto',
  'Ubuntu',
  'Noto Sans',
  'Liberation Sans',
  'DejaVu Sans',
  'Fira Code',
  'JetBrains Mono',
  'Microsoft YaHei',
  'SimSun',
  'SimHei',
  'PingFang SC',
  'Hiragino Sans GB',
  'Yu Gothic',
  'Meiryo',
  'Malgun Gothic',
];

const BASE_FONTS = ['monospace', 'sans-serif', 'serif'] as const;
const TEST_STRING = 'mmmmmmmmmmlli';
const TEST_SIZE = '72px';

/**
 * Probes installed system fonts via a single batched DOM layout pass.
 * Keeps reflow cost minimal (<25ms typical) by measuring all spans in one container.
 */
export const probeInstalledFonts = (
  fontList: readonly string[] = PROBE_FONT_CANDIDATES
): FontProbeResult => {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (typeof document === 'undefined' || !document.body) {
    return { fonts: [], count: 0, durationMs: 0 };
  }

  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.style.cssText =
    'position:fixed;left:-99999px;top:-99999px;visibility:hidden;pointer-events:none;contain:layout style;';

  const baseSpans = new Map<string, HTMLSpanElement>();
  const makeSpan = (fontFamily: string) => {
    const span = document.createElement('span');
    span.textContent = TEST_STRING;
    span.style.fontSize = TEST_SIZE;
    span.style.fontFamily = fontFamily;
    span.style.whiteSpace = 'nowrap';
    return span;
  };

  for (const base of BASE_FONTS) {
    const span = makeSpan(base);
    baseSpans.set(base, span);
    container.appendChild(span);
  }

  const probeSpans: Array<{ font: string; base: string; span: HTMLSpanElement }> = [];
  for (const font of fontList) {
    for (const base of BASE_FONTS) {
      const span = makeSpan(`'${font}', ${base}`);
      probeSpans.push({ font, base, span });
      container.appendChild(span);
    }
  }

  try {
    document.body.appendChild(container);

    const baseWidths: Record<string, number> = {};
    for (const base of BASE_FONTS) {
      baseWidths[base] = baseSpans.get(base)?.offsetWidth ?? 0;
    }

    // Check if DOM layout actually yields measurable widths (e.g., JSDOM returns 0)
    const hasMeasurableLayout = Object.values(baseWidths).some((w) => w > 0);
    if (!hasMeasurableLayout) {
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return { fonts: [], count: 0, durationMs: Math.round(end - start) };
    }

    const matchedSet = new Set<string>();
    for (const item of probeSpans) {
      if (matchedSet.has(item.font)) continue;
      if (item.span.offsetWidth !== baseWidths[item.base]) {
        matchedSet.add(item.font);
      }
    }

    const detected = Array.from(matchedSet);
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      fonts: detected,
      count: detected.length,
      durationMs: Math.round(end - start),
    };
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
};
