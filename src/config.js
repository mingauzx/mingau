export const APP_ID = '1584977367124811798';
export const GUILD_ID = '1584974815486415019';
export const defaults = {
  panelChannel: '', vodForum: '', queueChannel: '', completedChannel: '', liveChannel: '', welcomeChannel: '', logChannel: '',
  staffRole: '', memberRole: '', liveRole: '', streamer: 'mingauvlr', welcome: 'Salve, {member}! Bem-vindo à comunidade do Mingau. Já pode trocar ideia e enviar sua VOD.',
  twitchEnabled: false, trapChannel:"", trapEnabled:false, antiSpam: false, spamLimit: 8, spamSeconds: 10,
  panelTitle: 'Análise de gameplay', panelText: 'Envie sua VOD de Valorant para ser analisada ao vivo na twitch.tv/mingauvlr.',
  accent: '#808991', panelImage: '', welcomeBanner:true, welcomeImage:'', welcomeColor:'#969696', welcomeFooter:true
};
export const channelKeys = ['panelChannel','vodForum','queueChannel','completedChannel','liveChannel','welcomeChannel','logChannel','trapChannel'];
export const roleKeys = ['staffRole','memberRole','liveRole'];
export function settings(s) {
  const out = {};
  for (const k of [...channelKeys,...roleKeys]) { if (typeof s[k] !== 'string' || (s[k] && !/^\d{17,20}$/.test(s[k]))) throw Error('ID inválido: '+k); out[k]=s[k]; }
  for (const key of ['twitchEnabled','antiSpam','trapEnabled']) out[key] = s[key] === true;
  if(out.trapEnabled && (!out.trapChannel || channelKeys.some(k=>k!=='trapChannel' && out[k]===out.trapChannel))) throw Error('Escolha um canal exclusivo para a armadilha.');
  out.streamer = String(s.streamer || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{1,25}$/.test(out.streamer)) throw Error('Login Twitch inválido.');
  for (const [k,max] of [['welcome',1000],['panelTitle',100],['panelText',1800]]) { out[k]=String(s[k] || '').trim(); if (!out[k] || out[k].length>max) throw Error('Texto inválido: '+k); }
  out.accent = String(s.accent);
  if (!/^#[0-9a-f]{6}$/i.test(out.accent)) throw Error('Cor inválida.');
  out.welcomeBanner=s.welcomeBanner!==false;
  out.welcomeFooter=s.welcomeFooter!==false;
  out.welcomeColor=s.welcomeColor||defaults.welcomeColor;
  if(!/^#[0-9a-f]{6}$/i.test(out.welcomeColor))throw Error('Cor inválida.');
  out.welcomeImage=s.welcomeImage?httpsUrl(s.welcomeImage):'';
  out.panelImage = s.panelImage ? httpsUrl(s.panelImage) : '';
  for (const [key,min,max] of [['spamLimit',5,30],['spamSeconds',5,30]]) { out[key]=Number(s[key]); if(!Number.isInteger(out[key])||out[key]<min||out[key]>max) throw Error('Limite de antispam inválido.'); }
  return out;
}
export function httpsUrl(value) {
  if(typeof value !== 'string' || value.length>600) throw Error('URL inválida.');
  let u; try {u=new URL(value);} catch {throw Error('Informe um link HTTPS válido.');}
  if (u.protocol!=='https:' || u.username || u.password) throw Error('Informe um link HTTPS válido.');
  return u.href;
}
export function validateVod(x) {
  const out={};
  for(const [k,max] of [['nick',60],['rank',35],['match',100],['difficulty',400]]) {out[k]=String(x[k]||'').trim(); if(!out[k] || out[k].length>max || /[\u0000-\u001f]/.test(out[k])) throw Error('Campo inválido: '+k);}
  out.url=httpsUrl(x.url);
  const host=new URL(out.url).hostname;
  const allowed=['youtube.com','youtu.be','twitch.tv','drive.google.com','medal.tv','streamable.com','outplayed.tv','vimeo.com'];
  if(!allowed.some(h=>host===h||host.endsWith('.'+h))) throw Error('Use YouTube, Twitch, Google Drive, Medal, Streamable, Outplayed ou Vimeo.');
  return out;
}
export function requireEnv(name) {const v=process.env[name]; if(!v) throw new Error('Variável ausente: '+name); return v;}
