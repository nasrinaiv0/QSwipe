import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomService} from '../lib/rooms/service.mjs';
import {seasonView,creditSeason} from '../lib/rooms/seasonal.mjs';
import * as seasonal from '../lib/rooms/seasonal.mjs';
test('no collectible mascots remain, and seasons roll over monthly',()=>{
 assert.equal(seasonal.ZODIAC,undefined);assert.equal(seasonal.zodiacCollection,undefined);assert.equal(seasonal.accessories,undefined);
 const p={};creditSeason(p,Date.UTC(2026,10,30),30);assert.equal(seasonView(p,Date.UTC(2026,11,1)).points,0);creditSeason(p,Date.UTC(2026,11,1),20);assert.deepEqual(seasonView(p,Date.UTC(2026,11,2)),{month:'2026-12',points:20,previous:[{month:'2026-11',points:30}]});
});
test('private charades prompt, rate limits, daily and seasonal settlement, restart, no cosmetic unlocks',()=>{
 let t=Date.UTC(2026,10,24);let svc=createRoomService({now:()=>t,rand:n=>n-1});
 const a=svc.command({action:'profile_create',name:'Alex'}),b=svc.command({action:'profile_create',name:'Jamie'});
 assert.throws(()=>svc.command({action:'profile_accessory',accessory:'crown'},a.profileCredential),{code:'INVALID_COMMAND'});
 const h=svc.command({action:'create_profile',team:'jade'},a.profileCredential),g=svc.command({action:'join_profile',team:'amber',invite:h.state.invite},b.profileCredential),roomId=h.state.roomId;
 const run=(action,x={},who=h)=>svc.command({action,roomId,...x},who.credential).state;
 let s=run('start',{game:'charades',version:g.state.version});const roundId=s.round.id;
 assert.equal(s.round.prompt,undefined);assert.equal(run('state',{},g).round.prompt,'teapot');
 assert.throws(()=>run('charades_guess',{roundId,guess:'teapot'},g),{code:'GUESS_UNAVAILABLE'});
 s=run('charades_guess',{roundId,guess:'robot'});assert.equal(s.round.guesses,1);assert.throws(()=>run('charades_guess',{roundId,guess:'teapot'}),{code:'GUESS_UNAVAILABLE'});
 t+=1201;s=run('charades_guess',{roundId,guess:'Teapot'});assert.equal(s.phase,'finished');assert.equal(s.profile.points,55);assert.equal(s.profile.season.points,30);assert.equal(run('state',{},g).profile.season.points,20);assert.equal(s.profile.daily.completed,true);
 assert.throws(()=>run('charades_guess',{roundId,guess:'teapot'}),{code:'GUESS_UNAVAILABLE'});
 svc=createRoomService({now:()=>t,rand:n=>n-1,initial:svc.exportState()});assert.equal(run('state').profile.points,55);
 assert.throws(()=>svc.command({action:'profile_accessory',accessory:'scarf'},a.profileCredential),{code:'INVALID_COMMAND'});
 assert.throws(()=>svc.command({action:'profile_mascot',mascot:'aries'},a.profileCredential),{code:'INVALID_COMMAND'});
 s=run('lobby',{version:run('state').version});s=run('start',{game:'charades',version:s.version});t+=45001;s=run('state');assert.equal(s.phase,'finished');assert.equal(s.round.winner,null);assert.equal(s.profile.points,55);
 t=Date.UTC(2026,11,1);assert.equal(svc.command({action:'profile_state'},a.profileCredential).profile.season.points,0);
});
