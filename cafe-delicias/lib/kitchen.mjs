import {randomUUID} from 'node:crypto';
import {ShopError} from './shop.mjs';

const check=(ok,message='Confira os campos preenchidos.')=>{if(!ok)throw new ShopError(message)};
function number(n,min=1,max=100000000){
  check(Number.isSafeInteger(n)&&n>=min&&n<=max);
  return n;
}
function label(s,max=100){
  check(typeof s==='string'&&s.trim()&&s.length<=max);
  return s.trim();
}
function date(s){
  check(typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s),'Data inválida.');
  return s;
}
function find(list,id){
  const item=list.find(i=>i.id===id);
  check(item,'Registro não encontrado. Atualize a página.');
  return item;
}
function data(s){
  return s.kitchen??={version:0,ingredients:[],recipes:[],jobs:[],entries:[]};
}
function cost(k,r){
  const lines=r.lines.map(line=>{
    const i=find(k.ingredients,line.id);
    return {...line,name:i.name,unit:i.unit,cost:Math.round(i.price*line.qty/i.qty)};
  });
  const batch=lines.reduce((sum,l)=>sum+l.cost,r.extra);
  check(Number.isSafeInteger(batch),'Custo acima do limite.');
  const unit=Math.ceil(batch/r.yieldCount);
  const suggested=Math.ceil(unit*10000/(10000-r.margin));
  return {...r,lines,batch,unit,suggested};
}
export function overview(s){
  const k=data(s);
  const products=s.products.map(({id,name,price,active})=>({id,name,price,active}));
  const recipes=k.recipes.map(r=>{
    const p=products.find(p=>p.id===r.product);
    return {...cost(k,r),price:p?.price,name:p?.name??r.name};
  });
  const sales=s.orders.filter(o=>o.status==='paid').map(o=>({
    name:'Loja • '+o.id.slice(0,8),date:new Date(o.paidAt||o.createdAt).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}),amount:o.total
  }));
  const receipts=k.jobs.filter(j=>j.received).map(j=>({name:'Encomenda • '+j.customer,date:j.received,amount:j.total}));
  return {...k,products,recipes,ledger:[...sales,...receipts,...k.entries]};
}
export function change(s,b){
  const k=data(s);
  if(!b||b.version!==k.version)throw new ShopError('O painel mudou. Atualize antes de salvar.',409);
  const id=randomUUID();
  switch(b.action){
    case 'ingredient':{
      const name=label(b.name,60);
      check(['g','ml','un'].includes(b.unit));
      check(!k.ingredients.some(i=>i.id!==b.id&&i.name.toLowerCase()===name.toLowerCase()),'Ingrediente já cadastrado.');
      const item={name,unit:b.unit,qty:number(b.qty),price:number(b.price)};
      if(b.id){
        const old=find(k.ingredients,b.id);
        check(old.unit===item.unit,'Mantenha a unidade original.');
        Object.assign(old,item);
      }else k.ingredients.push({id,...item});
      break;
    }
    case 'recipe':{
      const p=find(s.products,b.product);
      check(Array.isArray(b.lines)&&b.lines.length&&b.lines.length<=100,'Informe ao menos um ingrediente.');
      const lines=b.lines.map(l=>({id:find(k.ingredients,l?.id).id,qty:number(l.qty)}));
      check(new Set(lines.map(l=>l.id)).size===lines.length);
      const recipe={product:p.id,name:p.name,lines,yieldCount:number(b.yieldCount,1,100000),extra:number(b.extra,0),
        margin:number(b.margin,0,9900),notes:label(b.notes||'—',2000)};
      check(cost(k,recipe).unit>0,'Custo abaixo de um centavo.');
      k.recipes=k.recipes.filter(r=>r.product!==p.id);
      k.recipes.push(recipe);
      break;
    }
    case 'price':{
      const p=find(s.products,b.product);
      const r=k.recipes.find(r=>r.product===p.id);
      check(r&&p.price===b.price,'O preço mudou. Atualize o painel.');
      p.price=number(cost(k,r).suggested,1,1000000);
      p.updatedAt=new Date().toISOString();
      break;
    }
    case 'job':{
      const p=find(s.products,b.product);
      const qty=number(b.qty,1,10000);
      check(p.price===b.price,'O preço mudou. Atualize o painel.');
      check(date(b.production)<=date(b.due),'A produção deve ocorrer até a entrega.');
      k.jobs.push({id,customer:label(b.customer),contact:label(b.contact,60),product:p.name,qty,total:p.price*qty,
        production:b.production,due:b.due,status:'Agendada',notes:label(b.notes||'—',500)});
      break;
    }
    case 'status':{
      const j=find(k.jobs,b.id);
      check(['Agendada','Em produção','Pronta','Entregue','Cancelada'].includes(b.status));
      check(!(j.received&&b.status==='Cancelada'),'Estorne o recebimento antes de cancelar.');
      j.status=b.status;
      break;
    }
    case 'payment':{
      const j=find(k.jobs,b.id);
      check(j.status!=='Cancelada','Encomenda cancelada.');
      j.received=b.date===null?null:date(b.date);
      break;
    }
    case 'entry':
      check(['in','out'].includes(b.kind));
      k.entries.push({id,date:date(b.date),name:label(b.name),amount:number(b.amount)*(b.kind==='out'?-1:1)});
      break;
    case 'reverse':{
      const item=find(k.entries,b.id);
      check(!item.reversed&&!item.reversal,'Lançamento já estornado.');
      item.reversed=true;
      k.entries.push({id,name:'Estorno • '+item.name,amount:-item.amount,date:date(b.date),reversal:true});
      break;
    }
    default:throw new ShopError('Operação desconhecida.');
  }
  k.version++;
  return overview(s);
}
