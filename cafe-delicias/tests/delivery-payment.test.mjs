import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';
import {FileStore} from '../lib/store.mjs';
import {overview} from '../lib/kitchen.mjs';
import {insights} from '../lib/insights.mjs';

async function setup(t){
 const dataDir=await mkdtemp(join(tmpdir(),'delivery-test-'));
 const store=new FileStore(dataDir);
 let calls=0;
 const app=await createApp({dataDir,store,quiet:true,adminPassword:'teste-delivery-123',paymentFetch:()=>{calls++;throw Error('Provider called')}});
 await store.update(s=>Object.assign(s.settings,{deliveryEnabled:true,deliveryFee:800,catalogExample:false,pickupAddress:'Rua de teste'}));
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{app.close();await rm(dataDir,{recursive:true,force:true});assert.equal(calls,0)});
 const base='http://127.0.0.1:'+app.address().port;
 let cookie='';
 const call=(path,body,admin=true)=>fetch(base+'/api/'+path,{method:body?'POST':'GET',
   headers:{'Content-Type':'application/json',Origin:base,'X-Shop-Request':'1',Cookie:admin?cookie:''},body:JSON.stringify(body)});
 cookie=(await call('login',{username:'admin',password:'teste-delivery-123'})).headers.get('set-cookie').split(';')[0];
 const order={customer:'Teste',name:'Pessoa Teste',email:'teste@example.test',phone:'85999999999',address:'Rua de Teste, 123',consent:'on',
   items:[{id:'brigadeiro',quantity:2}],key:randomUUID(),fulfillment:'delivery',method:'cash',expectedTotal:1700};
 return {store,order,call,submit:body=>call('checkout/delivery',body,false)};
}
test('entrega aceita PIX, dinheiro e cartões sem usar provedor e mantém o valor pendente',async t=>{
 const {submit,order,store,call}=await setup(t);
 for(const method of ['pix','cash','credit','debit']){
  const result=await submit({...order,method,key:randomUUID()});
  assert.equal(result.status,200);
  const {id,receiptToken,status}=await result.json();
  assert.equal(status,'delivery_pending');
  const {order:o}=await (await call('orders/'+id+'?key='+receiptToken)).json();
  assert.equal(o.total,1700);assert.equal(o.method,method);assert.equal(o.changeDue,0);
  assert.equal(o.customer,undefined);
  assert.equal((await call('admin/orders/'+id+'/sync',{})).status,409);
 }
 const state=await store.read();
 assert.equal(overview(state).ledger.length,0);
 assert.equal(insights(state).pending,4);
});
test('troco inclui frete, reserva e recebimento únicos mesmo com repetição',async t=>{
 const {submit,order,store,call}=await setup(t);
 order.cashTendered=5000;
 const [one,two]=await Promise.all([submit(order),submit(order)]);
 const {id}=await one.json();
 assert.equal((await two.json()).id,id);
 assert.equal((await submit({...order,cashTendered:6000})).status,409);
 let state=await store.read();
 assert.equal(state.orders[0].changeDue,3300);
 assert.equal(state.products[0].stock,28);
 const path='admin/orders/'+id;
 assert.match(await (await call(path+'/receipt')).text(),/Troco/);
 const confirm=admin=>call(path+'/delivery-payment',{status:'paid'},admin);
 assert.equal((await confirm(false)).status,401);
 assert.equal((await confirm(true)).status,200);
 assert.equal((await confirm(true)).status,200);
 assert.equal((await call(path+'/delivery-payment',{status:'cancelled'})).status,409);
 state=await store.read();
 assert.deepEqual(overview(state).ledger.map(i=>i.amount),[1700]);
 assert.equal(insights(state).revenue,1700);
 assert.equal(state.managementEvents.length,1);
});
test('bloqueia retirada, valores inválidos e entrega desabilitada; cancelamento devolve estoque uma vez',async t=>{
 const {submit,order,store,call}=await setup(t);
 for(const invalid of [{fulfillment:'pickup'},{method:'boleto'},{cashTendered:1699},{cashTendered:2000,method:'pix'},{expectedTotal:900},{consent:false}]){
  assert.ok((await submit({...order,...invalid})).status>=400);
 }
 await store.update(s=>{s.settings.deliveryEnabled=false});
 assert.equal((await submit(order)).status,400);
 await store.update(s=>{s.settings.deliveryEnabled=true});
 assert.equal((await store.read()).orders.length,0);
 const {id}=await (await submit(order)).json();
 const path='admin/orders/'+id+'/delivery-payment';
 for(let i=0;i<2;i++)assert.equal((await call(path,{status:'cancelled'})).status,200);
 assert.equal((await call(path,{status:'paid'})).status,409);
 const state=await store.read();
 assert.equal(state.products[0].stock,30);
 assert.equal(overview(state).ledger.length,0);
});