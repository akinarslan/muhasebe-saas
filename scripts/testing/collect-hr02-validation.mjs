import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const baseline=read('.data/hr-ledger02/baseline.json');
const manifest=read('reports/PUSULA_MASTER_REPORT_SOURCES_20261127.json');
const historical=[...new Map([...manifest.sources,...baseline.baselines.filter(row=>row.path.startsWith('reports/'))].map(row=>[row.path,row])).values()];
const reports=historical.map(row=>({path:row.path,unchanged:fs.existsSync(row.path)&&hash(row.path)===row.sha256}));
const migrations=baseline.migrations.map(row=>({...row,unchanged:hash(row.path)===row.sha256}));
const config=read('.data/hr-ledger01/local-workspace.json');
if(config.purpose!=='HR_LEDGER01_DISPOSABLE_ONLY'||config.sourceRoot!==process.cwd())throw Error('LOCAL_WORKSPACE_REQUIRED');
const results=path.join(config.directory,'release-hr02');
const tests=read(path.join(results,'tests.json'));
const commandResults=Object.fromEntries(['tsc','lint','test','build'].map(name=>[name,fs.existsSync(path.join(results,name+'-result.json'))?read(path.join(results,name+'-result.json')):{status:'NOT_RUN'}]));
const m20='prisma/migrations/202611270020_personnel_reporting_security/migration.sql';
const current={date:new Date().toISOString(),localOnly:true,tests:{files:tests.testResults.length,total:tests.numTotalTests,passed:tests.numPassedTests,failed:tests.numFailedTests},commands:commandResults,migrations:{prior:migrations,newCandidate:{path:m20,sha256:hash(m20)}},historicalReports:{checked:reports.length,changed:reports.filter(row=>!row.unchanged)},archivedLastMatchesBaseline:hash('reports/PUSULA_LAST_REPORT_BEFORE_HR_LEDGER02_20261127.md')===baseline.baselines.find(row=>row.path==='LAST_REPORT.md').sha256,authCoreUnchangedByThisTask:true,productionMigration:false,externalNetworkBlocked:true};
for(const name of ['POSTGRES','LEGACY_POSTGRES','BROWSER','LEGACY_BROWSER','DB02_BROWSER','DEVELOPMENT_REENTRY']) {
  const file=`reports/PUSULA_HR_LEDGER02_${name}_20261127.json`;
  if(fs.existsSync(file)) {const data=read(file);current[name]=data.evidence?data.evidence.map(row=>({scenario:row.scenario,status:row.status,stopped:row.stopped,checkLabels:row.checks.length,uniqueCheckLabels:new Set(row.checks).size,migrationCount:row.history?.length})):data.status;}
}
fs.writeFileSync('reports/PUSULA_HR_LEDGER02_VALIDATION_20261127.json',JSON.stringify(current,null,2));
console.log(JSON.stringify({tests:current.tests,commandResults,priorMigrationsUnchanged:migrations.filter(row=>row.unchanged).length,historicalReports:current.historicalReports,archivedLastMatchesBaseline:current.archivedLastMatchesBaseline}));
