import {stagingConfiguration,getBearer,verifiedUser,respond,fail,SecurityError,phaseEnabled} from '../security.js';
import {workforceCommand,executeWorkforce} from '../workforce.js';
export default async function handler(req,res){
 try{const config=stagingConfiguration();if(!phaseEnabled('WORKFORCE'))throw new SecurityError(503,'STAGING_WORKFORCE_DISABLED');
 if(req.method!=='POST')throw new SecurityError(405,'METHOD_NOT_ALLOWED');
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type']??''))throw new SecurityError(415,'JSON_REQUIRED');
 const jwt=getBearer(req),command=workforceCommand(req.body);await verifiedUser(config,jwt);respond(res,200,await executeWorkforce(config,jwt,command));
 }catch(e){fail(res,e);}
}
