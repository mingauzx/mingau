import {exclusive,setup as setupVip,changeVip,permissions} from './vip.js';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ChannelType} from 'discord.js';
import {APP_ID,GUILD_ID,defaults,settings} from './config.js';
import {audit} from './store.js';
import {client,ready,guild,membership,admin,validateConfig,publishPanel,updateQueue,vodAction,publishCustom,updateCustom} from './bot.js';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const id=process.env.DISCORD_CLIENT_ID||APP_ID;
const guildId=process.env.DISCORD_GUILD_ID||GUILD_ID;
const random=()=>crypto.randomBytes(32).toString('base64url');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
function cookies(req){
  const parsed=Object.create(null);
  for(const pair of (req.headers.cookie||'').split(';')){
    const eq=pair.indexOf('=');
    if(eq<1)continue;
    const name=pair.slice(0,eq).trim();
    if(name!=='sid' && name!=='oauth')continue;
    try{parsed[name]=decodeURIComponent(pair.slice(eq+1).trim());}
    catch{parsed[name]=null;}
  }
  return parsed;
}
export function initialSetup(env){
  return env.ALLOW_INITIAL_SETUP==='true' && (!env.DISCORD_TOKEN || !env.DISCORD_CLIENT_SECRET);
}
export function createWeb(store,{setup=false}={}){
  const app=express();app.disable('x-powered-by');const base=new URL(process.env.PUBLIC_URL).origin,secure=base.startsWith('https:');
  const key=process.env.SESSION_SECRET;
  const cookie=(res,n,v,maxAge)=>res.cookie(n,v,{httpOnly:true,secure,sameSite:'lax',path:'/',maxAge});
  const sign=x=>crypto.createHmac('sha256',key).update(x).digest('base64url');
  const token=x=>x+'.'+sign(x);
  const decode=x=>{if(!x)return null;const [v,s,...rest]=x.split('.');return !rest.length&&same(s,sign(v))?v:null;};
  app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");res.set('Cache-Control','no-store');next();});
  if(setup){
    // Only the holding page and database check are reachable during provisioning.
    app.get('/health',async(req,res)=>{
      try{
        await store.pool.query('SELECT 1');
        res.json({mode:'setup',database:true,discord:false});
      }catch{
        res.status(503).json({mode:'setup',database:false,discord:false});
      }
    });
    app.get('/',(req,res)=>res.sendFile(path.join(publicDir,'setup.html')));
    app.get('/styles.css',(req,res)=>res.sendFile(path.join(publicDir,'styles.css')));
    app.use((req,res)=>res.status(503).json({error:'Configuração inicial pendente.'}));
    return app;
  }
  app.use(express.json({limit:'32kb'}));
  app.get('/health',async(req,res)=>{try{await store.pool.query('SELECT 1');res.status(ready()?200:503).json({database:true,discord:ready()});}catch{res.status(503).json({database:false});}});
  app.use(express.static(publicDir,{index:false}));
  app.get('/',(req,res)=>res.sendFile(path.join(publicDir,'index.html')));
  app.get('/auth/discord',(req,res)=>{
    const state=random(),verifier=random(),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
    cookie(res,'oauth',token(state+':'+verifier+':'+Date.now()),600000);
    res.redirect('https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:id,redirect_uri:base+'/auth/callback',response_type:'code',scope:'identify',state,code_challenge:challenge,code_challenge_method:'S256'}));
  });
  app.get('/auth/callback',async(req,res)=>{
    const stored=decode(cookies(req).oauth);res.clearCookie('oauth',{path:'/'});
    if(!stored)return res.status(400).send('Sessão de login expirada. Volte ao dashboard.');
    const [state,verifier,time]=stored.split(':');if(!same(req.query.state,state)||Date.now()-Number(time)>600000||typeof req.query.code!=='string')return res.status(400).send('Login inválido.');
    try{
      const r=await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:id,client_secret:process.env.DISCORD_CLIENT_SECRET,grant_type:'authorization_code',code:req.query.code,redirect_uri:base+'/auth/callback',code_verifier:verifier}),signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error('OAuth '+r.status);const {access_token}=await r.json();
      const u=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(10000)});if(!u.ok)throw Error('Discord user');const user=await u.json();
      const member=await membership(user.id);if(!admin(member))return res.status(403).send('Dashboard exclusivo para quem possui Gerenciar Servidor no Discord.');
      const sid=random();await store.session(hash(sid),user.id);cookie(res,'sid',token(sid),8*3600000);res.redirect('/');
    }catch(e){console.error('Falha autenticação:',e.code||e.message);res.status(403).send('Não foi possível autenticar. Confira a configuração do Discord e seu acesso ao servidor.');}
  });
  app.use('/api',async(req,res,next)=>{
    if(req.method!=='GET'&&req.headers.origin!==base)return res.status(403).json({error:'Origem inválida.'});
    const sid=decode(cookies(req).sid);
    try{const user=await store.getSession(sid?hash(sid):null);if(!user)return res.status(401).json({error:'Entre com Discord.'});
      if(!ready())return res.status(503).json({error:'Bot ainda está conectando.'});
      let m;try{m=await membership(user);}catch{return res.status(403).json({error:'Não foi possível validar seu cargo no servidor.'});}
      if(!admin(m))return res.status(403).json({error:'Sem permissão Gerenciar Servidor.'});req.member=m;req.sid=hash(sid);next();
    }catch{res.status(503).json({error:'Serviço indisponível.'});}
  });
  app.get('/api/state',async(req,res)=>{
    const s=await store.read(),g=await guild();
    const [channels,roles]=await Promise.all([g.channels.fetch(),g.roles.fetch()]);
    const list=Array.from(channels.values()).filter(c=>c&&[ChannelType.GuildText,ChannelType.GuildAnnouncement,ChannelType.GuildForum].includes(c.type)).map(c=>({id:c.id,name:c.name,forum:c.type===ChannelType.GuildForum}));
    res.json({...s,config:{...defaults,...s.config},guild:{name:g.name,members:g.memberCount,id:guildId},user:{id:req.member.id,name:req.member.displayName},channels:list,roles:Array.from(roles.values()).filter(r=>r.id!==guildId).map(r=>({id:r.id,name:r.name})),obs:{nick:base+'/obs/'+process.env.OBS_KEY+'/nick',rank:base+'/obs/'+process.env.OBS_KEY+'/rank'},botReady:ready(),twitchConfigured:Boolean(process.env.TWITCH_CLIENT_ID&&process.env.TWITCH_CLIENT_SECRET)});
  });
  app.post('/api/logout',async(req,res)=>{await store.logout(req.sid);res.clearCookie('sid',{path:'/'});res.json({ok:true});});
  app.post('/api/vip',async(req,res)=>{
    const actor=req.member.id,b=req.body,g=await guild();
    if(!req.member.permissions.has('Administrator'))return res.status(403).json({error:'Somente administradores podem gerenciar o VIP e as permissões.'});
    await exclusive(async()=>{
      if(b.action==='setup')return setupVip(store,g,actor,b.extra);
      if(b.action==='permissions')return permissions(store,g,actor,b);
      if(!['grant','remove'].includes(b.action)||b.action==='grant'&&!Number.isInteger(b.days))throw Error('Ação VIP inválida.');
      await changeVip(store,g,actor,b.id,b.action==='remove'?null:b.days);
      await updateQueue(store).catch(e=>console.error('Fila VIP',e.message));
    });
    res.json({ok:true});
  });
  app.post('/api/config',async(req,res)=>{const c=settings(req.body);await validateConfig(c);await store.change(s=>{if(s.vip?.role&&([c.staffRole,c.memberRole,c.liveRole].includes(s.vip.role)||s.vip.extra?.includes(c.memberRole)||c.trapChannel===s.vip.chat))throw Error('Separe os cargos e canais VIP da configuração geral.');s.config=c;audit(s,'configuração','Configuração salva',req.member.id);});res.json({ok:true});});
  app.post('/api/vod/panel',async(req,res)=>res.json({id:await publishPanel(store)}));
  app.post('/api/vod/queue',async(req,res)=>{await updateQueue(store);res.json({ok:true});});
  app.post('/api/vod/action',async(req,res)=>{const {action,id}=req.body;if(!['next','finish','cancel'].includes(action))throw Error('Ação inválida.');res.json(await vodAction(store,action,id,req.member.id));});
  app.post('/api/messages',async(req,res)=>res.json({id:await publishCustom(store,req.body,req.member.id)}));
  app.put('/api/messages/:id',async(req,res)=>res.json({id:await updateCustom(store,req.params.id,req.body,req.member.id)}));
  function obsAuth(req,res,next){if(!same(req.params.key,process.env.OBS_KEY)||!['nick','rank'].includes(req.params.field))return res.sendStatus(404);next();}
  app.get('/obs/:key/:field',obsAuth,(req,res)=>res.sendFile(path.join(publicDir,'obs.html')));
  app.get('/obs/:key/:field/value',obsAuth,async(req,res)=>{const s=await store.read(),v=s.vods.find(v=>v.status==='active');res.json({value:v?.[req.params.field]||''});});
  app.use((e,req,res,next)=>{console.error('HTTP:',e.code||e.message);res.status(e.code?502:400).json({error:e.code?'Operação recusada. Confira permissões e configuração.':e.message||'Erro na operação.'});});
  return app;
}
