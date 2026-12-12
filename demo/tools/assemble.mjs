// Builds a concat list from timestamped frames: each frame lasts until the next one.
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
const cap = JSON.parse(readFileSync(`${dir}/capture.json`, 'utf8'));
const fr = cap.frames.filter((f) => f.t <= cap.end);
const lines = [];
// before the first frame (t0..first) hold the first frame
const start = cap.t0;
for (let i = 0; i < fr.length; i++) {
  const from = i === 0 ? start : fr[i].t;
  const to = i + 1 < fr.length ? fr[i + 1].t : cap.end;
  const d = Math.max(0, to - from);
  if (d <= 0) continue;
  lines.push(`file '${fr[i].file}'`, `duration ${d.toFixed(4)}`);
}
lines.push(`file '${fr.at(-1).file}'`);
writeFileSync(`${dir}/list.txt`, lines.join('\n'));
console.log('frames', fr.length, 'span', (cap.end - start).toFixed(2), 'first frame offset', (fr[0].t - start).toFixed(2));
