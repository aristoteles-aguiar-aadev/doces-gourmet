import {test} from 'node:test';
import assert from 'node:assert/strict';
import {change,overview} from '../lib/kitchen.mjs';
import {today} from '../lib/operations.mjs';
import {insights} from '../lib/insights.mjs';

function setup(){
 const s={orders:[],products:[{id:'p',name:'Bolo',price:2000,active:true}]};
 function add(action,body={}){
  const next=structuredClone(s);
  const result=change(next,{action,version:next.kitchen?.version||0,...body});
  Object.assign(s,next);
  return result;
 }
 const item=add('ingredient',{name:'Farinha',unit:'g',price:1000,qty:100000}).ingredients[0].id;
 const vendor=add('vendor',{name:'Moinho',contact:'teste'}).vendors[0].id;
 const buy=(code,qty,expires='2099-10-01')=>add('purchase',{item,vendor,price:1000,qty,unit:'kg',code,expires,paid:true});
 const recipe={product:'p',yieldCount:2,lines:[{id:item,qty:40000}],labor:200,energy:100,packaging:100,extra:0,rate:1000,margin:2000};
 add('recipe',recipe);
 const order={customer:'Cliente',contact:'Exemplo',qty:2,product:'p',price:2000,production:today(),due:today()};
 return {add,buy,order,item,recipe,s};
}
test('lotes por validade, reserva automática, custo histórico e baixa única',()=>{
 const {s,buy,order,add}=setup();
 buy('A',100);buy('B',20,'2098-01-01');
 const id=add('job',order).jobs[0].id;
 const start=()=>add('status',{id,status:'Em produção'});
 assert.equal(start().jobs[0].consumed[0].code,'B');
 assert.equal(start().inventory[0].onHand,80000);
 assert.equal(overview(s).jobs[0].cost,2000);
 assert.throws(()=>add('status',{id,status:'Pronta'}));
 add('checklist',{id,checked:true,packed:true,expires:today(),storage:'Refrigerado'});
 add('status',{id,status:'Pronta'});
 add('status',{id,status:'Entregue'});
 add('payment',{id,date:today()});
 assert.deepEqual(insights(s).margins,[['Bolo',2000]]);
});
test('faltas, perdas, cancelamento e capacidade liberada',()=>{
 const {s,buy,order,add,item}=setup();
 add('limits',{capacity:2,slotLimit:1});
 const lot=buy('A',50).lots[0].id;
 const id=add('job',order).jobs[0].id;
 assert.throws(()=>add('job',order));
 add('minimum',{item,minimum:1000});
 assert.equal(add('loss',{lot,qty:20000,reason:'Perda'}).inventory[0].buy,11000);
 assert.throws(()=>add('status',{id,status:'Em produção'}));
 assert.equal(overview(s).lots[0].left,30000);
 add('status',{id,status:'Cancelada'});
 assert.equal(overview(s).inventory[0].reserved,0);
 add('job',order);
});
test('entrega por faixa, sinal, saldo, tentativa e comprovante',()=>{
 const {add,buy,order,s}=setup();
 add('limits',{capacity:0,slotLimit:1});buy('A',100);
 const driver=add('driver',{name:'Pessoa',contact:'teste'}).drivers[0].id;
 const zone=add('zone',{name:'Centro',fee:800}).zones[0].id;
 const b={...order,mode:'delivery',zone,time:'13:15',address:'Rua de teste',deposit:1000};
 const id=add('job',b).jobs[0].id;
 assert.throws(()=>add('job',{...b,time:'13:55'}));
 assert.equal(add('payment',{id,date:today()}).ledger.reduce((n,r)=>n+r.amount,0),3800);
 add('status',{id,status:'Em produção'});
 add('checklist',{id,checked:true,packed:true,expires:today(),storage:'Geladeira'});
 add('status',{id,status:'Pronta'});
 add('assign',{id,driver});add('status',{id,status:'Em rota'});
 add('attempt',{id,note:'Ausente'});
 assert.throws(()=>add('status',{id,status:'Entregue'}));
 add('attempt',{id,success:true,note:'Recebido por cliente'});
 assert.equal(overview(s).jobs[0].status,'Entregue');
});
test('preço, unidade incompatível e validade anterior à produção',()=>{
 const {add,buy,recipe,s,order,item}=setup();
 assert.equal(overview(s).recipes[0].suggested,572);
 assert.throws(()=>add('recipe',{...recipe,rate:8000}));
 buy('A',100,'2090-01-01');
 assert.throws(()=>add('purchase',{item,vendor:s.kitchen.vendors[0].id,qty:100,price:300,unit:'L',code:'ZZ',expires:'2099-01-01'}));
 assert.equal(add('job',{...order,production:'2091-01-01',due:'2091-01-02'}).inventory[0].missing,40000);
});


import {proposal} from '../lib/kitchen.mjs';
test('aprovação única por link sem contato ou preço de custo',()=>{
 const {s,order,add}=setup();
 const q=add('quote',{...order,basis:'kg',count:250,unitPrice:4000,surcharge:1000,valid:today(),description:'Chocolate'}).quotes[0];
 assert.equal(q.total,11000);
 assert.throws(()=>proposal(s,'invalido'));
 const first=proposal(s,q.token,true);
 assert.equal(first.approved,true);
 assert.equal(first.contact,undefined);
 assert.equal(first.customer,undefined);
 assert.equal(first.cost,undefined);
 assert.equal(proposal(s,q.token,true).status,'Agendada');
 assert.equal(s.kitchen.jobs.length,1);
 assert.equal(overview(s).inventory[0].missing,40000);
});
test('proposta retirada ou sem capacidade não cria encomenda',()=>{
 const {s,order,add}=setup();
 const q=add('quote',{...order,basis:'unidade',count:100,unitPrice:2000,surcharge:0,valid:today(),description:'Festa'}).quotes[0];
 add('limits',{slotLimit:0,capacity:1});
 assert.throws(()=>proposal(s,q.token,true));
 add('withdrawQuote',{id:q.id});
 assert.throws(()=>proposal(s,q.token,true));
 assert.equal(s.kitchen.jobs.length,0);
});
test('PDV debita apenas produto pronto, respeita estoque e evita duplicação',()=>{
 const {s,buy,order,add}=setup();
 s.products[0].stock=3;
 buy('A',100);
 const b={...order,method:'Pix'};
 const after=add('counter',b);
 assert.equal(after.products[0].stock,1);
 assert.equal(after.inventory[0].onHand,100000);
 assert.equal(after.inventory[0].reserved,0);
 assert.equal(insights(s).revenue,4000);
 assert.throws(()=>add('counter',b));
 assert.throws(()=>add('payment',{id:after.jobs[0].id,date:null}));
});


test('edição em kg mantém lote, recalcula custo e aceita equivalência explícita',()=>{
 const {add,buy,item,s}=setup();
 buy('A',100);
 const edit={id:item,name:'Farinha fina',unit:'kg',quantityText:'1',price:2000};
 const saved=add('ingredient',edit);
 assert.equal(saved.ingredients[0].name,edit.name);
 assert.equal(saved.ingredients[0].measure.quantity,1);
 assert.equal(saved.ingredients[0].qty,100000);
 assert.equal(saved.recipes[0].lines[0].cost,800);
 assert.equal(saved.lots[0].price,1000);
 assert.throws(()=>add('ingredient',{...edit,unit:'un'}));
 const converted=add('ingredient',{...edit,unit:'un',quantityText:'2',equivalent:100000});
 assert.equal(converted.ingredients[0].measure.quantity,2);
 assert.equal(converted.ingredients[0].unit,'g');
 assert.equal(converted.inventory[0].onHand,100000);
 assert.equal(overview(s).recipes[0].lines[0].cost,800);
});
test('cadastro sem vínculos aceita correção de unidade, litros e retorno a ml',()=>{
 const s={orders:[],products:[]};
 const a={action:'ingredient',name:'Leite',unit:'un',qty:100,price:550};
 const id=change(s,{...a,version:0}).ingredients[0].id;
 const l=change(s,{...a,id,unit:'L',quantityText:'0.75',version:1}).ingredients[0];
 assert.deepEqual([l.unit,l.qty,l.measure.unit],['ml',75000,'L']);
 const ml=change(s,{...a,id,unit:'ml',quantityText:'750',version:2}).ingredients[0];
 assert.equal(ml.measure,null);
 assert.equal(ml.qty,75000);
 assert.throws(()=>change(s,{...a,id,unit:'kg',quantityText:'0.000001',version:3}));
});