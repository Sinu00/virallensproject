// Drives the app in stub mode and records a silent 1440x900 capture plus step marks.
// Usage: node capture.mjs <out.mp4> <email>
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = process.argv[2];
const EMAIL = process.argv[3] ?? 'sam@northwind.test';
const A = '/Users/sinan/repo/virallensproject/demo/assets';
const B = 'http://localhost:3000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  args: ['--window-size=1440,900', '--hide-scrollbars'],
});
const p = await browser.newPage();
p.on('dialog', async (d) => { await sleep(600); await d.accept(); });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));

// Visible cursor (headless captures have none).
await p.evaluateOnNewDocument(() => {
  const init = () => {
    const c = document.createElement('div');
    c.id = '__cursor';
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

let mouse = { x: 720, y: 450 };
async function moveToBox(b) {
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.mouse.move(x, y, { steps: Math.max(12, Math.round(Math.hypot(x - mouse.x, y - mouse.y) / 18)) });
  mouse = { x, y };
  await sleep(250);
}
async function moveTo(sel) {
  const el = await p.waitForSelector(sel, { visible: true });
  await moveToBox(await el.boundingBox());
  return el;
}
async function click(sel) { await moveTo(sel); await p.mouse.click(mouse.x, mouse.y); }
async function type(sel, text) { await click(sel); await p.keyboard.type(text, { delay: 55 }); }
async function chooseFile(sel, file) {
  await moveTo(sel);
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = p.waitForFileChooser({ timeout: 4000 });
    await sleep(150);
    await p.mouse.click(mouse.x, mouse.y);
    try {
      const chooser = await wait;
      await chooser.accept([`${A}/${file}`]);
      return;
    } catch {
      console.log('file chooser retry', sel, await p.$eval(sel, (e) => e.outerHTML.slice(0, 200)).catch(() => '?'));
    }
  }
  throw new Error('file chooser never opened');
}
const answerCount = () => p.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.textContent === 'Answer').length);
async function waitAnswers(n) {
  await p.waitForFunction((n) => [...document.querySelectorAll('div')].filter((d) => d.textContent === 'Answer').length >= n, {}, n);
}

await p.goto(B + '/');
await p.mouse.move(mouse.x, mouse.y);
// Raw CDP screencast: every frame saved with its wall-clock timestamp, so the
// assembled video keeps real timing (idle stretches are held, not dropped).
const FR = OUT; mkdirSync(FR, { recursive: true });
const cdp = await p.createCDPSession();
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = `${FR}/f${String(frames.length).padStart(5, '0')}.png`;
  frames.push({ file: f, t: metadata.timestamp });
  writeFileSync(f, Buffer.from(data, 'base64'));
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });
await sleep(300);
const t0 = Date.now();
const marks = [];
const mark = (name) => { marks.push({ name, t: (Date.now() - t0) / 1000 }); console.log(name, marks.at(-1).t); };

mark('landing'); await sleep(2500);
mark('signup'); await click('::-p-text(Create an account)');
await p.waitForSelector('input[type=email]');
await sleep(600);
await type('input[type=email]', EMAIL);
await type('input[type=password]', 'correct-horse-42');
await sleep(400);
await Promise.all([p.waitForNavigation(), click('button[type=submit]')]);
mark('app'); await sleep(1800);

mark('upload'); await chooseFile('::-p-text(Upload)', 'quarterly-report.pdf');
await p.waitForSelector('::-p-text(quarterly-report)');
await sleep(2500);

mark('ask'); await type('textarea', 'What was revenue in the third quarter?');
await sleep(500); await p.keyboard.press('Enter');
await waitAnswers(1); mark('answer'); await sleep(2500);
mark('quote'); await click('button[title="Show source"]'); await sleep(4000);

mark('new-version'); await chooseFile('::-p-text(Upload new version)', 'quarterly-report-v2.pdf');
await p.waitForSelector('::-p-text(v2 ·)'); await sleep(1500);
await click('::-p-text(History)'); await sleep(2500);
mark('ask-v2'); await type('textarea', 'What was revenue in the third quarter?');
await sleep(500); await p.keyboard.press('Enter');
await waitAnswers(2); await sleep(1200);
const chips = await p.$$('button[title="Show source"]');
await moveToBox(await chips.at(-1).boundingBox());
await p.mouse.click(mouse.x, mouse.y);
mark('quote-v2'); await sleep(4000);

mark('delete'); await click('::-p-text(Delete)');
await p.waitForSelector('::-p-text(Source document was deleted)', { timeout: 10000 }).catch(() => console.log('no redaction note seen'));
await sleep(800); mark('redacted'); await sleep(4500);

mark('scanned'); await chooseFile('::-p-text(Upload)', 'scanned-contract.pdf');
await p.waitForSelector('::-p-text(No readable text)'); mark('scanned-error'); await sleep(4500);

mark('end');
await cdp.send('Page.stopScreencast');
await sleep(300);
writeFileSync(`${FR}/capture.json`, JSON.stringify({ t0: t0 / 1000, end: t0 / 1000 + marks.at(-1).t, marks, frames }, null, 1));
console.log('frames', frames.length);
console.log('answers', await answerCount().catch(() => '?'), 'errors', errors);
await browser.close();
