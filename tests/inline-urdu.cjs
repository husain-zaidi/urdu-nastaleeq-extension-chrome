/* Run: npm install --no-save playwright && npx playwright install chromium && node tests/inline-urdu.cjs */
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const before = 'Try it on BBC Urdu or on a ChatGPT reply with a phrase such as “';
const quote = 'میں معلوم کر رہا ہوں کہ UK Global Talent visa کے لیے درخواست کیسے دی جاتی ہے۔';
const after = '”. If you already use the userscript on desktop, disable it on that site so both tools are not styling the same text.';
const raw = before + quote + after;
const balanced = before + '\u2067' + quote + '\u2069' + after;
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
assert.ok(readme.includes(balanced), 'README keeps the smoother quote inline and isolated without extension support');

const html = '<!doctype html><html lang="en"><meta charset="UTF-8"><style>' +
  'body {margin:8px;font:18px serif} p {margin:0 0 10px;width:360px} ' +
  '.reference {margin:0;width:360px;direction:ltr} </style>' +
  '<p id="example">' + raw + '</p>' +
  '<p id="english">This sentence is English only.</p>' +
  '<p id="english-quote">Example: “Please say سلام as a greeting.”</p>' +
  '<p id="already">' + balanced + '</p>' +
  '<p id="native">یہ اردو زبان میں لکھا ہوا ایک مکمل جملہ ہے۔</p>' +
  '<pre id="code">' + raw + '</pre>' +
  '<p id="editor" contenteditable="true">' + raw + '</p>' +
  '<p id="stream"></p>' +
  '<div data-message-author-role="assistant"><div class="markdown"><p id="chat">' + raw + '</p></div></div>' +
  '<div id="tweet" data-testid="tweetText" dir="auto"><span>' + raw + '</span></div></html>';
const server = createServer((req, res) => {
  if (req.url === '/noto.woff2') {
    res.writeHead(200, {'content-type':'font/woff2','access-control-allow-origin':'*'});
    return res.end(readFileSync(path.join(root, 'fonts/NotoNastaliqUrdu-Regular.woff2')));
  }
  res.writeHead(200, {'content-type':'text/html; charset=utf-8'});
  res.end(html);
});

async function checkLayout(context, url, userscript) {
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  if (userscript) await page.route('https://fonts.googleapis.com/**', route => route.fulfill({
    contentType:'text/css',
    body:'@font-face{font-family:"Noto Nastaliq Urdu";src:url("' + url + '/noto.woff2") format("woff2");unicode-range:U+0600-06FF;}',
  }));
  if (userscript) await page.addInitScript({path:path.join(root,'urdu_nastaliq_tampermonkey.js')});
  await page.goto(url);
  await page.locator('#example > bdi').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('#example').textContent(), raw);
  assert.equal(await page.locator('#already').textContent(), raw, 'README Unicode isolates are replaced, not nested');
  assert.equal(await page.locator('#already > bdi').count(), 1);
  assert.equal(await page.locator('#english-quote > bdi').count(), 0);
  assert.equal(await page.locator('#code').textContent(), raw);
  assert.equal(await page.locator('#editor').textContent(), raw);
  assert.equal(await page.locator('#native > bdi').count(), 0);
  assert.equal(await page.locator('#example').evaluate(e => getComputedStyle(e).direction), 'ltr');
  for (const item of ['#chat', '#tweet']) {
    await page.locator(item + ' bdi').waitFor();
    assert.equal(await page.locator(item + ' bdi').count(), 1, item + ' quote isolated');
    assert.equal(await page.locator(item).textContent(), raw, item + ' order unchanged');
    assert.equal(await page.locator(item).evaluate(e => getComputedStyle(e).direction), 'ltr', item + ' English outer direction');
  }
  assert.equal(await page.locator('#example > bdi').evaluate(e => getComputedStyle(e).direction), 'rtl');
  assert.equal(await page.locator('#example').evaluate(() => [...document.fonts].some(f => f.family.includes('Noto Nastaliq Urdu') && f.status === 'loaded')), true);

  const ratio = await page.locator('#example').evaluate(e => {
    const style = getComputedStyle(e);
    return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
  });
  assert.ok(Math.abs(ratio-(userscript?2.15:1.8))<0.01, 'expected line height: '+ratio);

  const result = await page.locator('#example').evaluate(subject => {
    const bdi = subject.querySelector('bdi');
    const range = document.createRange();
    range.selectNodeContents(bdi);
    return [280,360,520,788,1400].map(width => {
      subject.style.width = width + 'px';
      const p = subject.getBoundingClientRect();
      const q = bdi.getBoundingClientRect();
      const lineYs = new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => r.top));
      return {width, quoteWidth:Math.round(q.width), lines:lineYs.size, quoteOnFreshLine:q.top-p.top>4,
        noOverflow:q.left>=p.left-1 && q.right<=p.right+1};
    });
  });
  assert.ok(result.every(r => r.noOverflow), JSON.stringify(result));
  assert.ok(result.find(r=>r.width===280).lines>1, 'narrow phones wrap inside the RTL quote');
  assert.equal(result.find(r=>r.width===788).lines,1, 'the entire quote fits at screenshot width');
  assert.equal(result.find(r=>r.width===788).quoteOnFreshLine,true, 'moves together rather than leaving an orphan');
  assert.equal(result.find(r=>r.width===1400).quoteOnFreshLine,false, 'stays inline when room remains');
  const screenshot = process.env.URDU_TEST_SCREENSHOT;
  if (screenshot) {
    await page.setViewportSize({width:804,height:400});
    await page.locator('#example').evaluate(e=>e.style.width='788px');
    await page.locator('#example').screenshot({path:screenshot});
  }
  const stream=page.locator('#stream');
  await stream.evaluate((e,s) => e.textContent=s, raw);
  await stream.locator('bdi').waitFor();
  await stream.evaluate((e,s) => e.firstChild.data=s, raw.replace('BBC Urdu','a news site'));
  await page.waitForFunction(s=>document.querySelector('#stream').textContent===s,raw.replace('BBC Urdu','a news site'));
  assert.equal(await stream.locator('bdi').count(),1,'no duplicated quote after a streamed change');
  await stream.evaluate(e=>e.firstChild.data='No quote now.');
  await page.waitForFunction(()=>document.querySelector('#stream').textContent==='No quote now.');
  assert.equal(await stream.locator('bdi').count(),0,'stale quote removed when rewritten in English');
  await stream.evaluate((e,s)=>e.textContent=s+s,raw);
  await page.waitForFunction(()=>document.querySelectorAll('#stream bdi').length===2);
  await stream.evaluate(e=>e.firstChild.remove());
  await page.waitForFunction(()=>document.querySelector('#stream').textContent==='');
  console.log((userscript?'Tampermonkey':'Unpacked desktop extension') + ' line height ' + ratio.toFixed(2) + ': ' + JSON.stringify(result));
  await page.close();
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url='http://127.0.0.1:' + server.address().port;
  const profile=mkdtempSync(path.join(tmpdir(),'urdu-browser-test-'));
  let extension, mobile;
  try {
    extension = await chromium.launchPersistentContext(profile, {
      channel:'chromium', headless:true, executablePath:process.env.CHROMIUM_PATH, executablePath:process.env.CHROMIUM_PATH,
      ignoreDefaultArgs:['--disable-extensions'],
      args:['--disable-extensions-except='+root,'--load-extension='+root],
    });
    await checkLayout(extension,url,false);
    mobile=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
    await checkLayout(await mobile.newContext({viewport:{width:390,height:800},isMobile:true,hasTouch:true}),url,true);
  } finally {
    await mobile?.close(); await extension?.close();
    rmSync(profile,{recursive:true,force:true});
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
