import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import type {Client} from 'pg';
import {verifyServerScram} from './server-scram-password';
export async function assertPasswordChannel(db:Client){
  const r=(await db.query("SELECT current_user actor,current_database() db,current_setting('server_version_num') version,current_setting('password_encryption') encryption,current_setting('scram_iterations') iterations,ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()")).rows[0];
  if(!r||r.ssl!==true||r.actor!=='neondb_owner'||r.db!=='pusula_development'||r.version!=='180006'||r.encryption!=='scram-sha-256'||r.iterations!=='4096')throw Error('PASSWORD_CHANNEL_OR_SERVER_POLICY');
}
export function independentScramReview(password:string,verifier:string,operation:string,timingSha256:string,phase:'precommit'|'postflight',expected?:string){
  const local=verifyServerScram(password,verifier);
  if(expected!==undefined&&local!==expected)throw Error('SERVER_SCRAM_PIN_DRIFT');
  const child=spawnSync(process.execPath,['--import','tsx',resolve('scripts/backup/server-scram-reviewer.ts')],{input:JSON.stringify({operation,timingSha256,phase,password,verifier}),encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:8192,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'test'}});
  if(child.status!==0)throw Error('SERVER_SCRAM_INDEPENDENT_REVIEW_BLOCKED');
  let receipt;try{receipt=JSON.parse(child.stdout);}catch{throw Error('SERVER_SCRAM_RECEIPT_FORMAT');}
  if(receipt.result!=='SERVER_SCRAM_RELATION_PASS'||receipt.operation!==operation||receipt.phase!==phase||receipt.timingSha256!==timingSha256||receipt.fingerprint!==local)throw Error('SERVER_SCRAM_RECEIPT_BINDING');
  return receipt as {result:string;operation:string;phase:string;timingSha256:string;fingerprint:string};
}
export async function collectPasswordRelation(db:Client,password:string,operation:string,timingSha256:string,phase:'precommit'|'postflight',expected?:string){
  await assertPasswordChannel(db);
  const rows=(await db.query("SELECT oid,rolpassword FROM pg_authid WHERE rolname='pusula_closer'")).rows;
  if(rows.length!==1||rows[0].oid!==106498)throw Error('SERVER_SCRAM_ROLE_IDENTITY');
  try{return independentScramReview(password,rows[0].rolpassword,operation,timingSha256,phase,expected);}
  finally{rows[0].rolpassword=null;}
}
