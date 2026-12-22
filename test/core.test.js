import test from 'node:test';
import assert from 'node:assert/strict';
import {ContainerBuilder, MessageFlags} from 'discord.js';
import {defaults,settings,validateVod,httpsUrl} from '../src/config.js';
import {initialState,submit,advance,finish} from '../src/store.js';
import {vodPanel,queueCard,customCard,liveCard} from '../src/components.js';
import {createWeb} from '../src/web.js';
const form={nick:'Mingau',rank:'Imortal',match:'Jett / Ascent',url:'https://youtu.be/abc',difficulty:'Posicionamento'};
test('FIFO persistente: uma VOD por membro e somente uma análise ativa',()=>{
 const s=initialState();const a=submit(s,'1',validateVod(form));assert.throws(()=>submit(s,'1',form),/já tem/);const b=submit(s,'2',form);
 assert.equal(advance(s,'staff').id,a.id);assert.throws(()=>advance(s,'staff'),/Conclua/);assert.throws(()=>finish(s,b.id,'done','staff'),/precisa/);
 assert.equal(finish(s,a.id,'done','staff').status,'done');assert.equal(advance(s,'staff').id,b.id);assert.equal(finish(s,b.id,'cancelled','staff').status,'cancelled');assert.throws(()=>advance(s,'staff'),/vazia/);
});
test('Validação rejeita URLs perigosas e domínios falsos',()=>{assert.throws(()=>httpsUrl('javascript:alert(1)'));assert.throws(()=>httpsUrl('https://user:password@youtube.com/a'));assert.throws(()=>validateVod({...form,url:'https://youtube.com.evil.test'}));assert.equal(validateVod(form).nick,'Mingau');});
test('Configuração com IDs e limites válidos',()=>{assert.deepEqual(settings(defaults),defaults);assert.throws(()=>settings({...defaults,panelChannel:'foo'}));assert.throws(()=>settings({...defaults,spamLimit:1}));});
function checkCard(p){assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(p.content,undefined);assert.equal(p.embeds,undefined);assert.deepEqual(p.allowed_mentions.parse,[]);for(const c of p.components)new ContainerBuilder(c).toJSON();}
test('Cards de VOD, fila, componentes personalizados e Twitch conforme builders Discord.js',()=>{
 checkCard(vodPanel(defaults));checkCard(queueCard(initialState()));checkCard(customCard({title:'Olá',body:'## regras',accent:'#ffffff',image:'https://example.com/img.png',links:[{label:'Twitch',url:'https://twitch.tv/mingauvlr'}]}));
 const stream={id:'123456789',login:'mingauvlr',title:'Ranked',game_name:'Valorant',thumbnail_url:'https://static-cdn.jtvnw.net/previews-ttv/live_user_mingauvlr-{width}x{height}.jpg'};
 checkCard(liveCard(stream,defaults));checkCard(liveCard(stream,defaults,true));
 assert.throws(()=>customCard({title:'x',body:'y',links:Array(6).fill({label:'a',url:'https://example.com'})}));
});
test('Dashboard protege API e OBS, não exige credenciais para carregar login',async()=>{
 process.env.PUBLIC_URL='http://localhost:3000';process.env.SESSION_SECRET='x'.repeat(40);process.env.OBS_KEY='z'.repeat(40);
 const store={getSession:async()=>null,read:async()=>({vods:[{status:'active',nick:'Aluno',rank:'Ouro'}]}),pool:{query:async()=>({})}};
 const server=createWeb(store).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;
 try {assert.equal((await fetch(url+'/')).status,200);assert.equal((await fetch(url+'/api/state')).status,401);assert.equal((await fetch(url+'/api/config',{method:'POST',headers:{origin:'https://other.example','content-type':'application/json'},body:'{}'})).status,403);
 assert.equal((await fetch(url+'/obs/bad/nick/value')).status,404);assert.deepEqual(await (await fetch(url+'/obs/'+process.env.OBS_KEY+'/nick/value')).json(),{value:'Aluno'});assert.equal((await fetch(url+'/obs/'+process.env.OBS_KEY+'/other/value')).status,404);assert.equal((await fetch(url+'/health')).status,503);
 const auth=await fetch(url+'/auth/discord',{redirect:'manual'});assert.equal(auth.status,302);assert.ok(auth.headers.get('location').includes('code_challenge='));
 }finally{server.close();}
});
