/* Development-only Worker bundle. Protected source files are read and copied,
 * never edited. Production Cloudflare and game project stay untouched.
 */
import {copyFile,mkdir,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {instrumentDevLobbyAvailability} from './instrument-dev-lobby-availability.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const out=join(root,'dev-site','worker-dist'),server=join(out,'server');
await rm(out,{recursive:true,force:true});await mkdir(server,{recursive:true});
for(const name of await readdir(join(root,'server')))
 if(name.endsWith('.mjs'))await copyFile(join(root,'server',name),join(server,name));
for(const name of ['game-engine.js','session-authority.js'])
 await copyFile(join(root,name),join(out,name));
const original=await readFile(join(root,'server/lobby-development.mjs'),'utf8');
const patched=instrumentDevLobbyAvailability(original);
if(patched===original)throw Error('No development availability patch');
await writeFile(join(server,'lobby-development.mjs'),patched);
const config=await readFile(join(root,'wrangler.dev.toml'),'utf8');
const from='main = "server/development-worker.mjs"';
if(config.split(from).length!==2)throw Error('Unexpected dev worker entrypoint');
await writeFile(join(root,'wrangler.dev.guarded.toml'),
 config.replace(from,'main = "dev-site/worker-dist/server/development-worker.mjs"'));
console.log('Guarded dev Worker compiled; original server unchanged.');
