import {today,init,requirements,registerJob,advance,operate} from './operations.mjs';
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
  return init(s.kitchen??={version:0,ingredients:[],recipes:[],jobs:[],entries:[]});
}
function cost(k,r){
  const lines=r.lines.map(line=>{
    const i=find(k.ingredients,line.id);
    return {...line,name:i.name,unit:i.unit,cost:Math.round(i.price*line.qty/i.qty)};
  });
  const batch=lines.reduce((sum,l)=>sum+l.cost,r.extra+(r.labor||0)+(r.energy||0)+(r.packaging||0));
  check(Number.isSafeInteger(batch),'Custo acima do limite.');
  const unit=Math.ceil(batch/r.yieldCount);
  const rate=r.rate||0;
  const floor=Math.ceil(unit*10000/(10000-rate));
  const suggested=Math.ceil(unit*10000/(10000-r.margin-rate));
  return {...r,lines,batch,unit,suggested,floor};
}
function referenced(k,id){
  return Boolean(k.ingredients.find(i=>i.id===id)?.minimum ||
    k.lots.some(l=>l.item===id) ||
    k.recipes.some(r=>r.lines.some(l=>l.id===id)) ||
    k.jobs.some(j=>j.materials?.some(l=>l.id===id)));
}

// Inventory and recipes use hundredths of g, ml or un, independently of the purchase label.
function ingredientInput(k,b,name){
  check(['g','kg','ml','L','un'].includes(b.unit),'Unidade inválida.');
  const base=({kg:'g',L:'ml'})[b.unit]||b.unit;
  const scale=base===b.unit?100:100000;
  const display=b.quantityText===undefined?number(b.qty)/100:Number(b.quantityText);
  const scaled=display*scale;
  check(Number.isFinite(scaled)&&Math.abs(scaled-Math.round(scaled))<0.000001,'Confira a precisão da quantidade.');
  const qty=number(Math.round(scaled));
  const old=b.id?find(k.ingredients,b.id):null;
  const linked=old&&old.unit!==base&&referenced(k,old.id);
  const item={name,price:number(b.price),unit:linked?old.unit:base,qty,measure:null};
  if(linked){
    check(Number.isSafeInteger(b.equivalent)&&b.equivalent>0,
      'Informe o total equivalente da compra em '+old.unit+' para preservar o estoque e as fichas.');
    item.qty=number(b.equivalent);
  }
  if(b.unit!==item.unit)item.measure={unit:b.unit,quantity:qty/scale};
  return item;
}
export function overview(s){
  const k=data(s);
  const products=s.products.map(({id,name,price,active,stock})=>({id,name,price,active,stock}));
  const recipes=k.recipes.map(r=>{
    const p=products.find(p=>p.id===r.product);
    return {...cost(k,r),price:p?.price,name:p?.name??r.name};
  });
  const sales=s.orders.filter(o=>o.status==='paid').map(o=>({
    name:'Loja • '+o.id.slice(0,8)+(o.payOnDelivery?' • Na entrega • '+({pix:'PIX',cash:'Dinheiro',credit:'Crédito',debit:'Débito'})[o.method]:'' ),date:new Date(o.paidAt||o.createdAt).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}),amount:o.total
  }));
  const receipts=k.jobs.flatMap(j=>[
    ...(j.deposit?[{name:'Sinal • '+j.customer,date:j.depositDate,amount:j.deposit}]:[]),
    ...(j.received&&j.total>(j.deposit||0)?[{name:'Encomenda • '+j.customer,date:j.received,amount:j.total-(j.deposit||0)}]:[])
  ]);
  const {inventory,plans}=requirements(k);
  const jobs=k.jobs.map(j=>({...j,plan:plans.get(j.id)}));
  const ingredients=k.ingredients.map(i=>({...i,linked:referenced(k,i.id)}));
  return {...k,ingredients,jobs,inventory,products,recipes,ledger:[...sales,...receipts,...k.entries]};
}
export function change(s,b){
  const k=data(s);
  if(!b||b.version!==k.version)throw new ShopError('O painel mudou. Atualize antes de salvar.',409);
  const id=randomUUID();
  switch(b.action){
    case 'ingredient':{
      const name=label(b.name,60);
      // Validate the purchase and the inventory units separately.
      check(!k.ingredients.some(i=>i.id!==b.id&&i.name.toLowerCase()===name.toLowerCase()),'Ingrediente já cadastrado.');
      const item=ingredientInput(k,b,name);
      if(b.id){
        const old=find(k.ingredients,b.id);
        // Linked quantities retain their original base unit.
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
        labor:number(b.labor??0,0),energy:number(b.energy??0,0),packaging:number(b.packaging??0,0),
        rate:number(b.rate??0,0,9900),margin:number(b.margin,0,9900),notes:label(b.notes||'—',2000)};
      check(recipe.rate+recipe.margin<10000,'Margem e taxas devem somar menos de 100%.');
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
    case 'counter':{
      const p=find(s.products,b.product);
      const qty=number(b.qty,1,10000);
      check(p.active&&p.stock>=qty&&p.price===b.price,'Estoque ou preço mudou. Atualize a página.');
      check(['Pix','Cartão','Dinheiro'].includes(b.method));
      const stamp=today();
      p.stock-=qty;
      k.jobs.push({id,channel:'PDV',productId:p.id,product:p.name,qty,total:qty*p.price,
        customer:label(b.customer||'Balcão'),contact:label(b.contact||'—',60),method:b.method,
        received:stamp,completed:stamp,production:stamp,due:stamp,status:'Entregue',notes:'Pronta entrega'});
      break;
    }
    case 'quote':{
      const p=find(s.products,b.product);
      check(['kg','fatia','convidado','unidade'].includes(b.basis));
      const qty=number(b.qty,1,10000),count=number(b.count,1,1000000);
      const unit=number(b.unitPrice,1,1000000),extra=number(b.surcharge,0);
      const total=number(Math.round(count*unit/100)+extra,1,100000000);
      check(date(b.production)<=date(b.due)&&date(b.valid)>=today()&&b.valid<=b.production,'Revise validade, produção e entrega.');
      k.quotes.push({id,token:randomUUID(),productId:p.id,product:p.name,qty,total,unit,count,extra,basis:b.basis,
        customer:label(b.customer),contact:label(b.contact,60),description:label(b.description,500),
        production:b.production,due:b.due,valid:b.valid,status:'Proposta'});
      break;
    }
    case 'withdrawQuote':{
      const q=find(k.quotes,b.id);
      check(q.status==='Proposta');
      q.status='Retirada';break;
    }
    case 'job':{
      const p=find(s.products,b.product);
      const qty=number(b.qty,1,10000);
      check(p.price===b.price,'O preço mudou. Atualize o painel.');
      check(date(b.production)<=date(b.due),'A produção deve ocorrer até a entrega.');
      const job={id,token:randomUUID(),customer:label(b.customer),contact:label(b.contact,60),product:p.name,qty,total:p.price*qty,
        production:b.production,due:b.due,status:'Agendada',notes:label(b.notes||'—',500)};
      registerJob(k,job,p,b);
      k.jobs.push(job);
      break;
    }
    case 'status':{
      const j=find(k.jobs,b.id);
      check(j.channel!=='PDV','Venda de balcão concluída.');
      check(['Agendada','Em produção','Pronta','Em rota','Entregue','Cancelada'].includes(b.status));
      check(!(j.received&&b.status==='Cancelada'),'Estorne o recebimento antes de cancelar.');
      advance(k,j,b.status);
      break;
    }
    case 'payment':{
      const j=find(k.jobs,b.id);
      check(j.channel!=='PDV','Venda de balcão concluída.');
      check(j.status!=='Cancelada','Encomenda cancelada.');
      if(b.date===null&&!j.received&&j.deposit||b.date===null&&j.deposit===j.total){j.deposit=0;delete j.depositDate;}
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
    default:operate(k,b,id);
  }
  k.version++;
  return overview(s);
}


export function proposal(s,token,approve=false){
  const k=data(s);
  if(typeof token!=='string'||token.length!==36)throw new ShopError('Link inválido.',404);
  const quote=k.quotes.find(q=>q.token===token);
  let job=k.jobs.find(j=>j.token===token);
  if(!quote&&!job)throw new ShopError('Link inválido.',404);
  if(approve&&!job){
    check(quote.status==='Proposta'&&quote.valid>=today(),'Proposta indisponível.');
    const p=find(s.products,quote.productId);
    job={id:randomUUID(),token,product:quote.product,qty:quote.qty,total:quote.total,customer:quote.customer,
      contact:quote.contact,production:quote.production,due:quote.due,notes:quote.description,status:'Agendada'};
    registerJob(k,job,p,{channel:'Evento'});
    k.jobs.push(job);quote.status='Aprovada';k.version++;
    (s.managementEvents??=[]).push({actor:'Cliente',action:'Aprovação de orçamento',at:new Date().toISOString()});
    s.managementEvents=s.managementEvents.slice(-500);
  }
  const item=job||quote;
  return {product:item.product,qty:item.qty,total:item.total,due:item.due,
    status:!job&&quote.status==='Proposta'&&quote.valid<today()?'Expirada':item.status,
    mode:item.mode||'pickup',received:!!job?.received,deposit:job?.deposit||0,
    description:quote?.description,valid:quote?.valid,approved:Boolean(job)};
}
