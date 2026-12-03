// Live typing race acceptance: two independent browser sessions type the same server-chosen passage, see each other's
// progress, survive a mid-race reload and get server-scored placings and points.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPersistentRoomService,createFileStore} from '../../lib/rooms/persistence.mjs';
import {createRoomHttpServer} from '../../lib/rooms/http.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.QSWIPE_BROWSER_PACKAGE+'/node_modules/playwright');
const dir=await mkdtemp(join(tmpdir(),'qswipe-typing-'));
const server=createRoomHttpServer({service:createPersistentRoomService(createFileStore(join(dir,'rooms.json')))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;const errors=[];
try{
 browser=await chromium.launch({executablePath:process.env.QSWIPE_CHROME,args:['--no-sandbox']});
 await mkdir('live-typing-previews',{recursive:true});
 const open=async(viewport,colorScheme)=>{const c=await browser.newContext({viewport,colorScheme,reducedMotion:'reduce'});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());return p;};
 const host=await open({width:1280,height:900},'light'),guest=await open({width:360,height:780},'dark');
 await host.goto(origin+'/rooms/?game=typing');await host.locator('#create input[name=name]').fill('Alex');await host.locator('#create button').click();await host.locator('#invite-panel').waitFor();
 const invite=await host.locator('#code').textContent();
 await guest.goto(origin+'/rooms/#join='+invite);await guest.locator('#join input[name=name]').fill('Jamie');await guest.locator('#join button').click();await guest.locator('#room').waitFor();
 await host.waitForFunction(()=>document.querySelector('#count')?.textContent==='2 / 12');
 assert.equal(await host.locator('.game.suggested').textContent(),'⌨Typing race','the app suggests the live typing race');
 await host.locator('.game.suggested').click();
 for(const p of [host,guest])await p.locator('.typing-race .typing-input').waitFor();
 const words=await host.locator('.typing-passage .tw').allTextContents();
 assert.equal(words.length,25);assert.deepEqual(await guest.locator('.typing-passage .tw').allTextContents(),words,'one shared passage');
 assert.equal(await host.locator('.typing-input').isDisabled(),true,'locked during the countdown');
 for(const p of [host,guest])await p.waitForFunction(()=>!document.querySelector('.typing-input').disabled,null,{timeout:6000});
 assert.equal(await host.evaluate(()=>document.activeElement?.classList.contains('typing-input')),true,'input focuses at Go');
 // Human pace (about 150 wpm) keeps under the server's speed cap; a mistake is kept and scored as wrong.
 const type=async(p,from,to,typo=-1)=>{for(let i=from;i<to;i++)await p.keyboard.type((i===typo?'zz':words[i])+' ',{delay:75});};
 await Promise.all([type(host,0,8),type(guest,0,4,2)]);
 await host.waitForFunction(()=>Number(getComputedStyle(document.querySelectorAll('.typing-lane')[1]).getPropertyValue('--p'))>0,null,{timeout:8000});
 await guest.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.typing-lane')).getPropertyValue('--p'))>=8/25,null,{timeout:8000});
 assert.equal(await guest.locator('.typing-passage .tw.wrong').count(),1,'the typo shows as wrong');
 assert.match(await host.locator('.typing-standings li').first().textContent(),/^1Alex/,'live standings rank the leader first');
 await host.screenshot({path:'live-typing-previews/01-host-racing.png',animations:'disabled'});
 await guest.screenshot({path:'live-typing-previews/02-guest-racing-dark.png',animations:'disabled'});
 // A reload mid-race resumes the seat and continues from the server's count.
 await guest.waitForFunction(()=>document.querySelector('.typing-standings li:last-child')?.textContent.includes('16%'),null,{timeout:8000});
 await guest.reload();await guest.locator('.typing-input:not([disabled])').waitFor({timeout:10000});
 assert.equal(await guest.locator('.typing-passage .tw.done').count(),4,'progress restored after reload');
 await guest.locator('.typing-input').focus();
 // Words are batched and a fresh response stands in for a poll, so a racer costs about one request a second.
 let sent=0;const count=r=>{if(r.url().endsWith('/api/rooms/command'))sent++;};host.on('request',count);const t0=Date.now();
 await Promise.all([type(host,8,25),type(guest,4,25)]);
 host.off('request',count);const rate=sent/((Date.now()-t0)/1000);
 assert.ok(rate<=1.4,'about one request a second while racing, got '+rate.toFixed(2)+'/s');console.log('Racing request rate: '+rate.toFixed(2)+'/s');
 for(const p of [host,guest])await p.locator('.podium').waitFor({timeout:15000});
 assert.match(await host.locator('.result').textContent(),/Alex wins the typing race/);
 const points=await host.evaluate(()=>[...document.querySelectorAll('#players .player')].map(n=>n.querySelector('strong').textContent.replace(' · You','')+':'+n.querySelector('.score').textContent));
 assert.deepEqual(points.sort(),['Alex:40','Jamie:30'],'server scoring: 30+5+5 for the clean winner, 20+5+5 for the runner-up at 96% accuracy');
 assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await host.screenshot({path:'live-typing-previews/03-results.png',animations:'disabled'});
 assert.deepEqual(errors,[]);
 console.log('Live typing browser passed: shared passage, countdown lock, cross-session progress, reload resume, server placings and points.');
}finally{await browser?.close();server.close();}
