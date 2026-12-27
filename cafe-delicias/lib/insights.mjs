import {overview} from './kitchen.mjs';
import {ShopError} from './shop.mjs';

const localDay=value=>new Date(value).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const sum=rows=>rows.reduce((v,row)=>v+row.amount,0);

export function insights(state,period,now=new Date()){
  const today=localDay(now);
  const month=period||today.slice(0,7);
  if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))throw new ShopError('Mês inválido.');
  const {jobs,recipes,ledger,inventory,losses}=overview(state);
  const sales=[];
  for(const o of state.orders){
    if(o.status==='paid')sales.push({date:localDay(o.paidAt||o.createdAt),amount:o.total,items:o.items||[],channel:'Loja'});
  }
  for(const j of jobs){
    if(j.received&&j.status!=='Cancelada')sales.push({date:j.received,amount:j.total,
      items:[{name:j.product,quantity:j.qty}],channel:j.channel||'Encomendas'});
  }
  const periodSales=sales.filter(row=>row.date.startsWith(month));
  const revenue=sum(periodSales);
  const cash=ledger.filter(row=>row.date.startsWith(month));
  const chart=Array.from({length:6},(_,i)=>{
    const [y,m]=month.split('-').map(Number);
    const key=new Date(Date.UTC(y,m-6+i,1)).toISOString().slice(0,7);
    return {month:key,amount:sum(sales.filter(s=>s.date.startsWith(key)))};
  });
  const counts=new Map();
  for(const sale of periodSales)for(const item of sale.items){
    counts.set(item.name,(counts.get(item.name)||0)+item.quantity);
  }
  const active=jobs.filter(j=>!['Entregue','Cancelada'].includes(j.status));
  const pending=jobs.filter(j=>!j.received&&j.status!=='Cancelada').length+
    state.orders.filter(o=>['pending','delivery_pending'].includes(o.status)).length;
  const calendar=new Map();
  for(const job of active){
    const row=calendar.get(job.production)||{date:job.production,units:0,count:0};
    row.units+=job.qty;row.count++;calendar.set(row.date,row);
  }
  const finished=jobs.filter(j=>j.completed?.startsWith(month)&&j.received&&j.cost!=null&&j.status==='Entregue');
  const margins=new Map();
  for(const j of finished)margins.set(j.product,(margins.get(j.product)||0)+j.total-(j.freight||0)-j.cost);
  const customers=new Map();
  for(const j of jobs.filter(j=>j.received&&j.received.startsWith(month)&&j.contact)){
    customers.set(j.contact,(customers.get(j.contact)||0)+1);
  }
  const repeat=customers.size?Math.round([...customers.values()].filter(n=>n>1).length*100/customers.size):null;
  return {low:inventory.filter(i=>i.buy>0).length,scheduled:active.filter(j=>j.mode==='delivery').length,
    waste:losses.filter(l=>l.date.startsWith(month)).reduce((s,l)=>s+l.value,0),repeat,
    margins:[...margins].sort((a,b)=>b[1]-a[1]).slice(0,5),month,today,chart,revenue,count:periodSales.length,ticket:periodSales.length?Math.round(revenue/periodSales.length):0,
    balance:sum(cash),expenses:-sum(cash.filter(r=>r.amount<0)),pending,
    channels:[...new Set(['Loja','Encomendas',...periodSales.map(s=>s.channel)])].map(name=>({name,amount:sum(periodSales.filter(s=>s.channel===name))})),
    ranking:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5),
    stages:['Agendada','Em produção','Pronta','Em rota'].map(name=>({name,count:active.filter(j=>j.status===name).length})),
    due:active.filter(j=>j.due===today).length,late:active.filter(j=>j.due<today).length,
    calendar:[...calendar.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(0,7),
    losses:recipes.filter(r=>r.price&&r.unit>r.price).map(r=>({name:r.name,loss:r.unit-r.price})),
    noRecipe:state.products.filter(p=>p.active&&!recipes.some(r=>r.product===p.id)).length};
}

export function recordEvent(state,actor,action){
  const events=state.managementEvents??=[];
  events.push({at:new Date().toISOString(),actor,action});
  if(events.length>500)events.splice(0,events.length-500);
}
