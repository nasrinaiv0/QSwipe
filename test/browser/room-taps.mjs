// Taps during a background poll: the room client polls once a second, and on a slow network a poll can be in flight
// for a good part of that second. A tap that lands mid-poll must still reach the server (queued until the poll returns),
// not be swallowed by controls that were disabled for the poll. Real taps are simulated with raw mouse clicks at the
// control's position, without waiting for it to become enabled.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRoomHttpServer} from '../../lib/rooms/http.mjs';
import {createPersistentRoomService,createFileStore} from '../../lib/rooms/persistence.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.QSWIPE_BROWSER_PACKAGE+'/node_modules/playwright');
const dir=await mkdtemp(join(tmpdir(),'qs-taps-')),inner=createPersistentRoomService(createFileStore(join(dir,'rooms.json')));
const POLL_LATENCY_MS=450;let slow=false;
const service={async command(body,secret){if(slow&&body?.action==='state')await new Promise(r=>setTimeout(r,POLL_LATENCY_MS));return inner.command(body,secret);}};
const server=createRoomHttpServer({service});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let browser;
try{
 browser=await chromium.launch({executablePath:process.env.QSWIPE_CHROME,args:['--no-sandbox']});
 const errors=[],open=async()=>{const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());return p;};
 const host=await open(),guest=await open();
 await host.goto(origin+'/rooms/');await host.locator('#create input[name=name]').fill('Alex');await host.locator('#create button').click();await host.locator('#invite-panel').waitFor();
 const invite=await host.locator('#code').textContent();
 await guest.goto(origin+'/rooms/#join='+invite);await guest.locator('#join input[name=name]').fill('Jamie');await guest.locator('#join button').click();await guest.locator('#room').waitFor();
 await host.waitForFunction(()=>document.querySelector('#count')?.textContent==='2 / 12');
 slow=true;
 // The tap lands the moment the page's poll request leaves (it is then held for POLL_LATENCY_MS on the server).
 const tapMidPoll=async(p,locator)=>{
  const box=await locator.boundingBox();assert.ok(box,'control is on screen');
  await p.waitForRequest(r=>r.url().endsWith('/api/rooms/command')&&r.postDataJSON()?.action==='state',{timeout:4000});
  await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
 };
 await tapMidPoll(host,host.locator('.game',{hasText:'Team bingo'}));
 await host.locator('.bingo-grid').waitFor({timeout:6000});
 await guest.locator('.bingo-grid').waitFor({timeout:6000});
 await tapMidPoll(host,host.locator('#exit'));
 await guest.getByText('Room closed or expired. Join a new room.',{exact:true}).waitFor({timeout:8000});
 assert.deepEqual(errors,[]);
 console.log('Room taps browser passed: taps made while a slow poll is in flight are queued and reach the server.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
