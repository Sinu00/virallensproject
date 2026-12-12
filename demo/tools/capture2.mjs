// Records the demo as timed segments that follow the voiceover's beats.
// Each segment is real footage recorded for exactly its duration (timestamped CDP frames).
// Usage: node capture2.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = process.argv[2];
const A = '/Users/sinan/repo/virallensproject/demo/assets';
const B = 'http://localhost:3000';
const Q = 'What was revenue in the third quarter?';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  args: ['--window-size=1600,1100', '--hide-scrollbars'],
});
const errors = [];

async function preparePage(page) {
  page.on('dialog', async (d) => { await sleep(150); await d.accept(); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.evaluateOnNewDocument(() => {
    const init = () => {
      const c = document.createElement('div');
      c.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;width:18px;height:18px;margin:-2px 0 0 -2px;left:-50px;top:-50px;transition:transform .12s';
      c.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 1 L2 15 L6 11 L9 17 L11 16 L8 10 L14 10 Z" fill="#111" stroke="#fff" stroke-width="1.2"/></svg>';
      document.body.appendChild(c);
      const pos = JSON.parse(sessionStorage.getItem('__cur') || 'null');
      if (pos) { c.style.left = pos[0] + 'px'; c.style.top = pos[1] + 'px'; }
      addEventListener('mousemove', (e) => {
        c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px';
        sessionStorage.setItem('__cur', JSON.stringify([e.clientX, e.clientY]));
      }, true);
      addEventListener('mousedown', () => (c.style.transform = 'scale(.8)'), true);
      addEventListener('mouseup', () => (c.style.transform = ''), true);
    };
    if (document.body) init(); else addEventListener('DOMContentLoaded', init);
  });
  page.__mouse = { x: 720, y: 450 };
  return page;
}

// --- input helpers (per page)
async function moveToXY(p, x, y, speed = 0) {
  const m = p.__mouse;
  // Each step waits for a rendered frame while recording, so keep step counts low.
  const steps = speed ? speed : Math.min(12, Math.max(5, Math.round(Math.hypot(x - m.x, y - m.y) / 70)));
  await p.mouse.move(x, y, { steps });
  p.__mouse = { x, y };
}
async function moveTo(p, target, speed) {
  const el = typeof target === 'string' ? await p.waitForSelector(target, { visible: true }) : target;
  const b = await el.boundingBox();
  await moveToXY(p, b.x + b.width / 2, b.y + b.height / 2, speed);
  await sleep(60);
  return el;
}
async function click(p, target, speed) { await moveTo(p, target, speed); await p.mouse.click(p.__mouse.x, p.__mouse.y); }
async function type(p, sel, text, delay = 0) { await click(p, sel); await p.keyboard.type(text, { delay }); }
async function chooseFile(p, sel, file) {
  await moveTo(p, sel);
  for (let i = 0; i < 3; i++) {
    const wait = p.waitForFileChooser({ timeout: 3000 });
    await sleep(60);
    await p.mouse.click(p.__mouse.x, p.__mouse.y);
    try { const ch = await wait; await ch.accept([`${A}/${file}`]); return; } catch { console.log('chooser retry', file); }
  }
  throw new Error('file chooser never opened');
}
const answers = (p) => p.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.textContent === 'Answer').length);
async function waitAnswers(p, n) {
  await p.waitForFunction((n) => [...document.querySelectorAll('div')].filter((d) => d.textContent === 'Answer').length >= n, {}, n);
}

// --- segment recorder
const segments = [];
async function segment(p, name, dur, fn) {
  await p.bringToFront();
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await sleep(300);
  const dir = `${OUT}/${String(segments.length + 1).padStart(2, '0')}-${name}`;
  mkdirSync(dir, { recursive: true });
  const cdp = await p.createCDPSession();
  const frames = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = `${dir}/f${String(frames.length).padStart(5, '0')}.png`;
    frames.push({ file: f, t: metadata.timestamp });
    writeFileSync(f, Buffer.from(data, 'base64'));
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });
  await moveToXY(p, p.__mouse.x + 1, p.__mouse.y); // force a first frame
  await sleep(250);
  const t0 = Date.now();
  const marks = [];
  const at = async (t, label) => {
    const wait = t0 + t * 1000 - Date.now();
    if (wait > 0) await sleep(wait);
    else if (wait < -120) console.log(`  ${name}: ${label ?? t} late by ${-wait} ms`);
    if (label) marks.push({ label, t: (Date.now() - t0) / 1000 });
  };
  const mark = (label) => marks.push({ label, t: (Date.now() - t0) / 1000 });
  await fn(at, mark);
  const used = (Date.now() - t0) / 1000;
  if (used > dur) console.log(`  ${name}: OVERRAN ${used.toFixed(2)}s > ${dur}s`);
  await at(dur);
  await cdp.send('Page.stopScreencast');
  await sleep(200);
  await cdp.detach();
  const seg = { name, dur, t0: t0 / 1000, end: t0 / 1000 + dur, frames, marks };
  writeFileSync(`${dir}/capture.json`, JSON.stringify(seg, null, 1));
  segments.push(seg);
  console.log(name, dur, JSON.stringify(marks.map((m) => `${m.label}@${m.t.toFixed(2)}`)));
}

// ---------------- setup (off camera)
const pa = await preparePage(await browser.newPage());
const ctxB = await browser.createBrowserContext();
const pb = await preparePage(await ctxB.newPage());
const pp = await preparePage(await browser.newPage());

// Second user with their own document, created before recording.
await pb.goto(B + '/signup/');
await pb.type('input[type=email]', (process.env.EMAIL_B ?? 'jordan@acme.test'));
await pb.type('input[type=password]', 'another-pass-77');
await Promise.all([pb.waitForNavigation(), pb.click('button[type=submit]')]);
await pb.waitForSelector('input[type=file]');
await chooseFile(pb, '::-p-text(Upload)', 'employee-handbook.pdf');
await pb.waitForSelector('::-p-text(employee-handbook)');
await moveToXY(pb, 900, 600);

await pp.goto('file:///tmp/ui/policy.html');
await moveToXY(pp, 1380, 860);
await pa.goto(B + '/signup/');
await pa.waitForSelector('input[type=email]');
await moveToXY(pa, 760, 330);

// ---------------- beats (durations follow the voiceover's pauses)
// 0.0 - 23.0  sign up, upload, ask (answer by ~7), cited answer, quote panel held
await segment(pa, 'signup-upload-ask-quote', 23.0, async (at, mark) => {
  await at(0.3);
  await type(pa, 'input[type=email]', (process.env.EMAIL_A ?? 'alex@northwind.test'));
  await type(pa, 'input[type=password]', 'correct-horse-42');
  await Promise.all([pa.waitForNavigation(), click(pa, 'button[type=submit]')]);
  mark('app');
  await at(2.6);
  await chooseFile(pa, '::-p-text(Upload)', 'quarterly-report.pdf');
  await pa.waitForSelector('::-p-text(quarterly-report)'); mark('uploaded');
  await at(4.4);
  await type(pa, 'textarea', Q);
  await at(6.4); await pa.keyboard.press('Enter');
  await waitAnswers(pa, 1); mark('answer');
  await at(8.4); await moveTo(pa, '::-p-text(According to your documents)', 16);
  await at(10.0); await click(pa, 'button[title="Show source"]'); mark('quote-open');
  await at(13.5); await moveTo(pa, 'blockquote', 20);
  await at(17.5); await moveTo(pa, '::-p-text(quarterly-report ·)', 20);
});

// 23.0 - 27.0  isolation: second user asks the same question, gets nothing of the first user's
await segment(pb, 'isolation-app', 4.0, async (at, mark) => {
  await at(0.15);
  await type(pb, 'textarea', Q);
  await pb.keyboard.press('Enter');
  await waitAnswers(pb, 1); mark('not-found');
  await at(2.2); await moveTo(pb, '::-p-text(employee-handbook)', 12);
});

// 27.0 - 34.0  isolation: the policies and role in the database
await segment(pp, 'isolation-policy', 7.0, async (at) => {
  await pp.evaluate(() => document.getElementById('b0').classList.add('on'));
  await at(1.4); await pp.evaluate(() => document.getElementById('b1').classList.add('on'));
  await at(3.3); await pp.evaluate(() => document.getElementById('b2').classList.add('on'));
  await at(4.6); await pp.evaluate(() => document.getElementById('b3').classList.add('on'));
});

// 34.0 - 43.6  new version replaces chunks (answer now cites v2), then delete and redaction
await segment(pa, 'version-delete-redact', 9.6, async (at, mark) => {
  await at(0.1);
  await chooseFile(pa, '::-p-text(Upload new version)', 'quarterly-report-v2.pdf');
  await pa.waitForSelector('::-p-text(v2 ·)'); mark('v2');
  await at(1.1);
  await type(pa, 'textarea', Q);
  await pa.keyboard.press('Enter');
  await waitAnswers(pa, 2); mark('answer-v2');
  const chips = await pa.$$('button[title="Show source"]');
  await click(pa, chips.at(-1)); mark('quote-v2');
  await at(4.1);
  await click(pa, '::-p-text(Delete)');
  await pa.waitForSelector('::-p-text(Source document was deleted)', { timeout: 5000 }); mark('redacted');
  await at(6.2); await moveTo(pa, '::-p-text(This answer was removed)', 20);
});

// 43.6 - 57.5  quote panel again, held, during the trade-off
await segment(pb, 'quote-held', 13.9, async (at, mark) => {
  await at(0.2); await click(pb, '::-p-text(New chat)');
  await at(0.8); await type(pb, 'textarea', 'How many days of annual leave do employees get?');
  await pb.keyboard.press('Enter');
  await waitAnswers(pb, 1); mark('answer');
  await at(3.4); await click(pb, 'button[title="Show source"]'); mark('quote-open');
  await at(6.5); await moveTo(pb, 'blockquote', 20);
  await at(10.5); await moveTo(pb, '::-p-text(employee-handbook ·)', 20);
});

// 57.5 - end  scanned PDF error
await segment(pb, 'scanned-error', Number(process.env.LAST_DUR ?? 10.724), async (at, mark) => {
  await at(0.2);
  await chooseFile(pb, '::-p-text(Upload)', 'scanned-contract.pdf');
  await pb.waitForSelector('::-p-text(No readable text)'); mark('error');
  await at(3.0); await moveTo(pb, '::-p-text(No readable text)', 20);
});

writeFileSync(`${OUT}/segments.json`, JSON.stringify(segments.map(({ frames, ...s }) => ({ ...s, frameCount: frames.length })), null, 1));
console.log('answers A', await answers(pa), 'B', await answers(pb), 'errors', errors);
await browser.close();
