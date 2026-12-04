function checkFlash(flash, index, strict) {
  const number = index + 1;
  const invalid = message => {
    if (strict) throw new Error(`Flash #${number} ${message}`);
    return null;
  };
  if (!flash || typeof flash !== 'object') return invalid('needs a start, an end and a strength.');
  const {start, end, intensity} = flash;
  if (!Number.isFinite(start) || start < 0) return invalid('needs a start time of 0 ms or later.');
  if (!Number.isFinite(end) || end <= start) return invalid('needs an end time after its start.');
  if (!Number.isFinite(intensity) || intensity < 0) return invalid('needs a nonnegative finite strength.');
  return {start, end, intensity};
}

export function lighting(input = {}) {
  const illumination = input.illumination ?? 'constant';
  const flashes = input.flashes ?? [];
  if (!['constant', 'flash'].includes(illumination)) throw new Error('Choose continuous light or flash illumination.');
  if (!Array.isArray(flashes)) throw new Error('Flashes must be a list of start, end and strength values.');
  const strict = illumination === 'flash';
  const checked = flashes.map((flash, index) => checkFlash(flash, index, strict)).filter(Boolean);
  if (strict && checked.length === 0) throw new Error('Add at least one flash, or select continuous light.');
  return {illumination, flashes: checked};
}

// Only genuinely overlapping time counts. A flash that touches the open or
// close edge for zero duration contributes nothing to that row.
export function flashWindows(open, close, flashes) {
  return flashes.flatMap((flash, index) => {
    const start = Math.max(open, flash.start);
    const end = Math.min(close, flash.end);
    if (!(end > start)) return [];
    return [{id: index + 1, start, end, duration: end - start, intensity: flash.intensity}];
  });
}
