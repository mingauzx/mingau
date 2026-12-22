import {exclusive,expire} from './vip.js';
import {Client, GatewayIntentBits, ChannelType, PermissionFlagsBits, Routes, SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags} from 'discord.js';
import {APP_ID,GUILD_ID,validateVod,channelKeys,roleKeys} from './config.js';
import {audit,submit,advance,finish} from './store.js';
import {welcomeCard,vodPanel,vodCard,queueCard,customCard,noMentions,escape,card,txt} from './components.js';
const {ManageGuild,ManageMessages,ModerateMembers,KickMembers,BanMembers}=PermissionFlagsBits;
export const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages]});
const app=process.env.DISCORD_CLIENT_ID||APP_ID, guildId=process.env.DISCORD_GUILD_ID||GUILD_ID;
export const guild=()=>client.guilds.fetch(guildId);
export function ready(){return client.isReady();}
export async function membership(id){return (await guild()).members.fetch({user:id,force:true});}
export const admin=m=>m.permissions.has(ManageGuild);
const staff=(m,c)=>admin(m)||m.permissions.has(ManageMessages)||(c.staffRole&&m.roles.cache.has(c.staffRole));
export async function channel(id,forum=false){
  if(!id)throw Error('Canal ainda não configurado.');
  const ch=await client.channels.fetch(id);
  if(!ch||ch.guildId!==guildId||!(forum?ch.type===ChannelType.GuildForum:[ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type)))throw Error('Tipo de canal inválido ou fora do servidor.');
  return ch;
}
export async function validateConfig(c){
  for(const key of channelKeys)if(c[key])await channel(c[key],key==='vodForum');
  const g=await guild();const roles=await g.roles.fetch();
  if(c.trapEnabled){
    const me=await g.members.fetchMe(),trap=await channel(c.trapChannel);
    if(!me.permissions.has(BanMembers)||!trap.permissionsFor(me)?.has(PermissionFlagsBits.ViewChannel))throw Error('O bot precisa ver a armadilha e ter permissão para banir membros.');
  }
  for(const key of roleKeys)if(c[key]&&(!roles.has(c[key])||c[key]===guildId))throw Error('Cargo inválido: '+key);
  if(c.memberRole){const role=roles.get(c.memberRole),me=await g.members.fetchMe();if(role.managed||role.position>=me.roles.highest.position||role.permissions.any(['Administrator','ManageGuild','ManageChannels','ManageRoles','ManageWebhooks','ManageMessages','ModerateMembers','BanMembers','KickMembers','MentionEveryone','ManageThreads','ManageNicknames','ManageEvents','ManageGuildExpressions','MuteMembers','DeafenMembers','MoveMembers'].map(k=>PermissionFlagsBits[k]))||c.memberRole===c.staffRole)throw Error('Cargo automático precisa ser um cargo comum abaixo do bot.');}
}
export async function send(id,payload,nonce){await channel(id);return client.rest.post(Routes.channelMessages(id),{body:{...payload,...(nonce?{nonce,enforce_nonce:true}:{})}});}
export async function edit(id,messageId,payload){await channel(id);return client.rest.patch(Routes.channelMessage(id,messageId),{body:payload});}
export async function log(store,type,detail,actor){const c=await store.change(s=>{audit(s,type,detail,actor);return s.config;});if(c.logChannel)await send(c.logChannel,card([txt('## '+escape(type)),txt(escape(detail)+'\n-# '+escape(actor))],c.accent)).catch(()=>{});}
let queueWork=Promise.resolve();
export function updateQueue(store){
  const job=queueWork.catch(()=>{}).then(async()=>{const s=await store.read(),id=s.config.queueChannel;if(!id)return;const old=s.queueMessage;let msg;
    if(old?.channel===id){try{msg=await edit(id,old.id,queueCard(s));}catch(e){if(e.code!==10008)throw e;}}
    if(!msg)msg=await send(id,queueCard(s));
    await store.change(x=>{x.queueMessage={channel:id,id:msg.id};});
  });queueWork=job;return job;
}
export async function publishPanel(store){const s=await store.read();const msg=await send(s.config.panelChannel,vodPanel(s.config));return msg.id;}
export async function publishCustom(store,input,actor){const payload=customCard(input);const msg=await send(input.channel,payload);await store.change(s=>{s.messages.unshift({id:msg.id,channel:input.channel,message:input,createdAt:new Date().toISOString()});s.messages=s.messages.slice(0,100);audit(s,'mensagem','Mensagem publicada',actor);});return msg.id;}
export async function updateCustom(store,id,input,actor){const s=await store.read();const old=s.messages.find(x=>x.id===id);if(!old)throw Error('Mensagem não encontrada.');if(input.channel!==old.channel)throw Error('Não é possível mover uma mensagem.');if((old.message.format==='classic')!==(input.format==='classic'))throw Error('Para trocar o formato, crie uma nova mensagem.');
  await edit(old.channel,id,customCard(input));await store.change(x=>{const m=x.messages.find(y=>y.id===id);if(m)m.message=input;audit(x,'mensagem','Mensagem atualizada',actor);});return id;}
async function postForum(store,v){
  try{
    const s=await store.read(), ch=await channel(s.config.vodForum,true);
    const body={name:('VOD #'+v.id+' · '+v.nick).slice(0,100),message:vodCard(v,s.config),auto_archive_duration:1440};
    // Required forum tags must be configured by the server admin; prefer a non-moderated tag.
    if(ch.flags?.has('RequireTag')){const tag=ch.availableTags.find(x=>!x.moderated);if(!tag)throw Error('Fórum exige uma tag pública.');body.applied_tags=[tag.id];}
    const thread=await client.rest.post(Routes.threads(ch.id),{body});
    await store.change(x=>{const a=x.vods.find(y=>y.id===v.id);if(a){a.threadId=thread.id;a.forumStatus='posted';}});
  }catch(e){await store.change(x=>{const a=x.vods.find(y=>y.id===v.id);if(a)a.forumStatus='error';audit(x,'erro','VOD #'+v.id+' salva, mas publicação no fórum falhou.');});}
}
export async function vodAction(store,action,id,actor){
  const v=await store.change(s=>action==='next'?advance(s,actor):finish(s,id,action==='finish'?'done':'cancelled',actor));
  const s=await store.read();let notified=true;
  if(action==='next'){try{const user=await client.users.fetch(v.user);await user.send({content:'Sua VOD #'+v.id+' chegou à vez! Acompanhe em https://twitch.tv/'+s.config.streamer,allowedMentions:{parse:[]}});}catch{notified=false;}
    if(v.threadId)await client.rest.post(Routes.channelMessages(v.threadId),{body:{content:'<@'+v.user+'> sua análise começou!',allowed_mentions:{parse:[],users:[v.user]}}}).catch(()=>{});
  }else if(action==='finish'&&s.config.completedChannel)await send(s.config.completedChannel,card([txt('## Análise concluída'),txt('VOD #'+v.id+' · '+escape(v.nick)+' — '+escape(v.rank))],s.config.accent)).catch(()=>{});
  if(action!=='next'&&v.threadId)await client.rest.post(Routes.channelMessages(v.threadId),{body:{content:action==='finish'?'✅ Análise concluída.':'Análise cancelada.',allowed_mentions:noMentions}}).catch(()=>{});
  await updateQueue(store).catch(()=>log(store,'erro','Falha ao atualizar mensagem da fila.',actor));return {...v,notified};
}
const modal=()=>new ModalBuilder().setCustomId('vod:form').setTitle('Enviar VOD').addComponents(
  ...[['nick','Nick do aluno',60],['rank','Elo atual',35],['match','Agente e mapa',100],['url','Link HTTPS da partida',600],['difficulty','Qual é sua maior dificuldade?',400]].map(([id,label,max])=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label.slice(0,45)).setStyle(id==='difficulty'?TextInputStyle.Paragraph:TextInputStyle.Short).setPlaceholder(id==='difficulty'?'Ex.: posicionamento, mira ou tomada de decisão.':'Preencha este campo').setRequired(true).setMaxLength(max)))
);
const vodCommand=new SlashCommandBuilder().setName('vod').setDescription('Sistema de análise').addSubcommand(x=>x.setName('enviar').setDescription('Enviar uma VOD')).addSubcommand(x=>x.setName('fila').setDescription('Consultar posição')).addSubcommand(x=>x.setName('painel').setDescription('Publicar painel de envio')).addSubcommand(x=>x.setName('proximo').setDescription('Chamar próxima VOD')).addSubcommand(x=>x.setName('concluir').setDescription('Concluir VOD em análise').addIntegerOption(o=>o.setName('id').setDescription('Número da VOD').setRequired(true).setMinValue(1))).addSubcommand(x=>x.setName('cancelar').setDescription('Cancelar uma VOD').addIntegerOption(o=>o.setName('id').setDescription('Número da VOD').setRequired(true).setMinValue(1)));
const modCommand=new SlashCommandBuilder().setName('mod').setDescription('Moderação da comunidade').setDefaultMemberPermissions(ModerateMembers);
for(const [name,desc] of [['avisar','Registrar advertência'],['timeout','Silenciar temporariamente'],['kick','Expulsar membro'],['ban','Banir membro']])modCommand.addSubcommand(sub=>{sub.setName(name).setDescription(desc).addUserOption(o=>o.setName('membro').setDescription('Membro').setRequired(true)).addStringOption(o=>o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(200));if(name==='timeout')sub.addIntegerOption(o=>o.setName('minutos').setDescription('Duração').setRequired(true).setMinValue(1).setMaxValue(40320));return sub;});
async function reply(i,text){const content=String(text).slice(0,1900);if(i.deferred||i.replied)await i.editReply({content,allowedMentions:{parse:[]}});else await i.reply({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});}
const messages=new Map();
export function startBot(store){
  client.once('clientReady',async()=>{const tick=()=>exclusive(async()=>{if(await expire(store,await guild()))await updateQueue(store);}).catch(e=>console.error('VIP',e.message));
    tick();setInterval(tick,60000).unref();
    console.log('Discord conectado: '+client.user.tag);try{await client.rest.put(Routes.applicationGuildCommands(app,guildId),{body:[vodCommand.toJSON(),modCommand.toJSON(),{name:'vip',description:'Consulte a validade do seu VIP'}]});console.log('Comandos /vod e /mod registrados.');await updateQueue(store);}catch(e){console.error('Falha ao registrar comandos/atualizar fila:',e.code||e.message);}});
  client.on('interactionCreate',async i=>{
    if(i.guildId!==guildId)return;
    try {
      if(i.isButton()&&i.customId==='vod:submit' || i.isChatInputCommand()&&i.commandName==='vod'&&i.options.getSubcommand()==='enviar')return await i.showModal(modal());
      const s=await store.read(), c=s.config;
      if(i.isChatInputCommand()&&i.commandName==='vip'){
        const end=s.vip?.users?.[i.user.id];
        return await reply(i,end===null?'VIP permanente.':end>Date.now()?'VIP até <t:'+Math.floor(end/1000)+':F>.':s.vip?.extra?.some(id=>i.member.roles.cache.has(id))?'Acesso à categoria VIP pelo seu cargo.':'Sem VIP ativo.');
      }
      if(i.isButton()&&i.customId==='vod:queue'||i.isChatInputCommand()&&i.commandName==='vod'&&i.options.getSubcommand()==='fila'){
        const waiting=s.vods.filter(v=>v.status==='waiting'), pos=waiting.findIndex(v=>v.user===i.user.id);return await reply(i,s.vods.some(v=>v.user===i.user.id&&v.status==='active')?'Sua VOD está em análise!':pos>=0?'Sua posição na fila: '+(pos+1)+' de '+waiting.length:'Você não tem VOD na fila. Aguardando: '+waiting.length);
      }
      if(i.isModalSubmit()&&i.customId==='vod:form'){
        await i.deferReply({flags:MessageFlags.Ephemeral});if(!c.vodForum)throw Error('O sistema de VOD ainda não está configurado.');
        const data=validateVod(Object.fromEntries(['nick','rank','match','url','difficulty'].map(k=>[k,i.fields.getTextInputValue(k)])));
        const v=await store.change(x=>submit(x,i.user.id,data));await postForum(store,v);await updateQueue(store).catch(()=>{});return await reply(i,'VOD #'+v.id+' recebida! Consulte sua posição no painel.');
      }
      if(i.isChatInputCommand()&&i.commandName==='vod'){
        await i.deferReply({flags:MessageFlags.Ephemeral});const m=await membership(i.user.id);if(!staff(m,c))throw Error('Comando exclusivo da staff.');
        const sub=i.options.getSubcommand();if(sub==='painel'){if(!admin(m))throw Error('Somente administradores podem publicar.');await publishPanel(store);return await reply(i,'Painel publicado.');}
        const v=await vodAction(store,sub==='proximo'?'next':sub==='concluir'?'finish':'cancel',i.options.getInteger('id'),i.user.id);return await reply(i,'VOD #'+v.id+' · '+v.nick+' — '+v.rank+(v.notified?'':' (DM indisponível)'));
      }
      if(i.isChatInputCommand()&&i.commandName==='mod'){
        await i.deferReply({flags:MessageFlags.Ephemeral});const actor=await membership(i.user.id),target=await membership(i.options.getUser('membro').id),sub=i.options.getSubcommand(),reason=i.options.getString('motivo'),perm=sub==='ban'?BanMembers:sub==='kick'?KickMembers:ModerateMembers;
        if(!actor.permissions.has(perm)||target.id===actor.id||target.id===target.guild.ownerId||actor.id!==target.guild.ownerId&&actor.roles.highest.comparePositionTo(target.roles.highest)<=0)throw Error('Sem permissão ou hierarquia para moderar esse membro.');
        if(sub==='timeout'){if(!target.moderatable)throw Error('O bot não pode moderar esse membro.');await target.timeout(i.options.getInteger('minutos')*60000,reason);}
        else if(sub==='kick'){if(!target.kickable)throw Error('O bot não pode expulsar esse membro.');await target.kick(reason);}
        else if(sub==='ban'){if(!target.bannable)throw Error('O bot não pode banir esse membro.');await target.ban({reason});}
        else await target.send({content:'Advertência na comunidade: '+reason,allowedMentions:{parse:[]}}).catch(()=>{});
        await log(store,'moderação',sub+' · '+target.user.tag+' ('+target.id+') · '+reason,actor.id);return await reply(i,'Ação registrada.');
      }
    }catch(e){console.error('Interação:',e.code||e.message);await reply(i,e.code?'Não foi possível executar. Confira permissões e configuração.':e.message).catch(()=>{});}
  });
  client.on('guildMemberAdd',async m=>{if(m.guild.id!==guildId||m.user.bot)return;try{const {config:c}=await store.read();if(c.memberRole){try{await validateConfig(c);await m.roles.add(c.memberRole,'Cargo automático');}catch{await log(store,'erro','Cargo automático recusado. Confira as permissões.',m.id);}}if(c.welcomeChannel)await send(c.welcomeChannel,welcomeCard(c,m.id,m.guild.memberCount,m.guild.name));}catch(e){await log(store,'erro','Boas-vindas: confira canal e permissões.',m.id).catch(()=>{});}});
  client.on('messageCreate',async m=>{if(m.guildId!==guildId||m.author.bot||!m.member)return;try{const {config:c}=await store.read();
    if(staff(m.member,c)||m.system||m.webhookId)return;
    if(c.trapEnabled && c.trapChannel===m.channelId){
      const detail='Armadilha · '+m.author.id+' · canal '+m.channelId+' · mensagem '+m.id;
      if(!m.member.bannable)return log(store,'erro','Sem permissão para banir · '+detail,'bot');
      try{await m.member.ban({reason:detail});}
      catch(e){await log(store,'erro','Falha ao banir · '+detail,'bot');return;}
      await m.delete().catch(()=>{});
      await log(store,'antispam','Banimento · '+detail,'bot');
      return;
    }
    if(!c.antiSpam)return;const now=Date.now(),arr=(messages.get(m.author.id)||[]).filter(t=>now-t<c.spamSeconds*1000);arr.push(now);messages.set(m.author.id,arr);if(arr.length>=c.spamLimit&&m.member.moderatable){messages.delete(m.author.id);await m.member.timeout(60000,'Antispam de frequência');await log(store,'antispam','Timeout de 1 minuto · '+m.author.id,'bot');}}catch(e){console.error('Antispam:',e.code||e.message);}});
  setInterval(()=>{const now=Date.now();for(const [key,times] of messages)if(now-times.at(-1)>60000)messages.delete(key);},60000).unref();
  client.on('error',e=>console.error('Discord:',e.code||e.message));
  return client.login(process.env.DISCORD_TOKEN);
}
