import test from 'node:test';
import assert from 'node:assert/strict';
import {advancedCommand,executeAdvanced} from '../lib/staging/advanced.js';
import {workforceRates} from '../public/staging/workforce.js';
const id=n=>String(n).repeat(8)+'-1111-4111-8111-111111111111';
const mine={action:'mine',workspaceId:id(1),rosterId:id(2)},cfg={origin:'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',key:'fixture'};
test('advanced scope, schema and transport',async()=>{
 assert.deepEqual(advancedCommand(mine),mine);assert.throws(()=>advancedCommand({...mine,role:'org_admin'}));
 const response={action:'mine',workspaceId:id(1),unitId:id(3),requests:[],eligible:[],transfers:[],holidays:[]};
 assert.deepEqual(await executeAdvanced(cfg,'fictional',mine,async(url,opt)=>{assert.equal(url,cfg.origin+'/rest/v1/rpc/qs_stg_advanced_command');assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,'Bearer fictional');return {ok:true,json:async()=>({...response,private:'strip'})};}),response);
 await assert.rejects(()=>executeAdvanced(cfg,'fictional',mine,async()=>({ok:true,json:async()=>({...response,workspaceId:id(4)})})),{code:'INVALID_UPSTREAM_RESPONSE'});
});
test('rates use only completed shifts; zero denominators remain unknown',()=>{
 const row={state:'completed',planned:12,present:9,absent:1,excused:1,unmarked:1,mismatches:0};
 assert.deepEqual(workforceRates([row,{...row,state:'upcoming'},{...row,state:'retired'}]),{attendance:90,completion:90.9,excused:8.3,completed:1,upcoming:1,retired:1});
 assert.equal(workforceRates([]).attendance,null);
});
