import {httpsUrl} from './config.js';
export const V2=32768;
export const txt=content=>({type:10,content:String(content).slice(0,4000)});
export const sep=()=>({type:14,divider:true,spacing:1});
export const img=url=>({type:12,items:[{media:{url:httpsUrl(url)}}]});
export const row=(...components)=>({type:1,components});
export const button=(label,custom_id,style=2)=>({type:2,style,label,custom_id});
export const link=(label,url)=>({type:2,style:5,label,url:httpsUrl(url)});
export const noMentions={parse:[],users:[],roles:[],replied_user:false};
export const escape=s=>String(s).replace(/[\\`*_~|>\[\]()#]/g,'\\$&').replace(/@/g,'@\u200b');
export function card(parts,accent='#808991',mentions=noMentions){return {flags:V2,components:[{type:17,accent_color:parseInt(accent.slice(1),16),components:parts}],allowed_mentions:mentions};}
export function vodPanel(c){return card([txt('# '+c.panelTitle),txt(c.panelText),...(c.panelImage?[img(c.panelImage)]:[]),sep(),txt('Envie uma partida completa. Ao enviar, você autoriza a exibição da gameplay na live. Evite dados pessoais ou conversas privadas.'),row(button('Enviar VOD','vod:submit',1),button('Consultar fila','vod:queue'))],c.accent);}
export function vodCard(v,c){return card([txt('## VOD #'+v.id+' · '+escape(v.nick)),txt('**Elo:** '+escape(v.rank)+'\n**Agente / mapa:** '+escape(v.match)+'\n**Dificuldade:** '+escape(v.difficulty)+'\n**Enviado por:** <@'+v.user+'>'),sep(),row(link('Abrir VOD',v.url))],c.accent);}
export function queueCard(s){const active=s.vods.find(v=>v.status==='active'), waiting=s.vods.filter(v=>v.status==='waiting');return card([txt('## Fila de análises'),txt(active?'**Em análise:** #'+active.id+' · '+escape(active.nick)+' — '+escape(active.rank):'Nenhuma análise em andamento.'),sep(),txt(waiting.length?waiting.slice(0,20).map((v,i)=>(i+1)+'. #'+v.id+' · '+escape(v.nick)+' — '+escape(v.rank)).join('\n')+(waiting.length>20?'\n+'+(waiting.length-20)+' na fila':''):'A fila está vazia.'),row(button('Enviar VOD','vod:submit',1),button('Minha posição','vod:queue'))],s.config.accent);}
export function customCard(input) {
  const title=String(input.title||'').trim(), body=String(input.body||'').trim(), accent=String(input.accent||'#808991');
  if(!title||title.length>100||!body||body.length>3000||!/^#[0-9a-f]{6}$/i.test(accent))throw Error('Preencha título, texto e cor válidos.');
  if(!Array.isArray(input.links)||input.links.length>5)throw Error('Máximo de 5 botões.');
  const buttons=input.links.map(b=>{const label=String(b.label||'').trim();if(!label||label.length>80)throw Error('Nome de botão inválido.');return link(label,b.url);});
  if(input.format==='classic'){
    const embed={title,description:body,color:parseInt(accent.slice(1),16)};
    const author=String(input.author||'').trim(),footer=String(input.footer||'').trim();
    if(author.length>256||footer.length>1000)throw Error('Autor ou rodapé muito longo.');
    if(author)embed.author={name:author};
    if(footer)embed.footer={text:footer};
    if(input.thumbnail)embed.thumbnail={url:httpsUrl(input.thumbnail)};
    if(input.image)embed.image={url:httpsUrl(input.image)};
    if(input.url)embed.url=httpsUrl(input.url);
    return {embeds:[embed],components:buttons.length?[row(...buttons)]:[],allowed_mentions:noMentions};
  }
  return card([txt('# '+title),txt(body),...(input.image?[sep(),img(input.image)]:[]),...(buttons.length?[sep(),row(...buttons)]:[])],accent);
}
export function liveCard(stream,c,offline=false,mention=false){
  const role=mention&&c.liveRole?c.liveRole:null, mentionText=role?[txt('<@&'+role+'>')]:[];
  return card([...mentionText,txt(offline?'## Transmissão encerrada':'## Mingau está ao vivo!'),txt('**'+escape(stream.title||'Live de Valorant')+'**\n'+escape(stream.game_name||'Valorant')+'\n\n-# Stream '+stream.id),...(offline?[]:[img(stream.thumbnail_url.replace('{width}','1280').replace('{height}','720')+'?v='+Date.now())]),sep(),row(link(offline?'Abrir canal':'Assistir agora','https://twitch.tv/'+stream.login))],offline?'#60656b':'#9146ff',role?{parse:[],roles:[role],users:[]}:noMentions);
}

export function welcomeCard(c, memberId, count, server){
  const banner=c.welcomeImage || new URL('/boas-vindas.jpg',process.env.PUBLIC_URL).href;
  const body=c.welcome.replaceAll('{member}','<@'+memberId+'>')
    .replaceAll('{count}',String(count)).replaceAll('{server}',()=>escape(server));
  const parts=c.welcomeBanner===false?[txt('## Boas-vindas')]:[img(banner)];
  parts.push(txt(body));
  if(c.welcomeFooter!==false)parts.push(sep(),txt('-# '+escape(server)+'  ·  '+count+' membros'));
  return card(parts,c.welcomeColor||'#969696',{parse:[],users:[memberId],roles:[]});
}
