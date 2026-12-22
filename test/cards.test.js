import test from 'node:test';
import assert from 'node:assert/strict';
import {EmbedBuilder,ContainerBuilder} from 'discord.js';
import {welcomeCard,customCard} from '../src/components.js';
import {defaults} from '../src/config.js';
test('Boas-vindas com banner, menção restrita e contador',()=>{
 process.env.PUBLIC_URL='https://example.org';
 const p=welcomeCard(defaults,'123',32,'Mingau');
 const data=new ContainerBuilder(p.components[0]).toJSON();
 assert.equal(data.components[0].items[0].media.url,'https://example.org/boas-vindas.jpg');
 assert.match(data.components.at(-1).content,/32 membros/);
 assert.deepEqual(p.allowed_mentions.users,['123']);
});
test('Embed clássico com links e miniatura',()=>{
 const p=customCard({format:'classic',title:'Olá',body:'Teste',author:'Mingau',footer:'Live',thumbnail:'https://example.org/a.jpg',links:[{label:'Live',url:'https://twitch.tv/mingauvlr'}]});
 assert.equal(new EmbedBuilder(p.embeds[0]).toJSON().footer.text,'Live');
 assert.equal(p.components[0].components[0].style,5);
 assert.equal(p.flags,undefined);
});
