import {stagingConfiguration,getBearer,requireGet,verifiedUser,respond,fail,SecurityError,phaseEnabled} from '../security.js';
import {inboxParams,listInbox} from '../inbox.js';
export default async function handler(req,res){
 try{requireGet(req);const config=stagingConfiguration();
  if(!phaseEnabled('P6'))throw new SecurityError(503,'STAGING_P6_DISABLED');
  const jwt=getBearer(req),params=inboxParams(req.url);await verifiedUser(config,jwt);respond(res,200,await listInbox(config,jwt,params));
 }catch(e){fail(res,e);}
}
