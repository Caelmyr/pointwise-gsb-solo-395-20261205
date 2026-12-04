export const comparison = [
  {
    id: 'global-single',
    compare: true,
    title: 'Global · one flash',
    note: 'All 48 rows share the same 0–6 ms gate, so every row sees flash #1. There are no dark rows.',
    setup: {
      left: 20, speed: 1.5, barWidth: 4,
      mode: 'global', exposure: 6, stride: .5, start: 0,
      illumination: 'flash',
      flashes: [{start: 2.25, end: 2.35, intensity: 32}]
    }
  },
  {
    id: 'rolling-single',
    compare: true,
    title: 'Rolling down · one flash',
    note: 'Rows 0–4 contain 2.25–2.35 ms and are lit; rows 5–47 open after the flash and stay dark.',
    setup: {
      left: 20, speed: 1.5, barWidth: 4,
      mode: 'down', exposure: 6, stride: .5, start: 0,
      illumination: 'flash',
      flashes: [{start: 2.25, end: 2.35, intensity: 32}]
    }
  },
  {
    id: 'rolling-train',
    compare: true,
    title: 'Rolling down · flash every 6 ms',
    note: 'Flashes at 2.25, 8.25, 14.25, 20.25 and 26.25 ms light successive row groups. Each group shows the bar where it really was during its flash, never one global image.',
    setup: {
      left: 20, speed: 1.5, barWidth: 4,
      mode: 'down', exposure: 6, stride: .5, start: 0,
      illumination: 'flash',
      flashes: Array.from({length: 5}, (_, index) => ({start: 2.25 + index * 6, end: 2.35 + index * 6, intensity: 32}))
    }
  },
  {
    id: 'edge-split',
    compare: false,
    title: 'Edge check · 5.9–6.1 ms',
    note: 'A 0.200 ms flash straddles the end of row 0 at 6 ms. Row 0 keeps only 5.900–6.000 ms (half); row 1 keeps the whole flash.',
    setup: {
      left: 20, speed: 1.5, barWidth: 4,
      mode: 'down', exposure: 6, stride: .5, start: 0,
      illumination: 'flash',
      flashes: [{start: 5.9, end: 6.1, intensity: 30}]
    }
  }
];

export function study(id) {
  return comparison.find(item => item.id === id) ?? null;
}
