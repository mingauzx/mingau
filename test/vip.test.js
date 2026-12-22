import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,submit,advance,prioritize} from '../src/store.js';
import {expiry,changeVip,expire} from '../src/vip.js';
test('VIP respeita ordem por grupo e ignora prazo vencido',()=>{
 const s=initialState();
 for(const u of ['a','b','c','d'])submit(s,u,{});
 s.vip={users:{b:Date.now()-1,c:null,d:Date.now()+60000}};
 assert.deepEqual(prioritize(s).vods.map(x=>x.user),['c','d','a','b']);
 assert.equal(advance(s,'bot').user,'c');
 assert.throws(()=>advance(s,'bot'));
});
test('renovação acumula, zero permanente',()=>{
 assert.equal(expiry(30,100,50),2592000100);
 assert.equal(expiry(0),null);
 assert.throws(()=>expiry(-1));
});
test('concessão, remoção automática e falha do Discord',async()=>{
 const s=initialState(),id='123456789012345678',role={id:'vip',editable:true,permissions:{bitfield:0n}};
 s.vip={role:role.id,users:{}};
 const store={read:async()=>structuredClone(s),change:async fn=>fn(s)};
 let active=false;
 const member={user:{bot:false},roles:{add:async()=>active=true,remove:async()=>active=false}};
 const g={members:{fetch:async()=>member},roles:{fetch:async()=>role}};
 await changeVip(store,g,'admin',id,30);
 assert.ok(active);
 s.vip.users[id]=1;
 await expire(store,g);
 assert.equal(active,false);
 assert.equal(s.vip.users[id],undefined);
 member.roles.add=async()=>{throw Error('denied')};
 await assert.rejects(changeVip(store,g,'admin',id,30));
 assert.equal(s.vip.users[id],undefined);
});
