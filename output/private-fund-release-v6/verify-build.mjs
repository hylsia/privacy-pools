import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const manifest = JSON.parse(fs.readFileSync('release-manifest.json','utf8'));
for (const file of manifest.files) {
  if (!file.path || file.path.startsWith('/') || file.path.split('/').some(part => part === '..' || part === '.')) throw new Error('Unsafe manifest path');
  const bytes = fs.readFileSync(path.resolve(file.path));
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error('Release integrity check failed: '+file.path);
}
console.log('Verified '+manifest.files.length+' prebuilt release files. No application rebuild or transaction was performed.');
