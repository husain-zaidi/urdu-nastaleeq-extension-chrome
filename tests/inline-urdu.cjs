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
  '<p id="stream"></p></html>';
const server = createServer((req, res) => {
  if (req.url === '/noto.woff2') {
    res.writeHead(200, {'content-type':'font/woff2','access-control-allow-origin':'*'});
    return res.end(readFileSync(path.join(root, 'fonts/NotoNastaliqUrdu-Regular.woff2')));
  }
  res.writeHead(200, {'content-type':'text/html; charset=utf-8'});
  res.end(html);
});

async function check(context, url, mode) {
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#example').textContent.includes('\u2067'));
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('#example').textContent(), balanced, mode);
  assert.equal(await page.locator('#already').textContent(), balanced, 'already isolated text is unchanged');
  assert.equal(await page.locator('#english-quote').textContent(), 'Example: “Please say سلام as a greeting.”');
  assert.equal(await page.locator('#code').textContent(), raw, 'code is unchanged');
  assert.equal(await page.locator('#editor').textContent(), raw, 'editable text is unchanged');
  assert.equal((await page.locator('#native').textContent()).includes('\u2067'), false);
  assert.equal(await page.locator('#example').evaluate(e => getComputedStyle(e).direction), 'ltr');
  assert.equal(await page.locator('#example').evaluate(() => [...document.fonts].some(f => f.family.includes('Noto Nastaliq Urdu') && f.status === 'loaded')), true, 'Urdu web font loaded');

  const changed = raw.replace('BBC Urdu','a news site');
  await page.locator('#stream').evaluate((e,s) => e.textContent=s, raw);
  await page.waitForFunction(s => document.querySelector('#stream').textContent===s, balanced);
  await page.locator('#stream').evaluate((e,s) => e.firstChild.data=s, changed);
  await page.waitForFunction(s => document.querySelector('#stream').textContent===s, balanced.replace('BBC Urdu','a news site'));

  // Compare the actual visual character positions against native <bdi dir="rtl">
  // at several widths. Control characters are not part of the visual layout.
  const results = await page.evaluate(async ({before,quote,after,raw}) => {
    const subject = document.querySelector('#example');
    const expected = document.createElement('div');
    const baseline = document.createElement('div');
    for (const el of [expected,baseline]) {
      el.className='reference'; el.contentEditable='true';
      const css=getComputedStyle(subject);
      for (const prop of ['fontFamily','fontSize','fontWeight','fontStyle','fontFeatureSettings','lineHeight','textRendering']) el.style[prop]=css[prop];
      document.body.append(el);
    }
    const bdi=document.createElement('bdi');bdi.dir='rtl';bdi.textContent=quote;
    expected.append(before,bdi,after);
    baseline.textContent=raw;
    await document.fonts.ready;
    const readLayout=el=>{
      const origin=el.getBoundingClientRect(),w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const result=[];while(w.nextNode()){
        const n=w.currentNode;
        for(let i=0;i<n.data.length;i++){
          const ch=n.data[i];if(/\s|[\u2066-\u2069]/u.test(ch))continue;
          const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);
          const q=r.getBoundingClientRect();result.push([ch,q.x-origin.x,q.y-origin.y]);
        }
      }
      return result;
    };
    return [280,360,520,788].map(width=>{
      for(const el of [subject,expected,baseline])el.style.width=width+'px';
      const actual=readLayout(subject), ref=readLayout(expected), original=readLayout(baseline);
      const equal=(a,b)=>a.length===b.length&&a.every(([c,x,y],i)=>c===b[i][0]&&Math.abs(x-b[i][1])<0.2&&Math.abs(y-b[i][2])<0.2);
      const quoteLines = new Set(actual.slice(before.replace(/\s/g,'').length, before.replace(/\s/g,'').length+quote.replace(/\s/g,'').length).map(r=>r[2])).size;
      return {width, matches:equal(actual,ref), baselineDiffers:!equal(original,ref), quoteLines};
    });
  },{before,quote,after,raw});
  assert.ok(results.every(x=>x.matches), JSON.stringify(results));
  assert.ok(results.some(x=>x.baselineDiffers && x.quoteLines>1), 'reproduced the original wrap problem');
  console.log(mode + ': ' + JSON.stringify(results));
  await page.close();
}

async function checkUserscript(context, url) {
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({
    contentType:'text/css',
    body:'@font-face{font-family:"Noto Nastaliq Urdu";src:url("' + url + '/noto.woff2") format("woff2");unicode-range:U+0600-06FF;}',
  }));
  await page.addInitScript({path:path.join(root,'urdu_nastaliq_tampermonkey.js')});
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
  assert.equal(await page.locator('#example > bdi').evaluate(e => getComputedStyle(e).direction), 'rtl');
  assert.equal(await page.locator('#example').evaluate(() => [...document.fonts].some(f => f.family.includes('Noto Nastaliq Urdu') && f.status === 'loaded')), true);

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
  console.log('userscript: ' + JSON.stringify(result));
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
    await check(extension,url,'unpacked Chromium extension');
    mobile=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
    await checkUserscript(await mobile.newContext({viewport:{width:390,height:800},isMobile:true,hasTouch:true}),url);
  } finally {
    await mobile?.close(); await extension?.close();
    rmSync(profile,{recursive:true,force:true});
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
