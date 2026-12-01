import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
let failed=false;
for(const file of files){
 if(/(^|\/)(data|\.local|\.private|node_modules)\/|(^|\/)(ssh\.rtf|known_hosts|account-seed[^/]*\.json)$|(^|\/)\.env(?!\.example$)/.test(file)){console.error('Forbidden tracked path:',file);failed=true;continue;}
 const bytes=readFileSync(file);if(bytes.includes(0))continue;
 const s=bytes.toString();
 if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}/.test(s)){console.error('Possible credential material:',file);failed=true;}
}
if(failed)process.exit(1);
console.log(`Checked ${files.length} tracked files; no runtime data or recognized private keys/tokens found.`);
