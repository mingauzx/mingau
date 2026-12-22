const root=document.querySelector('#app'),toastEl=document.querySelector('#toast');
const h=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v===null||v===undefined||v===false)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='checked'||k==='disabled'||k==='selected')e[k]=v;else if(k==='value')e.value=v;else e.setAttribute(k,v===true?'':v);}for(const c of children.flat(Infinity))if(c!==null&&c!==undefined&&c!==false)e.append(c instanceof Node?c:document.createTextNode(String(c)));return e;};
const btn=(text,fn,cls='')=>h('button',{class:cls,type:'button',onclick:fn},text);
let state,view='overview',draft=null,editing=null;
let timer;function toast(text){toastEl.textContent=text;toastEl.className='show';clearTimeout(timer);timer=setTimeout(()=>toastEl.className='',4200);}
async function api(url,method='GET',body){const r=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Erro'),{status:r.status});return d;}
async function refresh(){state=await api('/api/state');}
async function run(fn,button){if(button)button.disabled=true;try{await fn();toast('Operação concluída.');}catch(e){toast(e.message);}finally{if(button)button.disabled=false;}}
const action=(label,url,body,cls='')=>btn(label,e=>run(async()=>{await api(url,'POST',body||{});await refresh();render();},e.currentTarget),cls);
const panel=(title,...items)=>h('section',{class:'panel stack'},title?h('h2',{},title):null,...items);
const empty=text=>h('div',{class:'empty'},text);
const tag=(text,good=false)=>h('span',{class:'tag'+(good?' good':'')},text);
const heading=(title,description,...controls)=>h('div',{class:'heading'},h('div',{},h('h1',{},title),h('p',{},description)),h('div',{class:'row'},controls));
const metric=(label,value,description)=>h('div',{class:'panel metric'},h('small',{},label),h('b',{},value),h('small',{},description));
const when=t=>t?new Date(t).toLocaleString('pt-BR'):'—';
const nameOf=id=>state.channels.find(x=>x.id===id)?.name||'Não configurado';
const login=(message='Acesse com sua conta Discord. Apenas administradores da comunidade podem abrir este painel.')=>root.replaceChildren(h('main',{class:'login'},h('div',{class:'brand-mark'},'M'),h('h1',{},"Mingau's Community"),h('p',{},message),h('a',{href:'/auth/discord'},'Entrar com Discord')));
const pages=[['overview','◫','Visão geral'],['vod','▶','Análises de VOD'],['messages','▤','Embeds e V2'],['twitch','◉','Twitch'],['obs','▣','Overlay OBS'],['vip','♢','VIP e permissões'],['moderation','◇','Moderação'],['settings','⚙','Configurações']];
function render(){
  const nav=h('nav',{class:'nav'},pages.map(([id,icon,label])=>btn(h('span',{class:'row'},h('span',{class:'nav-icon','aria-hidden':'true'},icon),h('span',{class:'nav-label'},label)),()=>{view=id;render();},view===id?'active':'')));
  const side=h('aside',{class:'sidebar'},h('div',{class:'brand'},h('div',{class:'brand-mark'},'M'),h('div',{},"Mingau",h('small',{},'Control Center'))),nav,h('div',{class:'sidebar-bottom'},h('div',{class:'status'},h('span',{class:'dot '+(state.botReady?'on':'')}),'Bot '+(state.botReady?'online':'offline')),btn(h('span',{},'↪ ',h('span',{class:'logout-label'},'Sair')),()=>run(async()=>{await api('/api/logout','POST',{});state=null;login();}),'subtle')));
  const main=h('main',{class:'main'},h('header',{class:'top'},h('div',{},h('div',{class:'eyebrow'},'Servidor conectado'),h('h2',{},state.guild.name)),h('div',{class:'row'},btn('Atualizar',e=>run(async()=>{await refresh();render();},e.currentTarget),'subtle'),h('span',{class:'avatar'},state.user.name.slice(0,1).toUpperCase()),h('span',{},state.user.name))));
  main.append(({overview,vod,messages,twitch,obs,vip,moderation,settings:settingsView})[view]());root.replaceChildren(h('div',{class:'layout'},side,main));
}
function overview(){const active=state.vods.find(v=>v.status==='active'),waiting=state.vods.filter(v=>v.status==='waiting'),done=state.vods.filter(v=>v.status==='done');
  return h('div',{},heading('Visão geral','Gerencie sua comunidade e os sistemas da live.'),h('div',{class:'grid'},metric('Membros',state.guild.members,'No Discord'),metric('VODs na fila',waiting.length,'Aguardando análise'),metric('Análises concluídas',done.length,'Histórico recente')),h('div',{class:'two section'},panel('Análise em andamento',active?h('div',{class:'stack'},h('h2',{},active.nick),h('p',{},active.rank+' · '+active.match),h('a',{href:active.url,target:'_blank',rel:'noopener noreferrer'},'Abrir VOD')):empty('Nenhum aluno em análise.'),btn('Abrir fila',()=>{view='vod';render();},'primary')),panel('Twitch',tag(state.twitch.active?'Ao vivo':state.config.twitchEnabled?'Monitorando':'Desativada',!!state.twitch.active),h('p',{},state.config.streamer),h('p',{},'Última consulta: '+when(state.twitch.lastCheck)),btn('Configurar Twitch',()=>{view='twitch';render();}))),h('div',{class:'section'},panel('Atividade recente',logs(state.logs.slice(0,6)))));
}
function logs(list){return list.length?h('div',{},list.map(l=>h('div',{class:'log'},h('div',{class:'row spread'},h('b',{},l.type),h('time',{},when(l.at))),h('p',{},l.detail)))):empty('Nenhuma atividade registrada.');}
function vod(){const status={waiting:'Na fila',active:'Em análise',done:'Concluída',cancelled:'Cancelada'};const list=[...state.vods].sort((a,b)=>['active','waiting','done','cancelled'].indexOf(a.status)-['active','waiting','done','cancelled'].indexOf(b.status));
  return h('div',{},heading('Análises de VOD','Gerencie os alunos e atualize a tela do OBS automaticamente.',action('Publicar painel','/api/vod/panel',{},'subtle'),action('Atualizar fila no Discord','/api/vod/queue',{},'subtle'),action('Chamar próximo','/api/vod/action',{action:'next'},'primary')),panel('Fila e histórico',h('p',{},'Painel: '+nameOf(state.config.panelChannel)+' · Fórum: '+nameOf(state.config.vodForum)),list.length?h('div',{class:'table-wrap'},h('table',{},h('thead',{},h('tr',{},['#','Aluno','Elo','Partida','Status','Ações'].map(x=>h('th',{},x)))),h('tbody',{},list.map(v=>h('tr',{},h('td',{},v.id),h('td',{},h('b',{},v.nick),h('p',{},v.difficulty)),h('td',{},v.rank),h('td',{},v.match,h('div',{},h('a',{class:'small-link',href:v.url,target:'_blank',rel:'noopener noreferrer'},'Abrir VOD')),v.forumStatus!=='posted'?h('p',{},'Fórum: '+v.forumStatus):null),h('td',{},tag(status[v.status],v.status==='active'||v.status==='done')),h('td',{},h('div',{class:'row'},v.status==='active'?action('Concluir','/api/vod/action',{action:'finish',id:v.id},'tiny primary'):null,['active','waiting'].includes(v.status)?btn('Cancelar',e=>{if(confirm('Cancelar a VOD #'+v.id+'?'))run(async()=>{await api('/api/vod/action','POST',{action:'cancel',id:v.id});await refresh();render();},e.currentTarget);},'tiny danger'):null))))))):empty('Assim que alguém enviar uma VOD, ela aparecerá aqui.')));
}
function input(label,value,onchange,opts={}){const field=h(opts.multiline?'textarea':'input',{type:opts.type||'text',value:opts.multiline?undefined:value,placeholder:opts.placeholder||'',oninput:e=>onchange(e.target.value),maxlength:opts.max||undefined,min:opts.min,max:opts.max});if(opts.multiline)field.value=value||'';return h('label',{class:'field '+(opts.full?'full':'')},h('span',{},label),field,opts.help?h('small',{},opts.help):null);}
function select(label,value,items,onchange){const s=h('select',{onchange:e=>onchange(e.target.value)},h('option',{value:''},'Selecionar…'),items.map(x=>h('option',{value:x.id},x.name)));s.value=value||'';return h('label',{class:'field'},h('span',{},label),s);}
function check(label,value,onchange){return h('label',{class:'switch'},h('input',{type:'checkbox',checked:value,onchange:e=>onchange(e.target.checked)}),label);}
function configSave(c){return btn('Salvar configurações',e=>run(async()=>{if(c.trapEnabled&&(!state.config.trapEnabled||state.config.trapChannel!==c.trapChannel)&&!confirm('Ativar banimento imediato em #'+(state.channels.find(x=>x.id===c.trapChannel)?.name||'canal não selecionado')+'?'))return;await api('/api/config','POST',c);await refresh();render();},e.currentTarget),'primary');}
function channelField(c,k,label,forum=false){return select(label,c[k],state.channels.filter(x=>x.forum===forum),v=>c[k]=v);}
function roleField(c,k,label){return select(label,c[k],state.roles,v=>c[k]=v);}
function settingsView(){const c={...state.config};return h('div',{class:'stack'},heading('Configurações','Personalize os canais e cargos do seu servidor.',configSave(c)),
  panel('Análises e notificações',h('div',{class:'form-grid'},channelField(c,'panelChannel','Canal do painel de envio'),channelField(c,'vodForum','Fórum de VODs',true),channelField(c,'queueChannel','Canal da fila'),channelField(c,'completedChannel','Canal de concluídas'),channelField(c,'logChannel','Registros administrativos'),roleField(c,'staffRole','Cargo de staff'))),
  panel('Aparência do painel de VOD',h('div',{class:'form-grid'},input('Título',c.panelTitle,v=>c.panelTitle=v),input('Cor de destaque',c.accent,v=>c.accent=v,{type:'color'}),input('Texto',c.panelText,v=>c.panelText=v,{multiline:true,full:true}),input('URL da imagem (opcional)',c.panelImage,v=>c.panelImage=v,{full:true}))),
  welcomeEditor(c));}
function welcomeEditor(c){
  const preview=h('div',{class:'discord-card'});
  function draw(){
    preview.style.borderLeftColor=c.welcomeColor;
    const body=c.welcome.replaceAll('{member}',()=> '@'+state.user.name)
      .replaceAll('{count}',String(state.guild.members)).replaceAll('{server}',()=>state.guild.name);
    const banner=!c.welcomeImage?'/boas-vindas.jpg':/^https:\/\//i.test(c.welcomeImage)?c.welcomeImage:'';
    preview.replaceChildren(c.welcomeBanner?(banner?h('img',{src:banner,alt:'Boas-vindas'}):'Use uma imagem HTTPS'):h('h3',{},'Boas-vindas'),h('p',{},body));
    if(c.welcomeFooter)preview.append(h('div',{class:'divider'}),h('small',{class:'muted'},state.guild.name+' · '+state.guild.members+' membros'));
  }
  draw();
  const change=k=>v=>{c[k]=v;draw();};
  return panel('Boas-vindas',h('div',{class:'two'},h('div',{class:'stack'},
    channelField(c,'welcomeChannel','Canal de boas-vindas'),roleField(c,'memberRole','Cargo automático comum'),
    input('Mensagem',c.welcome,change('welcome'),{multiline:true,max:1000,help:'{member} menciona o membro, {server} mostra o servidor e {count} mostra o total.'}),
    check('Mostrar banner',c.welcomeBanner,change('welcomeBanner')),
    input('Imagem personalizada',c.welcomeImage,change('welcomeImage'),{placeholder:'Deixe vazio para usar o mangá'}),
    input('Cor lateral',c.welcomeColor,change('welcomeColor'),{type:'color'}),
    check('Mostrar servidor e total de membros',c.welcomeFooter,change('welcomeFooter')),configSave(c)),
    h('div',{},h('h3',{},'Prévia de boas-vindas'),h('div',{class:'preview section'},preview))));
}
function twitch(){const c={...state.config};return h('div',{class:'stack'},heading('Twitch','Anúncios automáticos da sua transmissão.',configSave(c)),!state.twitchConfigured?h('div',{class:'notice'},'As credenciais da Twitch ainda não foram configuradas no Railway.'):null,state.lastError?h('div',{class:'notice'},state.lastError):null,panel('Integração',check('Ativar anúncios automáticos',c.twitchEnabled,v=>c.twitchEnabled=v),h('div',{class:'form-grid'},input('Canal Twitch',c.streamer,v=>c.streamer=v),channelField(c,'liveChannel','Canal de anúncios'),roleField(c,'liveRole','Cargo a mencionar (opcional)')),h('p',{},'Verificação a cada minuto; duas consultas offline antes de encerrar a mensagem.')),panel('Status',tag(state.twitch.active?'Ao vivo':'Offline',!!state.twitch.active),h('p',{},'Última consulta: '+when(state.twitch.lastCheck)),state.twitch.active?.warned?h('div',{class:'notice'},'Envio anterior incerto. Confira o canal; o bot não repetirá esse anúncio para evitar duplicação.'):null,state.twitch.active?h('div',{class:'stack'},h('div',{class:'live-title'},state.twitch.active.stream.title),h('p',{},state.twitch.active.stream.game_name),h('a',{href:'https://twitch.tv/'+state.config.streamer,target:'_blank',rel:'noopener noreferrer'},'Abrir Twitch')):null));}
function obs(){return h('div',{class:'stack'},heading('Overlay OBS','Use duas fontes de navegador na cena de análise.'),...['nick','rank'].map((k,i)=>panel(i?'Elo do aluno':'Nick do aluno',h('p',{},'URL privada da fonte — não compartilhe.'),h('div',{class:'code'},state.obs[k]),btn('Copiar URL',()=>run(()=>navigator.clipboard.writeText(state.obs[k])),'primary'))),panel('Como configurar',h('ol',{},['No OBS, adicione uma fonte Navegador para cada campo.','Cole a URL correspondente e defina largura de 600 e altura de 70.','Posicione por cima dos espaços ALUNO e ELO ATUAL da sua arte.','Chame o próximo aluno na fila. O texto será atualizado em até 3 segundos.'].map(x=>h('li',{},x)))));}
function moderation(){const c={...state.config};return h('div',{class:'stack'},heading('Moderação','Controles de antispam e registros administrativos.',configSave(c)),panel('Canal armadilha',channelField(c,'trapChannel','Canal exclusivo'),check('Banir na primeira mensagem',c.trapEnabled,v=>c.trapEnabled=v),h('p',{},'Publique o aviso antes de ativar. Qualquer mensagem de um membro comum gera banimento imediato, inclusive por engano. Staff e bots são isentos.')),panel('Antispam por frequência',check('Ativar timeout automático de 1 minuto',c.antiSpam,v=>c.antiSpam=v),h('div',{class:'form-grid'},input('Quantidade de mensagens',c.spamLimit,v=>c.spamLimit=v,{type:'number',min:5,max:30}),input('Intervalo (segundos)',c.spamSeconds,v=>c.spamSeconds=v,{type:'number',min:5,max:30})),h('p',{},'Staff é isenta. O sistema não lê conteúdo das mensagens. Requer permissão Moderar Membros.')),panel('Comandos Discord',h('p',{},'/mod avisar · /mod timeout · /mod kick · /mod ban')),panel('Registros',logs(state.logs.filter(x=>['moderação','antispam','erro'].includes(x.type)))));}
function bannerPicker(){
  const banners={regras:'Regras',redes:'Redes sociais',analise:'Análise',duo:'Procurando duo',clipes:'Clipes',sugestoes:'Sugestões',avisos:'Avisos',vip:'VIP'};
  const url=k=>location.origin+'/banners/'+k+'.jpg';
  const current=Object.keys(banners).find(k=>draft.image===url(k));
  const menu=h('select',{onchange:e=>{
    const key=e.target.value;
    if(!key)return;
    draft.image=key==='none'?'':url(key);
    render();
  }},h('option',{value:''},'Escolher um banner…'),
    Object.entries(banners).map(([k,label])=>h('option',{value:k},label)),
    h('option',{value:'none'},'Remover imagem'));
  menu.value=current||'';
  return h('label',{class:'field'},h('span',{},'Banners da comunidade'),menu);
}
function messages(){if(!draft)draft={channel:'',title:'',body:'',accent:'#808991',image:'',links:[]};const classic=draft.format==='classic';const preview=h('div',{class:'discord-card'});function updatePreview(){preview.style.borderLeftColor=draft.accent;preview.replaceChildren(...[classic&&draft.author?h('small',{},draft.author):null,classic&&/^https:\/\//.test(draft.thumbnail)?h('img',{src:draft.thumbnail,style:'width:64px;height:64px;object-fit:cover;justify-self:end',alt:'Miniatura'}):null,h('h3',{},draft.title||'Título da mensagem'),h('p',{},draft.body||'Seu texto aparecerá aqui.'),draft.image&&/^https:\/\//.test(draft.image)?h('img',{src:draft.image,alt:'Imagem da mensagem'}):null,classic&&draft.footer?h('small',{class:'muted'},draft.footer):null,draft.links.length?h('div',{class:'divider'}):null,h('div',{class:'row'},draft.links.map(b=>h('span',{class:'preview-link'},b.label||'Botão')))].filter(Boolean));}updatePreview();
  function field(k,label,opts={}){return input(label,draft[k],v=>{draft[k]=v;updatePreview();},opts);}
  const editForm=panel(editing?'Editar mensagem':'Criar mensagem',editing?tag(classic?'Embed clássico':'Components V2'):h('div',{class:'row'},['classic','v2'].map(k=>btn(k==='classic'?'Embed clássico':'Components V2',()=>{draft.format=k;render();},(classic===(k==='classic'))?'primary':'subtle'))),
  classic?[field('author','Autor',{max:256}),field('thumbnail','URL da miniatura'),field('url','Link do título'),field('footer','Rodapé',{max:1000})]:null,
  select('Canal de destino',draft.channel,state.channels.filter(x=>!x.forum),v=>draft.channel=v),field('title','Título',{max:100}),field('body','Texto (Markdown do Discord)',{multiline:true,max:3000}),field('accent','Cor destaque',{type:'color'}),bannerPicker(),field('image','URL da imagem (opcional)'),h('div',{class:'row spread'},h('h3',{},'Botões de link'),btn('+ Botão',()=>{if(draft.links.length>=5)return toast('Máximo de 5 botões.');draft.links.push({label:'',url:''});render();},'tiny')),draft.links.map((b,i)=>h('div',{class:'link-row'},h('input',{value:b.label,placeholder:'Nome',maxlength:80,oninput:e=>{b.label=e.target.value;updatePreview();}}),h('input',{value:b.url,placeholder:'https://',oninput:e=>b.url=e.target.value}),btn('Remover',()=>{draft.links.splice(i,1);render();},'tiny danger'))),h('div',{class:'row'},btn(editing?'Salvar edição':'Publicar no Discord',e=>run(async()=>{if(!draft.channel)throw Error('Escolha um canal.');if(!confirm('Publicar a mensagem no Discord?'))throw Error('Publicação cancelada.');await api(editing?'/api/messages/'+editing:'/api/messages',editing?'PUT':'POST',draft);draft=null;editing=null;await refresh();render();},e.currentTarget),'primary'),btn('Novo',()=>{editing=null;draft=null;render();})));
  return h('div',{class:'stack'},heading('Embeds e V2','Crie e edite mensagens com containers, separadores, imagens e botões.'),h('div',{class:'two'},editForm,panel('Prévia do layout',h('p',{},'O Markdown será formatado pelo Discord na publicação.'),h('div',{class:'preview'},preview))),panel('Mensagens publicadas',state.messages.length?state.messages.map(m=>h('div',{class:'row spread log'},h('div',{},h('b',{},m.message.title),h('p',{},'#'+nameOf(m.channel)+' · '+when(m.createdAt))),h('div',{class:'row'},h('a',{class:'small-link',href:'https://discord.com/channels/'+state.guild.id+'/'+m.channel+'/'+m.id,target:'_blank',rel:'noopener noreferrer'},'Abrir'),btn('Duplicar',()=>{editing=null;draft=structuredClone(m.message);render();},'tiny'),btn('Editar',()=>{editing=m.id;draft=structuredClone(m.message);render();},'tiny')))):empty('Nenhuma mensagem publicada.')));
}
try{await refresh();render();}catch(e){login(e.status===401?undefined:e.message);}

function vip(){
  const v=state.vip||{users:{}},extra=new Set(v.extra||[]);
  let id='',days='30',channel='',mode='read';
  function apply(button,body,question){
    if(!confirm(question))return;
    run(async()=>{await api('/api/vip','POST',body);await refresh();render();},button);
  }
  const roles=state.roles.filter(r=>![v.role,state.config.memberRole].includes(r.id));
  return h('div',{class:'stack'},heading('VIP e permissões','O cargo VIP dá prioridade na fila de VOD. O comando /vip mostra a validade.'),
    panel('💎・VIP',h('p',{},'Categoria privada com chat e call. O bot cria um cargo exclusivo. Administradores mantêm acesso. Selecione até três cargos adicionais para entrar, sem prioridade de VOD.'),
      h('div',{class:'form-grid'},roles.map(r=>check(r.name,extra.has(r.id),on=>on?extra.add(r.id):extra.delete(r.id)))),
      btn(v.role?'Atualizar acessos':'Criar categoria privada',e=>apply(e.currentTarget,{action:'setup',extra:[...extra]},
        'Criar ou substituir as permissões da categoria e dos dois canais do bot? Acesso para VIP, bot, administradores e '+(roles.filter(r=>extra.has(r.id)).map(r=>r.name).join(', ')||'nenhum cargo extra')+'.'),'primary')),
    v.role?panel('Conceder ou renovar',h('p',{},'Para resgates da Twitch, confira o pedido e o ID antes de liberar. Dias extras somam ao prazo atual. Use 0 para permanente.'),
      h('div',{class:'two'},input('ID do membro no Discord',id,x=>id=x.trim()),input('Dias',days,x=>days=x,{type:'number',min:0,max:365})),
      btn('Conceder VIP',e=>apply(e.currentTarget,{action:'grant',id,days:days===''?-1:Number(days)},'Conceder VIP a '+id+' por '+(days==='0'?'tempo indeterminado':days+' dias')+'?'),'primary'),
      ...Object.entries(v.users).map(([uid,end])=>h('div',{class:'row spread'},uid+' · '+(end?when(new Date(end).toISOString()):'Permanente'),btn('Remover',e=>apply(e.currentTarget,{action:'remove',id:uid},'Remover VIP de '+uid+'?'))))):null,
    panel('Permissões por canal',h('p',{},'Ajusta mensagens e tópicos para @everyone, membro, VIP e cargos extras. Preserva visibilidade e libera escrita para bot e equipe configurada. Outras exceções podem permitir escrita.'),
      select('Canal de texto','',state.channels.filter(x=>!x.forum&&![v.chat,state.config.logChannel,state.config.trapChannel].includes(x.id)),x=>channel=x),
      select('Permissão',mode,[{id:'read',name:'Somente leitura e botões'},{id:'chat',name:'Herdar escrita dos cargos'}],x=>mode=x),
      btn('Revisar e aplicar',e=>apply(e.currentTarget,{action:'permissions',id:channel,mode},'Alterar #'+state.channels.find(x=>x.id===channel)?.name+' para '+(mode==='read'?'somente leitura':'escrita herdada')+'? Isso pode dessincronizar a categoria.'))),
    panel('Histórico',logs(state.logs.filter(x=>x.type==='vip'))));
}
