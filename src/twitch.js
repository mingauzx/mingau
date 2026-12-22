import {client,send,edit,ready,channel} from './bot.js';
import {liveCard} from './components.js';
import {audit} from './store.js';
let token=null, expiry=0;
const credentials=()=>Boolean(process.env.TWITCH_CLIENT_ID&&process.env.TWITCH_CLIENT_SECRET);
async function appToken(){
  if(token&&Date.now()<expiry)return token;
  const r=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:process.env.TWITCH_CLIENT_ID,client_secret:process.env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Twitch OAuth: '+r.status);
  const data=await r.json();token=data.access_token;expiry=Date.now()+Math.max(30,data.expires_in-60)*1000;return token;
}
async function getStream(login,retry=true){
  const r=await fetch('https://api.twitch.tv/helix/streams?user_login='+encodeURIComponent(login),{headers:{'Client-Id':process.env.TWITCH_CLIENT_ID,Authorization:'Bearer '+await appToken()},signal:AbortSignal.timeout(10000)});
  if(r.status===401&&retry){token=null;return getStream(login,false);}
  if(!r.ok)throw Error('Twitch Helix: '+r.status);
  const data=await r.json();const stream=data.data[0];return stream?{id:String(stream.id),title:stream.title,game_name:stream.game_name,thumbnail_url:stream.thumbnail_url,login}:null;
}
async function recover(a){
  const ch=await channel(a.channel);const msgs=await ch.messages.fetch({limit:100});
  const marker='-# Stream '+a.stream.id;
  const match=msgs.find(m=>m.author.id===client.user.id&&JSON.stringify(m.components).includes(marker));return match?.id;
}
async function tick(store){
  if(!ready()||!credentials())return;
  const lock=await store.pool.connect();let held=false;try{
    const {rows}=await lock.query('SELECT pg_try_advisory_lock(1584977) AS locked');held=rows[0].locked;if(!held)return;
    const s=await store.read(),c=s.config;if(!c.twitchEnabled||!c.liveChannel)return;
    const stream=await getStream(c.streamer);
    await store.change(x=>{x.twitch.lastCheck=new Date().toISOString();x.lastError=null;});
    let a=s.twitch.active;
    if(a&&!a.messageId){
      // A crash may have happened after Discord accepted the message. Reconcile first; never resend an ambiguous old attempt.
      const id=await recover(a);
      if(id){a={...a,messageId:id};await store.change(x=>{x.twitch.active=a;});}
      else if(!a.warned){await store.change(x=>{x.twitch.active.warned=true;audit(x,'twitch','Envio anterior incerto; não será duplicado. Confira o canal.');});}
    }
    if(a&&(!stream||stream.id!==a.stream.id||stream.login!==a.stream.login)){
      if(!stream&&!(a.offlineChecks>=1)){await store.change(x=>{x.twitch.active.offlineChecks=1;});return;}
      if(a.messageId){try{await edit(a.channel,a.messageId,liveCard(a.stream,c,true));}catch(e){if(e.code!==10008)throw e;}}
      await store.change(x=>{x.twitch.closed=[...x.twitch.closed,a.stream.id].slice(-100);x.twitch.active=null;audit(x,'twitch','Transmissão encerrada.');});a=null;
    }
    if(!stream)return;
    if(a){if(a.messageId&&(a.stream.title!==stream.title||a.stream.game_name!==stream.game_name)){await edit(a.channel,a.messageId,liveCard(stream,c));}await store.change(x=>{x.twitch.active.stream=stream;x.twitch.active.offlineChecks=0;});return;}
    if(s.twitch.closed.includes(stream.id))return;
    // Reserve this stream in PostgreSQL before making the external call.
    const candidate={stream,channel:c.liveChannel,messageId:null,offlineChecks:0};
    await store.change(x=>{x.twitch.active=candidate;});
    const msg=await send(c.liveChannel,liveCard(stream,c,false,true),'tw'+stream.id);
    await store.change(x=>{x.twitch.active.messageId=msg.id;audit(x,'twitch','Transmissão anunciada: '+stream.title);});
  }catch(e){console.error('Twitch:',e.code||e.message);await store.change(s=>{s.lastError='Falha Twitch: '+(e.code||e.message);}).catch(()=>{});}
  finally{if(held)await lock.query('SELECT pg_advisory_unlock(1584977)').catch(()=>{});lock.release();}
}
export function startTwitch(store){setInterval(()=>tick(store),60000).unref();setTimeout(()=>tick(store),10000).unref();}
