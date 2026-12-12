// Concat list across timed segments: each frame lasts until the next, each segment exactly its duration.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const root = process.argv[2];
const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const lines = [];
let total = 0;
for (const d of dirs) {
  const cap = JSON.parse(readFileSync(`${root}/${d}/capture.json`, 'utf8'));
  const fr = cap.frames.filter((f) => f.t < cap.end);
  // frame on screen at t0 = last frame at or before t0, else the first one
  let i0 = 0;
  for (let i = 0; i < fr.length; i++) if (fr[i].t <= cap.t0) i0 = i;
  let segTotal = 0;
  for (let i = i0; i < fr.length; i++) {
    const from = Math.max(fr[i].t, cap.t0);
    const to = i + 1 < fr.length ? fr[i + 1].t : cap.end;
    const dur = to - from;
    if (dur <= 0) continue;
    lines.push(`file '${fr[i].file}'`, `duration ${dur.toFixed(5)}`);
    segTotal += dur;
  }
  total += segTotal;
  console.log(d, cap.dur, segTotal.toFixed(3));
}
lines.push(lines.at(-2));
writeFileSync(`${root}/list.txt`, lines.join('\n'));
console.log('total', total.toFixed(3));
