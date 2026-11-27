// Private stdin pipe only; never argv/env/file secrets. No network or SQL.
import {resolve} from 'node:path';
import {verifyServerScram} from './server-scram-password';
export function reviewSecret(input:unknown){
  const p=input as {operation:string;timingSha256:string;phase:string;password:string;verifier:string};
  if(!p||!/^[a-f0-9-]{36}$/.test(p.operation)||!/^[a-f0-9]{64}$/.test(p.timingSha256)||!['precommit','postflight'].includes(p.phase))throw Error('SCRAM_REVIEW_SCOPE');
  return {result:'SERVER_SCRAM_RELATION_PASS',operation:p.operation,timingSha256:p.timingSha256,phase:p.phase,fingerprint:verifyServerScram(p.password,p.verifier)};
}
async function main(){
  let input='';for await(const part of process.stdin){input+=part.toString();if(input.length>4096)throw Error('SCRAM_REVIEW_INPUT');}
  const parsed=JSON.parse(input);input='';
  try{process.stdout.write(JSON.stringify(reviewSecret(parsed)));}finally{parsed.password='';parsed.verifier='';}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve('scripts/backup/server-scram-reviewer.ts'))main().catch(()=>{process.stderr.write('SERVER_SCRAM_REVIEW_BLOCKED');process.exitCode=1;});
