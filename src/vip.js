import {ChannelType as T,PermissionFlagsBits as P} from 'discord.js';
import {audit} from './store.js';

const valid=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
const reason='Mingau • VIP';
let tail=Promise.resolve();
export function exclusive(fn){
  const task=tail.then(fn);
  tail=task.catch(()=>{});
  return task;
}
export function expiry(days,old,now=Date.now()){
  if(!Number.isInteger(days)||days<0||days>365)throw Error('Use 1 a 365 dias ou 0 para permanente.');
  return days?Math.max(now,old||0)+days*86400000:null;
}
export async function setup(store,g,actor,extra){
  const s=await store.read(),v=s.vip||{users:{}};
  const me=await g.members.fetchMe();
  if(!me.permissions.has([P.ManageChannels,P.ManageRoles]))throw Error('O bot precisa gerenciar canais e cargos.');
  const roles=await g.roles.fetch();
  if(!Array.isArray(extra)||extra.length>3||extra.some(id=>!valid(id)||!roles.has(id)||[g.id,s.config.memberRole].includes(id)))throw Error('Confira os cargos extras.');
  const save=()=>store.change(x=>{x.vip=v;});
  if(!v.role){
    v.role=(await g.roles.create({name:'💎・VIP',permissions:[],color:0xd4af37,reason})).id;
    await save();
  }
  const allow=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.Connect,P.Speak];
  const overwrites=[{id:g.id,deny:[P.ViewChannel]},{id:me.id,allow:[...allow,P.ManageChannels,P.ManageRoles]},
    ...[...new Set([v.role,...extra])].map(id=>({id,allow}))];
  for(const [key,type,name] of [['category',T.GuildCategory,'💎・VIP'],['chat',T.GuildText,'💎・chat-vip'],['voice',T.GuildVoice,'💎・Call VIP']]){
    if(!v[key]){
      const ch=await g.channels.create({name,type,parent:key==='category'?undefined:v.category,permissionOverwrites:overwrites,reason});
      v[key]=ch.id;
      await save();
    }else{
      const ch=await g.channels.fetch(v[key]);
      if(!ch||ch.type!==type||(key!=='category'&&ch.parentId!==v.category))throw Error('Confira a categoria VIP no Discord.');
      await ch.permissionOverwrites.set(overwrites,reason);
    }
  }
  v.extra=extra;
  await store.change(x=>{x.vip=v;audit(x,'vip','Permissões VIP aplicadas',actor);});
}
export async function changeVip(store,g,actor,id,days){
  if(!valid(id))throw Error('Informe o ID do Discord.');
  const {vip:v,config}=await store.read();
  if(!v?.role)throw Error('Crie a categoria VIP primeiro.');
  const remove=days===null;
  if(remove&&!Object.hasOwn(v.users,id))throw Error('VIP não encontrado.');
  const end=remove?null:expiry(days,v.users[id]);
  const member=await g.members.fetch({user:id,force:true}).catch(e=>{if(remove&&e.code===10007)return null;throw e;});
  if(member?.user.bot)throw Error('Escolha um membro.');
  const role=await g.roles.fetch(v.role,{force:true});
  if(!remove&&(!role?.editable||role.permissions.bitfield!==0n||[config.memberRole,config.staffRole,config.liveRole].includes(v.role)))throw Error('Mantenha o VIP abaixo do bot, sem permissões globais e separado dos cargos configurados.');
  const record=()=>store.change(x=>{
    if(remove)delete x.vip.users[id];else x.vip.users[id]=end;
    audit(x,'vip',id+(remove?' · removido':end?' · até '+new Date(end).toISOString():' · permanente'),actor);
  });
  if(remove){
    if(member&&role)await member.roles.remove(role,reason);
    await record();
  }else{
    await record();
    try{await member.roles.add(role,reason);}
    catch(e){await store.change(x=>{x.vip.users=v.users;audit(x,'vip','Falha ao conceder '+id,actor);});throw e;}
  }
}
export async function expire(store,g){
  const {vip}=await store.read();
  let changed=false;
  for(const [id,end] of Object.entries(vip?.users||{})){
    if(end&&end<=Date.now()){
      try{await changeVip(store,g,'bot',id,null);changed=true;}
      catch(e){console.error('Expiração VIP',id,e.code||e.message);}
    }
  }
  return changed;
}
export async function permissions(store,g,actor,{id,mode}){
  const {config,vip}=await store.read();
  const ch=valid(id)&&await g.channels.fetch(id);
  if(!ch||ch.type!==T.GuildText||[config.trapChannel,config.logChannel,vip?.chat].includes(id))throw Error('Escolha outro canal de texto.');
  if(!['read','chat'].includes(mode))throw Error('Modo inválido.');
  const me=await g.members.fetchMe();
  const targets=[...new Set([g.id,config.memberRole,vip?.role,...(vip?.extra||[])].filter(Boolean))];
  if(targets.includes(config.staffRole))throw Error('Separe o cargo da equipe.');
  const write=mode==='chat'?null:false;
  await ch.permissionOverwrites.edit(me,{SendMessages:true,ViewChannel:true},{reason});
  if(config.staffRole)await ch.permissionOverwrites.edit(config.staffRole,{SendMessages:true},{reason});
  for(const role of targets)await ch.permissionOverwrites.edit(role,{
    SendMessages:write,CreatePublicThreads:write,CreatePrivateThreads:write,SendMessagesInThreads:write
  },{reason});
  await store.change(x=>audit(x,'vip','Permissões #'+ch.name+' · '+mode,actor));
}
