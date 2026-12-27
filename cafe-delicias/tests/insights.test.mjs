import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
import {insights,recordEvent} from '../lib/insights.mjs';
import {resolveWorkspace} from '../lib/deployment.mjs';

test('seis meses no fuso de Brasília, sem somar pendências ou estornos às vendas',()=>{
 const sale={id:'exemplo',total:1200,createdAt:'2026-01-01T02:30:00Z',items:[{name:'Torta',quantity:2}]};
 const state={products:[],orders:['paid','refunded','pending'].map(status=>({...sale,status}))};
 const empty=insights(structuredClone(state),'2026-01');
 assert.equal(empty.ticket,0);
 assert.equal(empty.chart.at(-2).amount,1200);
 state.kitchen={jobs:[{product:'Torta',qty:3,received:'2025-12-30',total:2100,status:'Agendada',due:'2025-12-31',production:'2025-12-30'}],recipes:[],entries:[{amount:-300,date:'2025-12-20'}]};
 const d=insights(state,'2025-12',new Date('2026-01-01T10:00Z'));
 assert.deepEqual([d.count,d.ticket,d.revenue,d.balance,d.late,d.pending],[2,1650,3300,3000,1,1]);
 assert.deepEqual(d.ranking,[['Torta',5]]);
 assert.throws(()=>insights(state,'2025-13'));
});
test('domínios conhecidos têm armazenamento independente e produção mantém o legado',()=>{
 const a={name:'A',id:'alpha',password:'senha-sintetica-1'};
 const b={name:'B',id:'beta',password:'senha-sintetica-2'};
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'development',PREVIEW_WORKSPACES:JSON.stringify({'a.test':a,'b.test':b})};
 assert.equal(resolveWorkspace(env,'desconhecido.test'),null);
 assert.notEqual(resolveWorkspace(env,'a.test').options.store.key,resolveWorkspace(env,'b.test').options.store.key);
 assert.equal(resolveWorkspace({...env,VERCEL_ENV:'production'},'a.test').options.store,undefined);
 assert.throws(()=>resolveWorkspace({...env,PREVIEW_WORKSPACES:JSON.stringify({'a.test':a,'b.test':a})},'a.test'));
});
test('auditoria mantém apenas os últimos 500 eventos',()=>{
 const s={};
 for(let i=0;i<510;i++)recordEvent(s,'teste',String(i));
 assert.equal(s.managementEvents.length,500);
 assert.equal(s.managementEvents[0].action,'10');
});
test('consulta sem acesso a backup, mutações ou dados pessoais, sessões isoladas',async t=>{
 const open=async()=>{
  const dataDir=await mkdtemp(join(tmpdir(),'insights-'));
  const app=await createApp({quiet:true,dataDir,adminPassword:'senha-sintetica-1',adminAccounts:'{"leitura":"senha-sintetica-2"}',viewers:['leitura']});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  t.after(async()=>{app.close();await rm(dataDir,{recursive:true,force:true})});
  const base='http://127.0.0.1:'+app.address().port;
  return (path,cookie='',body)=>fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:base,Cookie:cookie,'Content-Type':'application/json','X-Shop-Request':'1'},body:JSON.stringify(body)});
 };
 const a=await open(),b=await open();
 const login=async(username,password)=>(await a('login','',{username,password})).headers.get('set-cookie').split(';')[0];
 const owner=await login('admin','senha-sintetica-1');
 const input={action:'ingredient',name:'Sem exposição',price:500,unit:'g',qty:10000,version:0};
 assert.equal((await a('admin/kitchen',owner,input)).status,200);
 const data=await (await a('admin/insights',owner)).json();
 assert.equal(data.events[0].action,'ingredient');
 assert.ok(!JSON.stringify(data).includes(input.name));
 assert.equal((await b('admin/insights',owner)).status,401);
 const viewer=await login('leitura','senha-sintetica-2');
 assert.deepEqual((await (await a('admin/insights',viewer)).json()).events,[]);
 for(const path of ['admin/backup','admin/orders','admin/kitchen','admin/report-data'])assert.equal((await a(path,viewer)).status,403);
 assert.equal((await a('admin/kitchen',viewer,input)).status,403);
});