-- QSwipe P0–P2 hardening, forward-only. REVIEW ONLY: DO NOT APPLY TO MOVO, NASRINAI OR PRODUCTION.
-- Apply manually, after supabase/migrations/20261123000000_qswipe_staging_identity_rbac.sql,
-- and only to a newly created, isolated QSwipe STAGING Supabase project after approval.
--
-- The migration above is kept exactly as first published: a database that already applied it must not silently
-- drift from the file. This script carries the hardening instead:
--   * manager grants are only visible in an AAL2 (MFA) session and only for an active unit in the same workspace;
--   * cross-member roster reads need AAL2 plus an exact unit grant, through one private, non-exposed predicate;
--   * the private schema must never be added to PostgREST's exposed schemas.
begin;

drop policy qs_stg_own_active_role_grants on public.qs_stg_role_assignments;
create policy qs_stg_own_active_role_grants on public.qs_stg_role_assignments
  for select to authenticated using (
    (select auth.jwt()->>'aal') = 'aal2'
    and starts_at <= now() and (ends_at is null or ends_at > now())
    and exists (select 1 from public.qs_stg_units u
      where u.id = qs_stg_role_assignments.scope_unit_id
        and u.workspace_id = qs_stg_role_assignments.workspace_id and u.status = 'active')
    and exists (
      select 1 from public.qs_stg_memberships m
      where m.id = qs_stg_role_assignments.membership_id
        and m.workspace_id = qs_stg_role_assignments.workspace_id
        and m.user_id = (select auth.uid())
    )
  );

-- Private schema MUST NOT be added to PostgREST exposed schemas. The migration
-- owner owns this function and tables; authenticated clients have no schema CREATE.
create schema qs_stg_private;
revoke all on schema qs_stg_private from public, anon, authenticated;
grant usage on schema qs_stg_private to authenticated;

create function qs_stg_private.roster_visible(p_roster_id uuid) returns boolean
  language sql stable security definer set search_path = ''
as $qs_roster$
  select coalesce(
    (select auth.uid()) is not null
    and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
    and exists (
      select 1
      from public.qs_stg_roster_assignments r
      join public.qs_stg_memberships target on target.id = r.membership_id and target.workspace_id = r.workspace_id
      join public.qs_stg_workspaces w on w.id = r.workspace_id
      join public.qs_stg_units u on u.id = r.unit_id and u.workspace_id = r.workspace_id
      where r.id = p_roster_id
        and r.status = 'active' and w.status = 'active' and u.status = 'active'
        and target.status = 'active' and target.starts_at <= now()
        and (target.ends_at is null or target.ends_at > now())
        and (
          target.user_id = (select auth.uid())
          or ((select auth.jwt()->>'aal') = 'aal2' and exists (
            select 1 from public.qs_stg_memberships actor
            join public.qs_stg_role_assignments g on g.membership_id = actor.id and g.workspace_id = actor.workspace_id
            where actor.user_id = (select auth.uid()) and actor.workspace_id = r.workspace_id
              and actor.status = 'active' and actor.starts_at <= now()
              and (actor.ends_at is null or actor.ends_at > now())
              and g.scope_unit_id = r.unit_id and g.role in ('level_1','level_2','level_3','org_admin')
              and g.starts_at <= now() and (g.ends_at is null or g.ends_at > now())
          ))
        )
    ), false);
$qs_roster$;
revoke all on function qs_stg_private.roster_visible(uuid) from public, anon, authenticated;
grant execute on function qs_stg_private.roster_visible(uuid) to authenticated;
comment on function qs_stg_private.roster_visible(uuid) is
  'Non-exposed boolean predicate: caller and subject status plus exact roster scope; never returns personnel data.';

drop policy qs_stg_scoped_roster on public.qs_stg_roster_assignments;
create policy qs_stg_scoped_roster on public.qs_stg_roster_assignments
  for select to authenticated using (
    status = 'active' and qs_stg_private.roster_visible(qs_stg_roster_assignments.id)
    and exists (select 1 from public.qs_stg_units u
      where u.id = qs_stg_roster_assignments.unit_id
        and u.workspace_id = qs_stg_roster_assignments.workspace_id and u.status = 'active')
    and exists (
      select 1 from public.qs_stg_workspaces active_workspace
      where active_workspace.id = qs_stg_roster_assignments.workspace_id
        and active_workspace.status = 'active'
    ) and (
      exists (select 1 from public.qs_stg_memberships own
        where own.id = qs_stg_roster_assignments.membership_id
          and own.workspace_id = qs_stg_roster_assignments.workspace_id
          and own.user_id = (select auth.uid()))
      or ((select auth.jwt()->>'aal') = 'aal2' and exists (
        select 1 from public.qs_stg_role_assignments grant_row
        join public.qs_stg_memberships manager on manager.id = grant_row.membership_id
            and manager.workspace_id = grant_row.workspace_id
        where manager.user_id = (select auth.uid())
          and grant_row.workspace_id = qs_stg_roster_assignments.workspace_id
          and grant_row.scope_unit_id = qs_stg_roster_assignments.unit_id
          and grant_row.role in ('level_1','level_2','level_3','org_admin')
      ))
    )
  );

commit;
