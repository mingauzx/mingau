import pg from 'pg';
import {defaults} from './config.js';
export function initialState(){return {config:{...defaults},vods:[],nextId:1,logs:[],messages:[],queueMessage:null,twitch:{active:null,closed:[],lastCheck:null},lastError:null};}
export function audit(s,type,detail,actor='bot'){s.logs.unshift({type,detail,actor,at:new Date().toISOString()});s.logs=s.logs.slice(0,150);}
export function submit(s,user,details) {
  if(s.vods.some(v=>v.user===user&&['waiting','active'].includes(v.status))) throw Error('Você já tem uma VOD na fila.');
  if(s.vods.filter(v=>['waiting','active'].includes(v.status)).length>=150) throw Error('A fila está cheia.');
  const v={...details,id:s.nextId++,user,status:'waiting',createdAt:new Date().toISOString(),threadId:null,forumStatus:'pending'};
  s.vods.push(v);audit(s,'vod','VOD #'+v.id+' recebida',user);return v;
}
export function prioritize(s){
  const now=Date.now(),users=s.vip?.users||{};
  const vip=v=>Number(users[v.user]===null||users[v.user]>now);
  const waiting=s.vods.filter(v=>v.status==='waiting').sort((a,b)=>vip(b)-vip(a)||a.id-b.id);
  let i=0;
  s.vods=s.vods.map(v=>v.status==='waiting'?waiting[i++]:v);
  return s;
}
export function advance(s,actor){
  if(s.vods.some(v=>v.status==='active'))throw Error('Conclua a análise atual antes de chamar outra.');
  prioritize(s);
  const v=s.vods.find(v=>v.status==='waiting');if(!v)throw Error('Fila vazia.');
  v.status='active';v.startedAt=new Date().toISOString();audit(s,'vod','VOD #'+v.id+' chamada',actor);return v;
}
export function finish(s,id,status,actor){
  const v=s.vods.find(v=>v.id===Number(id));if(!v||!['waiting','active'].includes(v.status))throw Error('VOD não está na fila.');
  if(status==='done'&&v.status!=='active')throw Error('A VOD precisa estar em análise.');
  if(!['done','cancelled'].includes(status))throw Error('Status inválido.');
  v.status=status;v.finishedAt=new Date().toISOString();audit(s,'vod','VOD #'+v.id+' '+(status==='done'?'concluída':'cancelada'),actor);
  const old=s.vods.filter(x=>['done','cancelled'].includes(x.status));
  if(old.length>200)s.vods=s.vods.filter(x=>!old.slice(0,old.length-200).includes(x));
  return v;
}
export class Store {
  constructor(url){this.pool=new pg.Pool({connectionString:url,max:6});this.pool.on('error',()=>console.error('Conexão PostgreSQL interrompida.'));}
  async init(){
    await this.pool.query('CREATE TABLE IF NOT EXISTS community_state (id integer PRIMARY KEY CHECK(id=1), data jsonb NOT NULL)');
    await this.pool.query('INSERT INTO community_state(id,data) VALUES(1,$1) ON CONFLICT DO NOTHING',[JSON.stringify(initialState())]);
    await this.pool.query('CREATE TABLE IF NOT EXISTS dashboard_session (id text PRIMARY KEY, user_id text NOT NULL, expires_at timestamptz NOT NULL)');
  }
  async read(){const {rows}=await this.pool.query('SELECT data FROM community_state WHERE id=1');return prioritize(rows[0].data);}
  async change(fn){
    const c=await this.pool.connect();try{await c.query('BEGIN');const {rows}=await c.query('SELECT data FROM community_state WHERE id=1 FOR UPDATE');const s=rows[0].data;const result=fn(s);if(result instanceof Promise)throw Error('Mutação deve ser síncrona.');await c.query('UPDATE community_state SET data=$1 WHERE id=1',[JSON.stringify(s)]);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  async session(id,user){await this.pool.query("DELETE FROM dashboard_session WHERE expires_at < now()");await this.pool.query("INSERT INTO dashboard_session VALUES($1,$2,now()+interval '8 hours')",[id,user]);}
  async getSession(id){if(!id)return null;const {rows}=await this.pool.query('SELECT user_id FROM dashboard_session WHERE id=$1 AND expires_at>now()',[id]);return rows[0]?.user_id||null;}
  async logout(id){await this.pool.query('DELETE FROM dashboard_session WHERE id=$1',[id]);}
}
