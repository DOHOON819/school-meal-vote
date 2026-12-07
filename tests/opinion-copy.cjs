// Deterministic UI checks. The backend is mocked; no posts or reactions are sent.
const { chromium } = require('C:/Users/do819/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const root = path.resolve(__dirname, '..');
for (const file of ['index.html','app.js','backend.js','privacy.html','README.md']) {
  assert.ok(!fs.readFileSync(path.join(root,file),'utf8').includes('투표'), `Old wording remains in ${file}`);
}
const mock = `
const ids=['a','b','c'].map(x=>x.repeat(64));
const posts=ids.map((id,i)=>({id,title:['급식 의견 예시','학교 의견 예시','두 번째 학교 의견'][i],type:i?'opinion':'meal',author:'10101 학생',authorId:'d'.repeat(64),createdAt:Math.floor(Date.now()/1000)}));
const social=new Map(ids.map(id=>[id,{likes:0,dislikes:0,mine:0,comments:[]} ]));
export function createBackend(){return{
 me:()=> 'e'.repeat(64),getName:async()=>'',loadProposals:async()=>posts,
 loadSocial:async()=>new Map([...social].map(([id,s])=>[id,{...s,comments:[]}])),
 vote:async(id,next)=>{if(window.__failReaction)throw Error('반응을 남기지 못했어요.');const s=social.get(id);if(s.mine===1)s.likes--;if(s.mine===-1)s.dislikes--;if(next===1)s.likes++;if(next===-1)s.dislikes++;s.mine=next;},
 setName:async name=>name,publishProposal:async()=>{throw Error('Public writes disabled in this test');}
}}
`;
const forbidden=/투표|한\s*표|\d+표|\bVOTE\b/i;
async function inspect(page){
 assert.equal(await page.locator('#remainingVoteCount, #voteCount').count(),0,'Voting total and remaining allowance widgets must be removed');
 assert.equal(await page.locator('.hero-visual, #winnerTitle, #winnerBadge, #winnerSymbol').count(),0,'First-place hero card must stay removed');
 assert.ok(!/1위|될까요/.test(await page.locator('.hero').allTextContents().then(v=>v.join(''))),'No first-place teaser in the hero');
 const copy=await page.evaluate(()=>[
   document.title,document.body.textContent,
   ...[...document.querySelectorAll('[aria-label],[alt],[download],meta[content]')].flatMap(e=>['aria-label','alt','download','content'].map(k=>e.getAttribute(k)||''))
 ].join('\n'));
 assert.ok(!forbidden.test(copy),'Old wording must not appear in text, hidden dialogs, accessibility labels or metadata');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  for(const width of [1365,390]){
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/backend.js?*',route=>route.fulfill({contentType:'application/javascript',body:mock}));
   await page.goto(new URL('?tab=meal&v=opinion-copy',base).href,{waitUntil:'networkidle'});
   await page.waitForSelector('.idea-card');
   assert.equal(await page.locator('#boardTitle').innerText(),'급식 의견');
   await inspect(page);
   await page.locator('.idea-card [data-action="like"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='먹고 싶어요를 남겼어요!');
   assert.equal(await page.locator('.idea-card [data-action="like"]').getAttribute('aria-pressed'),'true');
   await page.locator('[data-kind="opinion"]').click();
   assert.equal(await page.locator('#boardTitle').innerText(),'학교 의견');
   const first=page.locator('.idea-card').filter({hasText:'학교 의견 예시'});
   const second=page.locator('.idea-card').filter({hasText:'두 번째 학교 의견'});
   await first.locator('[data-action="like"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='이 의견에 공감했어요!');
   assert.equal(await first.locator('[data-action="like"]').getAttribute('aria-pressed'),'true');
   await second.locator('[data-action="like"]').click();
   assert.ok((await page.locator('#toast').innerText()).startsWith('동시에 반응할 수 있는 의견은 2개예요.'));
   await inspect(page);
   await first.locator('[data-action="like"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='공감을 취소했어요.');
   await first.locator('[data-action="dislike"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='별로예요를 남겼어요.');
   await first.locator('[data-action="dislike"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='별로예요를 취소했어요.');
   await page.evaluate(()=>window.__failReaction=true);
   await first.locator('[data-action="like"]').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='반응을 남기지 못했어요.');
   assert.equal(await first.locator('[data-action="like"]').getAttribute('aria-pressed'),'false');
   await page.evaluate(()=>window.__failReaction=false);
   await page.locator(width<600?'.mobile-compose':'[data-open-composer]').first().click();
   await page.locator('[data-proposal-type="meal"]').click();await inspect(page);
   await page.locator('[data-proposal-type="opinion"]').click();await inspect(page);
   await page.locator('[data-close-modal]').click();
   await page.locator('#refreshButton').click();
   await page.waitForFunction(()=>document.querySelector('#toast').textContent==='최신 의견을 불러왔어요.');
   await inspect(page);
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: both boards, reactions/cancellation/limit/error, composer, refresh, metadata');
   await page.goto(new URL('privacy.html',base).href,{waitUntil:'networkidle'});await inspect(page);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
