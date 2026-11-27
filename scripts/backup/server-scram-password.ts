// Secret inputs stay in process memory. Return only a fingerprint or safe code.
import {createHash,createHmac,pbkdf2Sync,timingSafeEqual} from 'node:crypto';
export function passwordLiteral(password:string) {
  if(typeof password!=='string'||password.length<12||password.length>128||!/^[\x20-\x7e]+$/.test(password)||password.startsWith('SCRAM-SHA-256$'))throw Error('PASSWORD_INPUT_REJECTED');
  return "E'"+password.replaceAll('\\','\\\\').replaceAll("'","''")+"'";
}
export function plaintextActivationSql(password:string,expiry:string){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expiry)||!Number.isFinite(Date.parse(expiry)))throw Error('PASSWORD_EXPIRY_REJECTED');
  return `ALTER ROLE pusula_closer PASSWORD ${passwordLiteral(password)} VALID UNTIL '${expiry}' CONNECTION LIMIT 2`;
}
export function verifyServerScram(password:string,verifier:string){
  passwordLiteral(password);
  if(typeof verifier!=='string'||verifier.length>256)throw Error('SERVER_SCRAM_FORMAT');
  const m=/^SCRAM-SHA-256\$4096:([A-Za-z0-9+/]{22}==)\$([A-Za-z0-9+/]{43}=):([A-Za-z0-9+/]{43}=)$/.exec(verifier);
  if(!m)throw Error('SERVER_SCRAM_FORMAT');
  const salt=Buffer.from(m[1],'base64'),stored=Buffer.from(m[2],'base64'),server=Buffer.from(m[3],'base64');
  if(salt.length!==16||stored.length!==32||server.length!==32||[salt,stored,server].some((b,i)=>b.toString('base64')!==m[i+1]))throw Error('SERVER_SCRAM_ENCODING');
  let salted:Buffer|undefined,client:Buffer|undefined,actualStored:Buffer|undefined,actualServer:Buffer|undefined;
  try{
    salted=pbkdf2Sync(password,salt,4096,32,'sha256');client=createHmac('sha256',salted).update('Client Key').digest();actualStored=createHash('sha256').update(client).digest();actualServer=createHmac('sha256',salted).update('Server Key').digest();
    if(!timingSafeEqual(stored,actualStored)||!timingSafeEqual(server,actualServer))throw Error('SERVER_SCRAM_PASSWORD_MISMATCH');
    return createHash('sha256').update(verifier).digest('hex');
  }finally{for(const b of [salt,stored,server,salted,client,actualStored,actualServer])b?.fill(0);}
}
