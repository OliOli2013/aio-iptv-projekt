/* Automatic duplicate-account cases only. Explicit owner decisions and
 * unrelated security policies remain separate. Use the same SQL in mutations
 * to avoid racing a new grant or a manually resolved case. */
import {getOwnerId} from './_community.js';
import {ensureVipSchema} from './_aio_vip.js';
import {initAccess} from './_aio_account_access.js';

export const RELEASE_ACTIONS_SQL="'unban','owner_unblock_account','owner_multikonta_v2_release','owner_unified_release_all_v1','ip_policy_exception_approved','aio_strict_v4_release','v6_owner_release'";
export const DUPLICATE_PROTECTED_SQL=`(
  p.role<>'user' OR p.id=? OR
  EXISTS(SELECT 1 FROM aio_vip_grants v WHERE v.user_id=p.id AND v.status='active' AND datetime(v.expires_at)>datetime('now')) OR
  EXISTS(SELECT 1 FROM aio_access_account_grants g WHERE g.user_id=p.id AND datetime(g.expires_at)>datetime('now')) OR
  EXISTS(SELECT 1 FROM community_moderation_log m WHERE m.actor_id=? AND m.action IN (${RELEASE_ACTIONS_SQL}) AND
    (m.target_user_id=p.id OR (m.target_type='user' AND m.target_id=p.id)))
)`;
export async function duplicatePolicyOwner(env){
  const owner=await getOwnerId(env);
  if(!owner)return null;
  await initAccess(env);
  await ensureVipSchema(env);
  return owner;
}
export async function duplicateProtected(env,userId){
  const owner=await duplicatePolicyOwner(env);
  if(!owner||!userId)return true;
  const row=await env.COMMUNITY_DB.prepare(`SELECT ${DUPLICATE_PROTECTED_SQL} AS protected
    FROM community_profiles p WHERE p.id=? LIMIT 1`).bind(owner,owner,userId).first();
  return !row || Number(row.protected)===1;
}
