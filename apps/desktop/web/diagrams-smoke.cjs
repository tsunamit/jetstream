'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 6200 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-diagrams-'));
const fence = source => '```mermaid\n' + source + '\n```';
const flow = '---\ntitle: "Deploy: path"\n---\nflowchart LR\n  A["Client<br/>browser"] --> B{Valid?}\n  B -->|style guide ok| C[(Store)]\n  B <--> D[Queue]\n  C --> E[Build] --> F[Test] --> G[Ship]\n  classDef hot fill:#fdd,stroke:#c00\n  class D hot\n  style A fill:#ffffcc\n  linkStyle 0 stroke:#f00';
const readable = {
  flow,
  sequence:'sequenceDiagram\n  User->>Server: click Save, data: {id}\n  Server-->>User: 200 https://api.example.com<br/>done',
  classes:'classDiagram\n  class Shape {\n    <<interface>>\n    +int id\n  }\n  Shape <|-- Circle',
  state:'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running'
};
const refused = {
  directive:'%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\nA-->B',
  link:'flowchart LR\nA-->B\nclick A "https://evil.example"',
  image:'flowchart LR\nA@{ img: "https://evil.example/a.png", label: "x" }',
  css:'flowchart LR\nA-->B\nclassDef x color:red;classDef y fill:url(https://evil.example/a)\nA:::y-->C["url(https://evil.example/b)"]'
};
const cleaned = {
  html:'flowchart LR\nA["<img src=https://evil.example/a.png onerror=window.pwned=1>"] --> B["<script>window.pwned=1</script>x"]',
  config:'---\nconfig:\n  securityLevel: loose\n  themeCSS: "* { opacity: 0.123 }"\n---\nflowchart LR\nA-->B'
};

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1180, height:820}}), errors = [], outside = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(base)) outside.push(request.url()); });
    const items = Object.entries({...readable, ...refused, ...cleaned}).map(([id, source], index) => ({id, source:'assistant', text:'Diagram ' + id + '\n\n' + fence(source), createdAt:new Date(Date.UTC(2026, 11, 8, 3, index)).toISOString()}));
    await fixture.install(page, items);
    await page.goto(base);
    await page.waitForFunction(count => keyReady && !messageBusy && $('entries').children.length === count, items.length);
    const diagram = id => page.locator('[data-message-id="' + id + '"] .diagram');
    for (const id of [...Object.keys(readable), ...Object.keys(cleaned)]) assert.equal(await diagram(id).locator('svg').count(), 1, id + ' renders');
    for (const id of Object.keys(refused)) assert.match(await diagram(id).innerText(), /unavailable/, id + ' stays as source');
    const text = await diagram('flow').locator('svg').textContent();
    for (const label of ['Deploy: path', 'style guide ok', 'Queue']) assert.ok(text.includes(label), label);
    assert.equal(await page.locator('.diagram :is(script,img,image,a,foreignObject)').count(), 0);
    assert.doesNotMatch(await diagram('config').innerHTML(), /0\.123/);
    assert.equal(await page.evaluate(() => window.pwned), undefined);
    assert.deepEqual(outside, []);

    const viewer = page.locator('.diagram-viewer[open]'), view = viewer.locator('.diagram');
    const width = () => view.locator('svg').evaluate(node => node.getBoundingClientRect().width);
    const inline = await diagram('flow').locator('svg').evaluate(node => node.getBoundingClientRect().width);
    await diagram('flow').scrollIntoViewIfNeeded();
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'diagram-inline.png')}); }
    await diagram('flow').click();
    await viewer.waitFor();
    const fitted = await width();
    assert.ok(fitted > inline, 'The opened diagram is larger: ' + fitted + ' vs ' + inline);
    assert.ok(await view.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight), 'The whole diagram fits');
    assert.match(await viewer.locator('pre').innerText(), /classDef hot/, 'The original source is still there');
    if (shots) await page.screenshot({path:path.join(shots, 'diagram-open.png')});
    for (let i = 0; i < 4; i++) await page.keyboard.press('+');
    assert.ok(await width() > fitted * 2);
    const left = await view.evaluate(node => node.scrollLeft);
    await page.keyboard.press('l');
    assert.ok(await view.evaluate(node => node.scrollLeft) > left, 'l moves right');
    await page.keyboard.press('h');
    assert.equal(await view.evaluate(node => node.scrollLeft), left);
    if (shots) await page.screenshot({path:path.join(shots, 'diagram-zoomed.png')});
    await page.keyboard.press('0');
    assert.ok(Math.abs(await width() - fitted) < 1, '0 fits again');
    await viewer.getByRole('button', {name:/Zoom out/}).click();
    assert.ok(await width() < fitted);
    await page.keyboard.press('Escape');
    await page.locator('.diagram-viewer').waitFor({state:'detached'});

    await page.evaluate(() => { $('conversation').focus(); chatPosition = chatText().pieces.find(p => p.object && p.node.matches('.diagram')).start; paintChat(); });
    await page.keyboard.type('gd');
    await viewer.waitFor();
    await page.keyboard.press('Control+o');
    await page.locator('.diagram-viewer').waitFor({state:'detached'});
    assert.deepEqual(errors, []);
    console.log('PASS: common Mermaid syntax renders, unsafe syntax does not, click and gd open the diagram, zoom, move, fit, Esc and Back');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
