// One serverless function serves every /api/staging/* endpoint. This keeps the deployment to a handful of functions,
// and it makes the production gate structural: it runs here, before any endpoint code, so a new endpoint cannot
// forget it. Each endpoint still applies its own phase gate and method checks.
import { stagingConfiguration, refuseProductionHost, SecurityError, fail } from '../../lib/staging/security.js';
import advanced from '../../lib/staging/endpoints/advanced.js';
import approvals from '../../lib/staging/endpoints/approvals.js';
import attendance from '../../lib/staging/endpoints/attendance.js';
import config from '../../lib/staging/endpoints/config.js';
import inbox from '../../lib/staging/endpoints/inbox.js';
import me from '../../lib/staging/endpoints/me.js';
import onboarding from '../../lib/staging/endpoints/onboarding.js';
import roster from '../../lib/staging/endpoints/roster.js';
import sessions from '../../lib/staging/endpoints/sessions.js';
import workforce from '../../lib/staging/endpoints/workforce.js';

// A Map, not an object literal, so names such as "__proto__" or "constructor" never resolve to a handler.
export const STAGING_ENDPOINTS = new Map(Object.entries({ advanced, approvals, attendance, config, inbox, me, onboarding, roster, sessions, workforce }));

export function endpointName(req) {
  const path = new URL(req.url ?? '/', 'http://staging.invalid').pathname;
  const fromPath = /\/staging\/([a-z]+)\/?$/.exec(path)?.[1];
  if (fromPath) return fromPath;
  // Vercel also passes the [endpoint] path segment in req.query; accept it under the same strict name rule.
  const fromQuery = req.query?.endpoint;
  return typeof fromQuery === 'string' && /^[a-z]+$/.test(fromQuery) ? fromQuery : '';
}

export default async function handler(req, res) {
  try {
    stagingConfiguration();
    refuseProductionHost(req);
    const endpoint = STAGING_ENDPOINTS.get(endpointName(req));
    if (!endpoint) throw new SecurityError(404, 'NOT_FOUND');
    await endpoint(req, res);
  } catch (error) { fail(res, error); }
}
