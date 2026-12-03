import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const file=new URL('../supabase/migrations/20261123000000_qswipe_staging_identity_rbac.sql',import.meta.url);
const sql=readFileSync(file,'utf8');
// P0–P2 hardening is forward-only: it lives beside the published migration instead of editing it.
const hard=readFileSync(new URL('../supabase/staging/p0_p2_hardening.sql',import.meta.url),'utf8');
/** SHA-256 of the migration as first published; a database that applied it must never drift from the file. */
const PUBLISHED_MIGRATION_SHA256='e7de8ce3b2c5f0f3b7cf227cf1eee67ea145336d1eab7dffd392b4072888a57d';
const tables=['organizations','sites','workspaces','units','profiles','memberships','role_assignments','roster_assignments'];

test('migration is self-contained staging-only and all exposed tables have RLS',()=>{
  for (const t of tables){
    assert.match(sql,new RegExp(`create table public\\.qs_stg_${t}\\b`,'i'));
    assert.match(sql,new RegExp(`alter table public\\.qs_stg_${t} enable row level security`,'i'));
    assert.match(sql,new RegExp(`revoke all on public\\.qs_stg_${t} from public, anon, authenticated`,'i'));
  }
  assert.match(sql,/^begin;/m);assert.match(sql,/^commit;/m);
  assert.equal((sql.match(/security\s+definer/gi)??[]).length,0);
  assert.equal((hard.match(/security\s+definer/gi)??[]).length,1,'one narrow private predicate, added by the hardening script');
  assert.doesNotMatch(sql,/grant\s+all\s+on|using\s*\(\s*true\s*\)|with\s+check\s*\(\s*true\s*\)/i);
});

test('roles cannot be mutated by authenticated clients, and memberships cannot be self-granted',()=>{
  assert.doesNotMatch(sql,/grant\s+(?:insert|update|delete)[^;]*qs_stg_(?:role_assignments|memberships|roster_assignments)/i);
  assert.match(sql,/grant update \(display_name,position,bio\) on public\.qs_stg_profiles to authenticated/i);
  assert.match(sql,/for update to authenticated\s+using \(id = \(select auth\.uid\(\)\)/i);
  assert.match(sql,/with check \(id = \(select auth\.uid\(\)\)/i);
  assert.match(sql,/grant_row\.scope_unit_id = qs_stg_roster_assignments\.unit_id/i);
  assert.match(sql,/manager\.user_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql,/own\.workspace_id = qs_stg_roster_assignments\.workspace_id/i);
  assert.match(sql,/qs_stg_no_revoked_reactivation/i);
  assert.match(sql,/is_anonymous/i);
});

test('no writes are introduced for real attendance without the later audited P3 transaction',()=>{
  assert.doesNotMatch(sql,/create table .*attendance_(?:current|events)/i);
  assert.doesNotMatch(sql,/create policy .*for (insert|update|delete) to authenticated using/i);
});


test('correlated RLS policies qualify OUTER row columns to prevent inner id capture',()=>{
  // PostgreSQL resolves ambiguous column names to the innermost query first.
  for(const [policy,outer] of [
    ['qs_stg_my_workspace','qs_stg_workspaces.id'],
    ['qs_stg_my_organization','qs_stg_organizations.id'],
    ['qs_stg_my_site','qs_stg_sites.id'],
    ['qs_stg_my_units','qs_stg_units.workspace_id']
  ]){
    const match=sql.match(new RegExp(`create policy ${policy}\\b[\\s\\S]*?;`,'i'));
    assert.ok(match,`Missing policy ${policy}`);
    assert.ok(match[0].includes(outer),`${policy} needs qualified outer ${outer}`);
  }
  assert.match(sql,/w\.site_id = qs_stg_sites\.id and w\.organization_id = qs_stg_sites\.organization_id/i);
  assert.doesNotMatch(sql,/m\.workspace_id = id\b|w\.organization_id = id\b|w\.site_id = id\b|w\.organization_id = organization_id\b|w\.id = workspace_id\b/i);
});

 test('the published migration is unchanged and the hardening replaces policies forward-only',()=>{
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),PUBLISHED_MIGRATION_SHA256);
  assert.doesNotMatch(sql,/qs_stg_private/);
  assert.match(hard,/^begin;/m);assert.match(hard,/^commit;/m);
  for(const name of ['qs_stg_own_active_role_grants','qs_stg_scoped_roster']){
    const drop=hard.indexOf('drop policy '+name+' on'),create=hard.indexOf('create policy '+name);
    assert.ok(drop>=0&&create>drop,name+' is dropped, then recreated');
  }
  assert.doesNotMatch(hard,/grant\s+all\s+on|using\s*\(\s*true\s*\)|with\s+check\s*\(\s*true\s*\)/i);
 });

 test('manager grants and manager roster branch require AAL2 and active unit',()=>{
  const policy=name=>hard.match(new RegExp('create policy '+name+'\\b[\\s\\S]*?;','i'))?.[0]??'';
  for(const name of ['qs_stg_own_active_role_grants','qs_stg_scoped_roster']){
    const p=policy(name);assert.match(p,/auth\.jwt\(\)->>'aal'\) = 'aal2'/);
    assert.match(p,/u\.status = 'active'/);assert.match(p,/u\.workspace_id = qs_stg_/);
  }
  assert.match(policy('qs_stg_scoped_roster'),/or \(\(select auth\.jwt\(\)->>'aal'\) = 'aal2' and exists/);
});

 test('only narrow private roster helper can bypass membership RLS',()=>{
  const sql=hard;
  assert.match(sql,/create function qs_stg_private\.roster_visible\(p_roster_id uuid\) returns boolean\s+language sql stable security definer set search_path = ''/i);
  assert.match(sql,/revoke all on function qs_stg_private\.roster_visible\(uuid\) from public, anon, authenticated/i);
  assert.match(sql,/grant execute on function qs_stg_private\.roster_visible\(uuid\) to authenticated/i);
  assert.match(sql,/target\.status = 'active' and target\.starts_at <= now\(\)/);
  assert.match(sql,/target\.ends_at is null or target\.ends_at > now\(\)/);
  assert.match(sql,/actor\.user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql,/qs_stg_private\.roster_visible\(qs_stg_roster_assignments\.id\)/);
});
