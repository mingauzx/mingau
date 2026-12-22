import {requireEnv} from './config.js';
import {Store} from './store.js';
import {client,startBot} from './bot.js';
import {createWeb,initialSetup} from './web.js';
import {startTwitch} from './twitch.js';
const setup=initialSetup(process.env);
if(!setup){requireEnv('DISCORD_TOKEN');requireEnv('DISCORD_CLIENT_SECRET');}
for(const name of ['DATABASE_URL','PUBLIC_URL','SESSION_SECRET','OBS_KEY'])requireEnv(name);
if(process.env.SESSION_SECRET.length<32||!/^[a-zA-Z0-9_-]{32,}$/.test(process.env.OBS_KEY))throw Error('SESSION_SECRET e OBS_KEY precisam ter pelo menos 32 caracteres aleatórios.');
const base=new URL(process.env.PUBLIC_URL);if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw Error('PUBLIC_URL deve usar HTTPS.');
const store=new Store(process.env.DATABASE_URL);
await store.init();
const server=createWeb(store,{setup}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Dashboard HTTP iniciado.'));
if(setup){
  console.log('Aguardando credenciais do Discord. Painel administrativo e integrações bloqueados.');
}else{
  await startBot(store);
  startTwitch(store);
}
let closing=false;async function stop(){if(closing)return;closing=true;client.destroy();server.close();await store.pool.end();process.exit(0);}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
