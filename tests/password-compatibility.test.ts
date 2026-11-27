// @vitest-environment node
import {it,expect} from 'vitest';
import {createHash,createHmac,pbkdf2Sync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import type {Client} from 'pg';
import {plaintextActivationSql,passwordLiteral,verifyServerScram} from '../scripts/backup/server-scram-password';
import {independentScramReview,collectPasswordRelation,assertPasswordChannel} from '../scripts/backup/server-scram-client';
const password="FIXTURE_ONLY_'quoted_\\slash_20261028";
function fixtureVerifier(salt=Buffer.alloc(16,7)){
 const salted=pbkdf2Sync(password,salt,4096,32,'sha256');
 const stored=createHash('sha256').update(createHmac('sha256',salted).update('Client Key').digest()).digest('base64');
 return `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${createHmac('sha256',salted).update('Server Key').digest('base64')}`;
}
const verifier=fixtureVerifier(),operation='11111111-2222-4333-8444-555555555555',timing='1'.repeat(64);
it('encodes literals and fixes role/expiry without sending a SCRAM verifier',()=>{
 const sql=plaintextActivationSql(password,'2030-01-01T00:08:00.000Z');
 expect(sql).toContain("ALTER ROLE pusula_closer PASSWORD E'");expect(sql).toContain("''quoted_\\\\slash");expect(sql).not.toContain('SCRAM-SHA-256');
 expect(()=>passwordLiteral(verifier)).toThrow();expect(()=>passwordLiteral(password+'\0')).toThrow();
 expect(()=>plaintextActivationSql(password,"2030';DROP ROLE x")).toThrow();
});
it('validates stored/server keys and returns only SHA256',()=>{
 expect(verifyServerScram(password,verifier)).toBe(createHash('sha256').update(verifier).digest('hex'));
});
it.each(['password','salt','iterations','stored','server','format','base64'])('rejects incorrect %s',mode=>{
 let v=verifier,p=password;
 if(mode==='password')p+='wrong';
 if(mode==='salt')v=v.replace(Buffer.alloc(16,7).toString('base64'),Buffer.alloc(16,8).toString('base64'));
 if(mode==='iterations')v=v.replace('4096','4097');
 if(mode==='stored')v=v.replace(v.split('$')[2].split(':')[0],Buffer.alloc(32,1).toString('base64'));
 if(mode==='server')v=v.slice(0,v.lastIndexOf(':')+1)+Buffer.alloc(32,1).toString('base64');
 if(mode==='format')v='md5'+v;
 if(mode==='base64')v=v.replace('==','A=');
 expect(()=>verifyServerScram(p,v)).toThrow();
});
it('separate reviewer returns scoped proof without secret content',()=>{
 const r=independentScramReview(password,verifier,operation,timing,'precommit');
 const bytes=JSON.stringify(r);expect(bytes).not.toContain(password);expect(bytes).not.toContain(verifier);
 expect(r.phase).toBe('precommit');expect(r.timingSha256).toBe(timing);
 expect(()=>independentScramReview(password,fixtureVerifier(Buffer.alloc(16,9)),operation,timing,'postflight',r.fingerprint)).toThrow('PIN_DRIFT');
});
it.each(['ssl','actor','db','version','encryption','iterations'])('fails closed on channel/server %s mismatch',async field=>{
 const row={ssl:true,actor:'neondb_owner',db:'pusula_development',version:'180006',encryption:'scram-sha-256',iterations:'4096',[field]:false};
 const db={query:async()=>({rows:[row]})} as unknown as Client;
 await expect(assertPasswordChannel(db)).rejects.toThrow('POLICY');
});
it('collects only exact OID and never accepts arbitrary catalog fingerprint',async()=>{
 const row={oid:106498,rolpassword:verifier};let n=0;
 const db={query:async()=>({rows:++n===1?[{ssl:true,actor:'neondb_owner',db:'pusula_development',version:'180006',encryption:'scram-sha-256',iterations:'4096'}]:[row]})} as unknown as Client;
 const proof=await collectPasswordRelation(db,password,operation,timing,'precommit');
 expect(proof.fingerprint).toBe(verifyServerScram(password,verifier));expect(row.rolpassword).toBeNull();
 n=0;row.oid=1;row.rolpassword=verifier;await expect(collectPasswordRelation(db,password,operation,timing,'precommit')).rejects.toThrow('IDENTITY');
});
it('reviewer failure emits no password, verifier, DSN or raw payload',()=>{
 const child=spawnSync(process.execPath,['--import','tsx',resolve('scripts/backup/server-scram-reviewer.ts')],{input:JSON.stringify({operation,timingSha256:timing,phase:'precommit',password:password+'wrong',verifier}),encoding:'utf8',windowsHide:true,timeout:10000,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'test'}});
 expect(child.status).not.toBe(0);expect(child.stdout).toBe('');expect(child.stderr).toBe('SERVER_SCRAM_REVIEW_BLOCKED');
 expect(child.stderr+child.stdout).not.toContain(password);expect(child.stderr+child.stdout).not.toContain(verifier);
});
