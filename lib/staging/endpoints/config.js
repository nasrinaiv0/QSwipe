import { stagingConfiguration, requireGet, respond, fail, phaseEnabled } from '../security.js';
export default async function handler(req, res) {
  try {
    requireGet(req);
    const { origin, key } = stagingConfiguration();
    respond(res, 200, { staging: true, advancedEnabled: phaseEnabled('ADVANCED'), workforceEnabled: phaseEnabled('WORKFORCE'), onboardingEnabled: phaseEnabled('ONBOARDING'), adapterEnabled: phaseEnabled('ADAPTER'), supabaseUrl: origin, publishableKey: key, securityEnabled: phaseEnabled('P6'), workspaceEnabled: phaseEnabled('P5') });
  } catch (error) { fail(res, error); }
}
