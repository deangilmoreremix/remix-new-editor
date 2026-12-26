const fs=require('fs');const path=require('path');
const tree=process.argv[2];
for (const line of fs.readFileSync(path.join(tree,'.env'),'utf8').split('\n')){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^["']|["']$/g,'');}
process.chdir(path.join(tree,'apps/backend'));
require(path.join(tree,'node_modules/reflect-metadata'));
const { EncryptionService } = require(path.join(tree,'apps/backend/dist/libraries/nestjs-libraries/src/encryption/encryption.service.js'));
const e=new EncryptionService(); process.stdout.write(e.encrypt(JSON.stringify({homeserverUrl:'https://matrix.fixture.invalid',accessToken:'fixture-not-a-real-token'})));
