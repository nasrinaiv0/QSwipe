import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomService} from '../lib/rooms/service.mjs';
import {TYPING_LENGTH,TYPING_COUNTDOWN_MS,TYPING_LIMIT_MS,TYPING_BATCH,typeWords,makeTyping,typingOrder} from '../lib/rooms/typing.mjs';

function fixture(){
 let t=100000;const service=createRoomService({now:()=>t,rand:n=>n-1});
 const host=service.command({action:'create',name:'Alex',team:'jade'}),id=host.state.roomId;
 const guest=service.command({action:'join',invite:host.state.invite,name:'Jamie',team:'amber'});
 const run=(action,extra={},who=host)=>service.command({action,roomId:id,...extra},who.credential).state;
 return {service,host,guest,run,advance:n=>{t+=n;},now:()=>t};
}
const rejected=(f,code)=>assert.throws(f,e=>e.code===code);
const start=f=>f.run('start',{game:'typing',version:f.run('state').version});

test('live typing race: shared passage, countdown, host-only start and strict commands',()=>{
 const f=fixture();
 rejected(()=>f.run('start',{game:'typing',version:f.run('state').version},f.guest),'HOST_ONLY');
 const s=start(f),q=s.round,words=q.words;
 assert.equal(q.game,'typing');assert.equal(words.length,TYPING_LENGTH);
 assert.deepEqual(f.run('state',{},f.guest).round.words,words,'everyone types the same passage');
 assert.equal(q.startsAt-f.now(),TYPING_COUNTDOWN_MS);assert.equal(q.endsAt-q.startsAt,TYPING_LIMIT_MS);
 rejected(()=>f.run('typing_words',{roundId:q.id,from:0,words:[words[0]]}),'TYPING_CLOSED');
 f.advance(TYPING_COUNTDOWN_MS+3000);
 rejected(()=>f.service.command({action:'typing_words',roomId:s.roomId,roundId:q.id,from:0,words:[words[0]],extra:1},f.host.credential),'INVALID_COMMAND');
 rejected(()=>f.run('typing_words',{roundId:'x',from:0,words:[words[0]]}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:1,words:[words[1]]}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:0,words:Array(TYPING_BATCH+1).fill('a')}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:0,words:['a\u0007b']}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:0,words:[42]}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:0,words:'start'}),'TYPING_CLOSED');
});

test('live typing race: server scores words in order, dedupes retries and caps speed',()=>{
 const f=fixture(),s=start(f),q=s.round,words=q.words;
 f.advance(TYPING_COUNTDOWN_MS+3000);
 let st=f.run('typing_words',{roundId:q.id,from:0,words:[words[0],'wrong']});
 assert.deepEqual(st.round.mine,{done:2,correct:1},'a wrong word moves on but does not count');
 st=f.run('typing_words',{roundId:q.id,from:0,words:[words[0],'wrong']});
 assert.deepEqual(st.round.mine,{done:2,correct:1},'an exact retry is accepted once');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:1,words:['wrong',words[2]]}),'TYPING_CLOSED');
 rejected(()=>f.run('typing_words',{roundId:q.id,from:2,words:words.slice(2,2+TYPING_BATCH)}),'TOO_FAST');
 assert.equal(f.run('state').round.mine.done,2,'a rejected burst changes nothing');
 const me=f.run('state').round.racers.find(r=>r.id===st.me);
 assert.equal(me.accuracy,50);assert.ok(me.wpm>0);
 assert.equal(f.run('state',{},f.guest).round.mine.done,0,'progress is per player');
});

test('live typing race: placings, points, wins and early finish when all seated typists are done',()=>{
 const f=fixture(),s=start(f),q=s.round,words=q.words;
 f.advance(TYPING_COUNTDOWN_MS);
 const type=(who,from,n)=>{f.advance(6000);return f.run('typing_words',{roundId:q.id,from,words:words.slice(from,from+n)},who);};
 for(let i=0;i<TYPING_LENGTH;i+=5)type(f.host,i,5);
 assert.equal(f.run('state').phase,'playing','waits for the other typist');
 for(let i=0;i<TYPING_LENGTH-5;i+=5)type(f.guest,i,5);
 const last=type(f.guest,TYPING_LENGTH-5,5);
 assert.equal(last.phase,'finished','ends as soon as everyone has finished');
 assert.deepEqual(last.round.order,[f.host.state.me,f.guest.state.me]);
 const pts=Object.fromEntries(last.players.map(p=>[p.name,p.points]));
 assert.deepEqual(pts,{Alex:40,Jamie:30},'30/20 placing + 5 finish + 5 accuracy');
 assert.equal(last.players.find(p=>p.name==='Alex').wins,1);
 rejected(()=>f.run('typing_words',{roundId:q.id,from:TYPING_LENGTH,words:['x']}),'TYPING_CLOSED');
});

test('live typing race: time limit and departed players',()=>{
 const f=fixture();
 const third=f.service.command({action:'join',invite:f.host.state.invite,name:'Morgan',team:'jade'});
 const s=start(f),q=s.round,words=q.words;
 f.advance(TYPING_COUNTDOWN_MS+6000);
 f.run('typing_words',{roundId:q.id,from:0,words:words.slice(0,5)},f.guest);
 f.run('leave',{},third);
 f.advance(TYPING_LIMIT_MS);
 const end=f.run('state');
 assert.equal(end.phase,'finished','the time limit closes the race');
 assert.equal(end.round.order[0],f.guest.state.me,'most words wins when nobody finishes');
 assert.equal(end.players.find(p=>p.name==='Alex').points,0,'no typing, no points');
 assert.equal(end.players.find(p=>p.name==='Jamie').points,35);
});

test('typing rules: ordering ignores ids for finishers by time',()=>{
 const q={...makeTyping(['b','a'],n=>0),startsAt:0,endsAt:TYPING_LIMIT_MS};
 assert.equal(typeWords(q,'a',0,q.words.slice(0,5),60000),'ok');
 assert.equal(typeWords(q,'b',0,q.words.slice(0,5),60000),'ok');
 assert.deepEqual(typingOrder(q),['a','b'],'ties fall back to a stable id order');
 for(let i=5;i<TYPING_LENGTH;i+=5)typeWords(q,'b',i,q.words.slice(i,i+5),60000+i*1000);
 assert.deepEqual(typingOrder(q),['b','a'],'a finisher ranks first');
 assert.equal(typeWords(q,'nobody',0,['x'],70000),false);
});
