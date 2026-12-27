import {randomUUID} from 'node:crypto';
import {ShopError} from './shop.mjs';

const ensure=(ok,msg='Dados inválidos.')=>{if(!ok)throw new ShopError(msg)};
const int=(n,min=0,max=100000000)=>{
  ensure(Number.isSafeInteger(n)&&n>=min&&n<=max);
  return n;
};
const name=(s,max=100)=>{
  ensure(typeof s==='string'&&s.trim()&&s.length<=max);
  return s.trim();
};
const get=(list,id)=>{
  const row=list.find(i=>i.id===id);
  ensure(row,'Registro não encontrado.');
  return row;
};
function day(s){
  ensure(typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s),'Data inválida.');
  return s;
}
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const sum=(list,fn)=>list.reduce((v,i)=>v+fn(i),0);
const active=j=>!['Cancelada','Entregue'].includes(j.status);
const pending=j=>active(j)&&!j.consumed&&j.materials;
export function init(k){
  for(const key of ['quotes','ingredients','recipes','jobs','entries','vendors','lots','losses','drivers','zones'])k[key]??=[];
  return k;
}
export function requirements(k,now=today()){
  // Reserve first-expiring lots by production date. A future lot may be
  // available today but cannot cover an order after its expiration.
  const lots=k.lots.filter(l=>l.left>0&&l.expires>=now)
    .sort((a,b)=>a.expires.localeCompare(b.expires)).map(l=>({...l,free:l.left}));
  const byId=new Map(k.ingredients.map(i=>[i.id,{...i,onHand:0,needed:0,missing:0,available:0,reserved:0}]));
  for(const l of lots)byId.get(l.item).onHand+=l.left;
  const plans=new Map();
  const queue=k.jobs.filter(pending).sort((a,b)=>a.production.localeCompare(b.production));
  for(const job of queue){
    const lines=job.materials.map(m=>{
      const row=byId.get(m.id),parts=[];
      row.needed+=m.qty;
      let rest=m.qty;
      for(const l of lots){
        if(!rest)break;
        if(l.item!==m.id||!l.free||l.expires<job.production)continue;
        const qty=Math.min(rest,l.free);
        parts.push({id:l.id,code:l.code,qty});
        l.free-=qty;rest-=qty;
      }
      row.missing+=rest;
      row.reserved+=m.qty-rest;
      return {...m,parts,missing:rest};
    });
    plans.set(job.id,lines);
  }
  const inventory=[...byId.values()].map(i=>{
    const available=i.onHand-i.reserved;
    return {...i,available,buy:i.missing+Math.max(0,(i.minimum||0)-available)};
  });
  return {inventory,plans};
}
export function registerJob(k,job,p,b){
  const recipe=k.recipes.find(r=>r.product===p.id);
  job.productId=p.id;
  job.allergens=p.allergens||'';
  job.channel=['Balcão','WhatsApp','Evento'].includes(b.channel)?b.channel:'Balcão';
  job.mode=b.mode==='delivery'?'delivery':'pickup';
  job.time=b.time||'';
  ensure(!job.time||/^([01]\d|2[0-3]):[0-5]\d$/.test(job.time),'Horário inválido.');
  if(job.mode==='delivery'){
    const zone=get(k.zones,b.zone);
    job.address=name(b.address,250);
    job.zone=zone.name;job.freight=zone.fee;
    job.total+=zone.fee;
    ensure(job.time,'Informe o horário da entrega.');
    const load=k.jobs.filter(j=>j.mode==='delivery'&&j.due===job.due&&j.time.slice(0,2)===job.time.slice(0,2)&&j.status!=='Cancelada');
    ensure(!k.slotLimit||load.length<k.slotLimit,'Limite de entregas desta hora atingido.');
  }
  const scheduled=k.jobs.filter(j=>j.channel!=='PDV'&&j.status!=='Cancelada'&&j.production===job.production);
  ensure(!k.capacity||sum(scheduled,j=>j.qty)+job.qty<=k.capacity,'Capacidade diária de produção excedida.');
  if(recipe){
    job.materials=recipe.lines.map(l=>{
      const i=get(k.ingredients,l.id);
      const exact=l.qty*job.qty/recipe.yieldCount;
      return {id:i.id,name:i.name,unit:i.unit,qty:i.unit==='un'?Math.ceil(exact/100)*100:Math.ceil(exact)};
    });
    job.instructions=recipe.notes;
    job.additional=Math.round((recipe.extra+(recipe.labor||0)+(recipe.energy||0)+(recipe.packaging||0))*job.qty/recipe.yieldCount);
    job.fees=Math.round((job.total-(job.freight||0))*(recipe.rate||0)/10000);
  }
  job.deposit=int(b.deposit??0,0,job.total);
  if(job.deposit){
    job.depositDate=today();
    if(job.deposit===job.total)job.received=job.depositDate;
  }
}
function consume(k,j){
  const lines=requirements(k).plans.get(j.id);
  ensure(lines&&!lines.some(l=>l.missing),'Faltam insumos válidos. Confira a lista de compras.');
  const trace=[];
  let cost=0;
  for(const line of lines)for(const part of line.parts){
    const lot=get(k.lots,part.id);
    const value=withdraw(lot,part.qty);
    trace.push({...part,item:line.name,unit:line.unit,value});
    cost+=value;
  }
  j.consumed=trace;j.started=today();
  j.cost=cost+j.additional+j.fees;
}
function withdraw(l,qty){
  ensure(qty>0&&qty<=l.left,'Quantidade acima do saldo do lote.');
  const before=Math.round(l.price*l.left/l.qty);
  l.left-=qty;
  return before-Math.round(l.price*l.left/l.qty);
}
export function advance(k,j,status){
  if(j.status===status)return;
  if(status==='Cancelada'){
    ensure(!j.received&&!j.deposit,'Estorne o recebimento antes de cancelar.');
    ensure(j.status!=='Entregue','Pedido já entregue.');
    if(j.consumed)k.losses.push({id:randomUUID(),date:today(),name:j.product,qty:j.qty*100,unit:'un',value:j.cost,reason:'Cancelamento após baixa'});
  }else{
    ensure(j.status!=='Cancelada','Encomenda cancelada.');
    if(j.materials){
      const next={'Agendada':'Em produção','Em produção':'Pronta','Pronta':j.mode==='delivery'?'Em rota':'Entregue','Em rota':'Entregue'};
      ensure(next[j.status]===status,'Siga as etapas da produção em ordem.');
      if(status==='Em produção')consume(k,j);
      if(status==='Pronta')ensure(j.packed&&j.checked,'Confirme produção e embalagem.');
    }
    if(status==='Em rota')ensure(j.mode==='delivery'&&j.driver&&j.status==='Pronta','Atribua o entregador ao pedido pronto.');
    if(status==='Entregue'&&j.mode==='delivery')ensure(j.status==='Em rota'&&j.proof,'Registre o comprovante de entrega.');
    if(status==='Entregue')j.completed=today();
  }
  j.status=status;
}
export function operate(k,b,id){
  switch(b.action){
    case 'vendor':case 'driver':{
      const list=b.action==='vendor'?k.vendors:k.drivers;
      const title=name(b.name);
      ensure(!list.some(v=>v.name.toLowerCase()===title.toLowerCase()),'Cadastro existente.');
      list.push({id,name:title,contact:name(b.contact)});
      break;
    }
    case 'zone':{
      const title=name(b.name);
      const old=k.zones.find(z=>z.name.toLowerCase()===title.toLowerCase());
      if(old)old.fee=int(b.fee);
      else k.zones.push({id,name:title,fee:int(b.fee)});
      break;
    }
    case 'limits':
      k.capacity=int(b.capacity);k.slotLimit=int(b.slotLimit);
      break;
    case 'minimum':
      get(k.ingredients,b.item).minimum=int(b.minimum);
      break;
    case 'purchase':{
      const item=get(k.ingredients,b.item),vendor=get(k.vendors,b.vendor);
      const multiplier=b.unit===item.unit?1:((b.unit==='kg'&&item.unit==='g')||(b.unit==='L'&&item.unit==='ml'))?1000:0;
      ensure(multiplier,'Unidade incompatível com o cadastro.');
      const qty=int(int(b.qty,1)*multiplier,1),price=int(b.price,1);
      const code=name(b.code,50);
      ensure(day(b.expires)>=today(),'Lote vencido.');
      ensure(!k.lots.some(l=>l.code===code&&l.item===item.id&&l.vendor===vendor.id),'Lote já lançado.');
      k.lots.push({id,code,item:item.id,qty,left:qty,price,vendor:vendor.id,expires:b.expires,date:today()});
      item.price=price;item.qty=qty;
      item.measure=multiplier===1?null:{unit:b.unit,quantity:b.qty/100};
      if(b.paid===true)k.entries.push({id,name:'Compra • '+item.name+' • '+code,amount:-price,date:today()});
      break;
    }
    case 'loss':{
      const lot=get(k.lots,b.lot),item=get(k.ingredients,lot.item),qty=int(b.qty,1);
      const reason=name(b.reason);
      k.losses.push({id,lot:lot.code,date:today(),name:item.name,unit:item.unit,reason,qty,value:withdraw(lot,qty)});
      break;
    }
    case 'checklist':{
      const j=get(k.jobs,b.id);
      ensure(j.status==='Em produção','Inicie a produção.');
      j.checked=b.checked===true;j.packed=b.packed===true;
      j.expires=day(b.expires);
      ensure(j.expires>=j.due&&j.expires>=today(),'A validade precisa cobrir a entrega.');
      j.storage=name(b.storage);
      break;
    }
    case 'assign':{
      const j=get(k.jobs,b.id);
      ensure(active(j)&&j.mode==='delivery');
      j.driver=get(k.drivers,b.driver).name;
      break;
    }
    case 'attempt':{
      const j=get(k.jobs,b.id);
      ensure(j.status==='Em rota');
      const note=name(b.note,250);
      (j.attempts??=[]).push({at:new Date().toISOString(),note,success:b.success===true});
      if(b.success===true){j.proof=note;advance(k,j,'Entregue');}
      break;
    }
    default:throw new ShopError('Operação desconhecida.');
  }
}
