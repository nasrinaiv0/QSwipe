import {stagingConfiguration,getBearer,requireGet,verifiedUser,respond,fail,SecurityError,validUuid,phaseEnabled} from '../security.js';
import {listSessions} from '../workspace.js';
export default async function handler(req,res){
 try{
   requireGet(req);
   const config=stagingConfiguration();
   if(!phaseEnabled('P5'))throw new SecurityError(503,'STAGING_P5_DISABLED');
   const jwt=getBearer(req);await verifiedUser(config,jwt);
   const id=validUuid(new URL(req.url,'https://qswipe.invalid').searchParams.get('roster_id'));
   respond(res,200,await listSessions(config,jwt,id));
 }catch(error){fail(res,error);}
}
