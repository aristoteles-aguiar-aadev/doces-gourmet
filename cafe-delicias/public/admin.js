const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let products=[],categories=[],settings={},paymentsReady=false,timer;
const paymentNames={pix:'PIX',cash:'Dinheiro',credit:'Crédito',debit:'Débito',boleto:'Boleto'};
const statuses={delivery_pending:'Aguardando pagamento na entrega',creating:'Preparando checkout',pending:'Aguardando pagamento',paid:'Pago',rejected:'Não aprovado',cancelled:'Cancelado',refunded:'Reembolsado',charged_back:'Contestado',in_mediation:'Em análise'};
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4000);}
function error(id,e){$(id).textContent=e.message;$(id).hidden=false;}
async function api(path,options={}){const response=await fetch(path,{...options,headers:{'Content-Type':'application/json','X-Shop-Request':'1',...options.headers}});const data=await response.json();if(!response.ok){if(response.status===401&&path!=='/api/login')loginView();throw new Error(data.error||'Não foi possível salvar.');}return data;}
const sideNav=$('#side-nav'),navToggle=$('#nav-toggle');
navToggle.onclick=()=>{
  sideNav.showModal();
  navToggle.setAttribute('aria-expanded','true');
  sideNav.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest'});
};
$('#nav-close').onclick=()=>sideNav.close();
sideNav.onclose=()=>navToggle.setAttribute('aria-expanded','false');
sideNav.addEventListener('click',e=>{
  if(e.target===sideNav&&e.clientX>=sideNav.getBoundingClientRect().right)sideNav.close();
});
function loginView(){sideNav.close();navToggle.hidden=true;reportRequest++;$('#tab-insights').replaceChildren();$('#tab-kitchen').replaceChildren();$('#login-panel').hidden=false;$('#dashboard').hidden=true;$('#logout').hidden=true;}
async function dashboard(){
  const {viewer}=await api('/api/session');
  $('#nav-group').hidden=viewer;
  const entering=$('#dashboard').hidden;
  $$('[data-tab]').forEach(t=>t.hidden=viewer&&t.dataset.tab!=='insights');
  if(viewer){
    $('#login-panel').hidden=true;$('#dashboard').hidden=false;$('#logout').hidden=false;navToggle.hidden=false;
    $('#admin-notice').hidden=true;$('[data-tab="insights"]').click();return;
  }
  if(entering)$('[data-tab="insights"]').click();
  const [catalog,config]=await Promise.all([api('/api/admin/products'),api('/api/admin/settings')]);products=catalog.products;categories=catalog.categories;settings=config.settings;paymentsReady=config.paymentsReady;$('#login-panel').hidden=true;$('#dashboard').hidden=false;$('#logout').hidden=false;navToggle.hidden=false;renderProducts();renderSettings();}
function renderProducts(){
  $('#products-count').textContent=`${products.length} ${products.length===1?'delícia cadastrada':'delícias cadastradas'} · ${products.filter(p=>p.active).length} no cardápio`;
  $('#admin-notice').hidden=!settings.catalogExample&&paymentsReady;
  $('#admin-notice').textContent=settings.catalogExample?'Seu catálogo está em demonstração, com produtos e fotos ilustrativos. Cadastre seus produtos reais e revise “Minha loja” para liberar os pedidos.':!paymentsReady?'Os produtos estão salvos. A configuração do Mercado Pago ainda precisa ser concluída para receber pagamentos.':'';
  $('#admin-products').innerHTML=products.length?products.map(p=>`<article class="admin-product"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy"><div class="admin-product-info"><h3>${esc(p.name)}</h3><span class="status-label ${p.active?'':'paused'}">${p.active?'Visível na loja':'Pausado'}</span><div class="product-meta"><strong>${money(p.price)}</strong><span>${p.stock} em estoque</span></div><button class="button secondary full" data-edit="${esc(p.id)}">Editar produto ↗</button></div></article>`).join(''):'<div class="empty-state"><h3>O primeiro docinho começa aqui</h3><p>Cadastre um produto para montar seu cardápio.</p></div>';
  $$('#admin-products img').forEach(img=>img.onerror=()=>{img.onerror=null;img.src='/marca.jpeg';});
}
function renderSettings(){const form=$('#settings-form');for(const [key,value] of Object.entries(settings)){const field=form.elements[key];if(!field)continue;if(field.type==='checkbox')field.checked=value;else field.value=key==='deliveryFee'?(value/100).toFixed(2):value;}$('#gateway-status').textContent=paymentsReady?'As variáveis de pagamento estão configuradas. Antes de vender, valide uma compra de teste e o recebimento das notificações no seu ambiente.':'Pagamentos ainda não ativados. Os três valores do provedor devem ser configurados no servidor para habilitar as cobranças.';}
function editProduct(id){const p=products.find(p=>p.id===id),form=$('#product-form');form.reset();form.elements.category.innerHTML=categories.map(c=>`<option>${esc(c)}</option>`).join('');form.elements.id.value=p?.id||'';form.elements.image.value=p?.image||'/marca.jpeg';if(p)for(const [key,value] of Object.entries(p)){const f=form.elements[key];if(!f)continue;if(f.type==='checkbox')f.checked=value;else f.value=key==='price'?(value/100).toFixed(2):value;}$('#photo-preview').src=p?.image||'/marca.jpeg';$('#editor-title').textContent=p?'Editar uma delícia':'Uma nova delícia';$('#delete-product').hidden=!p;$('#product-error').hidden=true;$('#photo-file').value='';$('#editor').showModal();}
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;$('#login-error').hidden=true;try{await api('/api/login',{method:'POST',body:JSON.stringify({username:e.target.elements.username.value,password:e.target.elements.password.value})});e.target.reset();await dashboard();}catch(e){error('#login-error',e);}finally{button.disabled=false;}});
$('#logout').onclick=async()=>{sideNav.close();try{await api('/api/logout',{method:'POST',body:'{}'});location.reload();}catch(e){toast(e.message);}};
$('#new-product').onclick=()=>editProduct();
$('#photo-file').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  if(file.size>3000000||!['image/jpeg','image/png','image/webp'].includes(file.type)){e.target.value='';return error('#product-error',new Error('Envie JPG, PNG ou WebP com até 3 MB.'));}
  $('#save-product').disabled=true;$('#product-error').hidden=true;
  try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});const result=await api('/api/admin/upload',{method:'POST',body:JSON.stringify({data})});$('#product-form').elements.image.value=result.url;$('#photo-preview').src=result.url;toast('Foto enviada. Salve o produto para publicar.');}catch(e){error('#product-error',e);}finally{$('#save-product').disabled=false;}
});
$('#product-form').elements.image.addEventListener('change',e=>{if(e.target.value.startsWith('https://')||e.target.value.startsWith('/uploads/')||e.target.value==='/marca.jpeg')$('#photo-preview').src=e.target.value;});
$('#product-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.target;if(!f.reportValidity())return;$('#save-product').disabled=true;$('#product-error').hidden=true;try{const b=Object.fromEntries(new FormData(f));b.price=Math.round(Number(b.price)*100);b.stock=Number(b.stock);b.active=f.elements.active.checked;b.featured=f.elements.featured.checked;const id=b.id;delete b.id;await api(id?`/api/admin/products/${id}`:'/api/admin/products',{method:id?'PUT':'POST',body:JSON.stringify(b)});$('#editor').close();await dashboard();toast('Produto salvo com carinho. Já está no seu catálogo!');}catch(e){error('#product-error',e);}finally{$('#save-product').disabled=false;}});
$('#delete-product').onclick=()=>$('#confirm-delete').showModal();
$('#confirm-delete-button').onclick=async()=>{const button=$('#confirm-delete-button');button.disabled=true;try{await api(`/api/admin/products/${$('#product-form').elements.id.value}`,{method:'DELETE'});$('#confirm-delete').close();$('#editor').close();await dashboard();toast('Produto excluído.');}catch(e){toast(e.message);}finally{button.disabled=false;}};
$('#settings-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,button=f.querySelector('button[type=submit]');button.disabled=true;$('#settings-error').hidden=true;try{const b=Object.fromEntries(new FormData(f));b.deliveryFee=Math.round(Number(b.deliveryFee)*100);b.deliveryEnabled=f.elements.deliveryEnabled.checked;b.catalogExample=f.elements.catalogExample.checked;await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(b)});await dashboard();toast('Informações da loja salvas.');}catch(e){error('#settings-error',e);}finally{button.disabled=false;}});
function orderCard(order){
  const code=esc(order.id.slice(0,8).toUpperCase());
  const method=paymentNames[order.method];
  const instruction=order.cashTendered?'Receber '+money(order.cashTendered)+' • Troco '+money(order.changeDue):
    ['credit','debit'].includes(order.method)?'Levar maquininha':order.method==='cash'?'Sem troco':'Conferir o crédito do PIX antes de confirmar';
  const rows=order.items.map(item=>`<tr>
    <td><strong>${esc(item.name)}</strong>${item.description?`<small>${esc(item.description)}</small>`:''}</td>
    <td>${esc(item.quantity)}</td><td>${money(item.price)}</td><td>${money(item.price*item.quantity)}</td>
  </tr>`).join('');
  return `<article class="order-card">
    <div class="order-card-header">
      <h3>Pedido ${code}</h3>
      <span class="status-label ${order.status==='paid'?'':'paused'}">${esc(statuses[order.status]||order.status)}</span>
    </div>
    <p>${esc(new Date(order.createdAt).toLocaleString('pt-BR'))} · ${esc(order.customer.name)} · ${esc(order.customer.phone)}<br>${esc(order.customer.email)}</p>
    <div class="order-items">
      <table aria-label="Itens do pedido ${code}">
        <thead><tr><th scope="col">Descrição</th><th scope="col">Qtd.</th><th scope="col">Valor unit.</th><th scope="col">Total do item</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p>Subtotal ${money(order.subtotal)} · Frete ${money(order.deliveryFee)} · <strong>Total ${money(order.total)}</strong></p>
    ${order.payOnDelivery?'<p><strong>Pagamento na entrega</strong> • '+esc(instruction)+'</p>':''}
    <p>${esc(method)} · ${order.fulfillment==='delivery'?'Entrega':'Retirada'}
      ${order.customer.address?`<br>${esc(order.customer.address)}`:''}
      ${order.customer.notes?`<br>Observações: ${esc(order.customer.notes)}`:''}</p>
    <div class="order-actions">
      <a class="button secondary" href="/api/admin/orders/${encodeURIComponent(order.id)}/receipt" target="_blank" rel="noopener" aria-label="Abrir via térmica do pedido ${code}">Via térmica ↗</a>
      ${order.payOnDelivery?(order.status==='delivery_pending'?`
        <button class="button primary" data-settle="${esc(order.id)}" data-value="paid">Confirmar recebimento de ${money(order.total)}</button>
        <button class="button secondary" data-settle="${esc(order.id)}" data-value="cancelled">Cancelar pedido</button>`:''):
        `<button class="button secondary" data-sync="${esc(order.id)}">Consultar pagamento</button>`}
    </div>
  </article>`;
}
async function orders(){
  const {orders}=await api('/api/admin/orders');
  const paid=orders.filter(order=>order.status==='paid');
  $('#order-stats').innerHTML=`<div class="stat"><span>Pedidos recebidos</span><strong>${orders.length}</strong></div>
    <div class="stat"><span>Pagamentos confirmados</span><strong>${paid.length}</strong></div>
    <div class="stat"><span>Total confirmado</span><strong>${money(paid.reduce((sum,order)=>sum+order.total,0))}</strong></div>`;
  $('#admin-orders').innerHTML=orders.length?orders.map(orderCard).join(''):'<div class="empty-state"><h3>Nenhum pedido recebido</h3><p>Os pedidos aparecerão aqui.</p></div>';
}
$('#refresh-orders').onclick=()=>orders().catch(e=>toast(e.message));
document.addEventListener('click',async e=>{
  const close=e.target.closest('[data-close]');if(close){$('#'+close.dataset.close).close();return;}
  const edit=e.target.closest('[data-edit]');if(edit){editProduct(edit.dataset.edit);return;}
  const tab=e.target.closest('[data-tab]');if(tab){if(tab.hidden)return;
    $$('[data-tab]').forEach(b=>b.removeAttribute('aria-current'));
    tab.setAttribute('aria-current','page');
    $('#nav-title').textContent=tab.textContent.trim();
    if(sideNav.open){sideNav.close();$('#nav-title').focus();window.scrollTo(0,0);}['insights','products','orders','settings','kitchen'].forEach(name=>$('#tab-'+name).hidden=name!==tab.dataset.tab);if(tab.dataset.tab==='insights')showInsights();if(tab.dataset.tab==='orders')orders().catch(e=>toast(e.message));return;}
  const settle=e.target.closest('[data-settle]');
  if(settle){
    const status=settle.dataset.value;
    if(!confirm(status==='paid'?'O valor integral já foi recebido? Confirme somente após conferir o pagamento.':'Cancelar e devolver os itens ao estoque?'))return;
    settle.disabled=true;
    try{
      await api('/api/admin/orders/'+settle.dataset.settle+'/delivery-payment',{method:'POST',body:JSON.stringify({status})});
      if($('#tab-kitchen').hidden)await orders();
      else $('[data-section="Delivery"]').click();
      toast(status==='paid'?'Recebimento confirmado.':'Pedido cancelado.');
    }catch(error){toast(error.message);}
    finally{settle.disabled=false;}
    return;
  }
  const sync=e.target.closest('[data-sync]');if(sync){sync.disabled=true;try{await api(`/api/admin/orders/${sync.dataset.sync}/sync`,{method:'POST',body:'{}'});await orders();toast('Status consultado no Mercado Pago.');}catch(e){toast(e.message);sync.disabled=false;}}
});
$('#photo-preview').onerror=()=>{$('#photo-preview').src='/marca.jpeg';};
api('/api/session').then(s=>{
  const firstAccessNote=$('#first-access-note');
  if(s.hosted&&firstAccessNote)firstAccessNote.textContent='Primeiro acesso? Consulte o arquivo system/acesso-admin.txt no armazenamento privado da sua conta Vercel, ou use a senha definida nas configurações da hospedagem.';
  if(s.authenticated)return dashboard();
}).catch(e=>error('#login-error',e));

(function(){
const host=$('#tab-kitchen'), endpoint='/api/admin/kitchen';
let model,page='Agenda',editing='',day='',month='',busy=false;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const br=d=>d.split('-').reverse().join('/');
const field=(title,name,value='',type='text',extra='')=>`<label>${title}<input name="${name}" type="${type}" value="${esc(value)}" ${extra} required></label>`;
const num=(title,name,value='',min='0.01',step='0.01')=>field(title,name,value,'number',`min="${min}" step="${step}"`);
const options=(list,v)=>list.map(([id,name])=>`<option value="${esc(id)}" ${v===id?'selected':''}>${esc(name)}</option>`).join('');
const choose=(title,name,list,v)=>`<label>${title}<select name="${name}" required>${options(list,v)}</select></label>`;
const btn=(title,action,id='')=>`<button type="button" class="button secondary" data-op="${action}" data-id="${esc(id)}">${esc(title)}</button>`;
const form=(action,body,title)=>`<form class="k-box" data-action="${action}"><div class="k-grid">${body}</div><button class="button primary">${title}</button></form>`;
const box=(title,body)=>`<article class="k-box"><h3>${esc(title)}</h3>${body}</article>`;
const empty='<p>Nenhum registro neste período.</p>';
const product=(v)=>choose('Produto','product',model.products.map(p=>[p.id,p.name+' • '+money(p.price)]),v);
const amount=n=>Math.round(Number(n)*100);
const fixed=n=>(n/100).toFixed(2);
const status=['Agendada','Em produção','Pronta','Em rota','Entregue','Cancelada'];
function agenda(){
 const jobs=model.jobs.filter(j=>j.channel!=='PDV'&&(!day||j.production===day||j.due===day)).sort((a,b)=>a.production.localeCompare(b.production));
 return `<h2>Agenda de produção</h2><p>Pedidos com ficha reservam insumos. Itens sem ficha seguem o fluxo manual. Configure frete e capacidade em Delivery.</p>
 <details><summary>+ Nova encomenda</summary>${form('job',field('Cliente','customer')+field('Contato','contact')+product()+choose('Canal','channel',['Balcão','WhatsApp','Evento'].map(v=>[v,v]))+num('Sinal já recebido (R$)','deposit',0,0)+choose('Modalidade','mode',[['pickup','Retirada'],['delivery','Entrega']])+'<label>Horário<input type="time" name="time"></label><label>Região<select name="zone"><option value="">Selecione</option>'+options(model.zones.map(z=>[z.id,z.name+' • '+money(z.fee)]))+'</select></label><label>Endereço<input name="address" maxlength="250"></label>'+num('Quantidade','qty',1,1,1)+field('Produção','production',day||today(),'date')+field('Entrega','due',day||today(),'date')+'<label>Detalhes e horário<textarea name="notes" maxlength="500"></textarea></label>','Agendar encomenda')}</details>
 <div class="k-row">${field('Produção ou entrega','day',day,'date')}${btn('Todas as datas','all')}</div>`+
 (jobs.map(j=>box(`${br(j.production)} • ${j.qty} × ${j.product}`,`<p>${esc(j.customer)} • ${esc(j.contact)}<br>Entrega ${br(j.due)} • ${money(j.total)} • ${j.received?'Pago em '+br(j.received):'Saldo '+money(outstanding(j))+' • Sinal '+money(j.deposit||0)}<br>${esc(j.notes)}<br>${esc(j.mode==='delivery'?'Entrega • '+j.zone:'Retirada')} ${esc(j.time)} • ${j.materials?'Com ficha':'Manual sem ficha'} ${j.proof?' • Recebido: '+esc(j.proof):''}${j.cost!=null?' • Custo '+money(j.cost)+' • Resultado sem frete '+money(j.total-(j.freight||0)-j.cost):''}</p>
 <div class="k-row">${j.token?btn('Copiar acompanhamento','link',j.token):''}<label>Etapa<select data-job="${j.id}">${options(status.map(s=>[s,s]),j.status)}</select></label>${j.status==='Cancelada'?'':btn(j.received?'Desfazer recebimento':'Receber saldo hoje','payment',j.id)+(j.deposit&&!j.received?btn('Remover sinal','refund',j.id):'')}</div>`)).join('')||empty);
}
const baseUnit=u=>({kg:'g',L:'ml'})[u]||u;
const factor=u=>baseUnit(u)===u?1:1000;
function ingredients(){
 const i=model.ingredients.find(i=>i.id===editing);
 const unit=i?.measure?.unit||i?.unit||'g';
 const amountBought=i?.measure?.quantity??(i?i.qty/100:'');
 const equivalent=i?.linked&&baseUnit(unit)!==i.unit;
 const step=factor(unit)===1?'0.01':'0.00001';
 const ref=i?.linked?'<label id="equivalent-label" '+(equivalent?'':'hidden')+'>Total da compra em '+esc(i.unit)+' para estoque e fichas<input type="number" name="equivalent" min="0.01" step="0.01" '+(equivalent?'required value="'+i.qty/100+'"':'disabled')+'></label>':'';
 return '<h2>Ingredientes</h2><p>Cadastre a medida da compra. O estoque e as fichas usam g, ml ou un. Para mudar entre tipos de medida, informe a equivalência total se houver vínculos.</p>'+
 form('ingredient',field('Ingrediente','name',i?.name)+choose('Unidade da compra','unit',['g','kg','ml','L','un'].map(v=>[v,v]),unit)+num('Quantidade comprada','qty',amountBought,step,step)+ref+num('Preço da compra (R$)','price',i?fixed(i.price):''),i?'Salvar alterações':'Cadastrar ingrediente')+
 (i?btn('Cancelar edição','edit'):'')+model.ingredients.map(i=>box(i.name,
 '<p>'+money(i.price)+' por '+(i.measure?i.measure.quantity+' '+esc(i.measure.unit)+' = ':'')+qty(i.qty,i.unit)+' • R$ '+(i.price/i.qty).toFixed(4).replace('.',',')+'/'+esc(i.unit)+'</p>'+btn('Editar','edit',i.id))).join('');
}
function changeMeasure(form){
 const i=model.ingredients.find(i=>i.id===editing);
 const unit=form.elements.unit.value,previous=form.dataset.previous||i?.measure?.unit||i?.unit||'g';
 const input=form.elements.qty,ref=form.elements.equivalent;
 const step=factor(unit)===1?'0.01':'0.00001';
 input.min=step;input.step=step;
 if(baseUnit(previous)===baseUnit(unit)&&input.value){
   input.value=Number((Number(input.value)*factor(previous)/factor(unit)).toFixed(factor(unit)===1?2:5));
 }else if(i?.measure&&baseUnit(unit)===i.unit)input.value=i.qty/100/factor(unit);
 if(ref){
   const needed=baseUnit(unit)!==i.unit;
   ref.parentElement.hidden=!needed;ref.disabled=!needed;ref.required=needed;
   if(baseUnit(previous)!==baseUnit(unit))ref.value='';
 }
 form.dataset.previous=unit;
}

function recipes(){
 const r=model.recipes.find(r=>r.product===(editing||model.products[0]?.id));
 const inputs=model.ingredients.map(i=>`<label>${esc(i.name)} (${i.unit})<input type="number" min="0" step="0.01" name="i${i.id}" value="${(r?.lines.find(l=>l.id===i.id)?.qty/100)||''}"></label>`).join('');
 return '<h2>Fichas técnicas</h2><p>Informe as quantidades por lote. O preço cobre o custo do lote, as taxas e a margem alvo. Use embalagem como insumo ou despesa, sem duplicar custos.</p>'+
 (inputs&&model.products.length?form('recipe',product(editing)+num('Rendimento (unidades)','yieldCount',r?.yieldCount||1,1,1)+num('Extras do lote (R$)','extra',r?fixed(r.extra):0,0)+num('Mão de obra (R$)','labor',fixed(r?.labor||0),0)+num('Água, gás e energia (R$)','energy',fixed(r?.energy||0),0)+num('Embalagem (R$)','packaging',fixed(r?.packaging||0),0)+num('Taxas sobre venda (%)','rate',fixed(r?.rate||0),0)+num('Margem alvo (%)','margin',r?fixed(r.margin):30,0)+inputs+`<label>Modo de preparo<textarea name="notes" maxlength="2000">${esc(r?.notes||'')}</textarea></label>`,'Salvar e calcular'):'<p>Cadastre ingredientes e produtos para começar.</p>')+
 model.recipes.map(r=>box(r.name,`<p>${r.lines.map(l=>`${esc(l.name)} • ${l.qty/100} ${l.unit} • ${money(l.cost)}`).join('<br>')}</p><p>${esc(r.notes)}</p><p>Lote ${money(r.batch)} • ${r.yieldCount} unidades • Custo unitário ${money(r.unit)}</p>
 <p>Preço mínimo ${money(r.floor)} • Desconto máximo sem prejuízo ${r.price?Math.max(0,(1-r.floor/r.price)*100).toFixed(1):'—'}% • Preço sugerido <strong>${money(r.suggested)}</strong> para ${r.margin/100}% de margem</p>`+(r.price?`<p>Atual ${money(r.price)} • Resultado unitário ${money(r.price-r.unit-Math.round(r.price*(r.rate||0)/10000))} • Margem ${((1-r.unit/r.price-(r.rate||0)/10000)*100).toFixed(1)}%</p>`+btn('Editar ficha','edit',r.product)+btn('Aplicar preço','price',r.product):'Produto removido'))).join('');
}
function finance(){
 const rows=model.ledger.filter(i=>i.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date));
 const sum=sign=>rows.reduce((s,i)=>s+Math.max(0,sign*i.amount),0);
 return '<h2>Financeiro</h2><p>Inclui vendas online pagas pela data de pagamento ou criação e encomendas recebidas. Lance apenas outros movimentos. Valores brutos, sem dedução automática de taxas.</p>'+
 box('A receber • pagamento na entrega',money(doorOrders.reduce((s,o)=>s+o.total,0)))+box('A receber • encomendas',money(model.jobs.reduce((s,j)=>s+outstanding(j),0)))+field('Mês','month',month,'month')+`<div class="k-grid">${box('Entradas',money(sum(1)))}${box('Saídas',money(sum(-1)))}${box('Saldo',money(sum(1)-sum(-1)))}</div>`+
 form('entry',choose('Movimento','kind',[['out','Despesa'],['in','Receita']])+field('Descrição','name')+num('Valor (R$)','amount')+field('Data','date',today(),'date'),'Registrar movimento')+
 (rows.map(i=>`<div class="k-row"><span>${br(i.date)} • ${esc(i.name)}</span><strong>${money(i.amount)}</strong>${i.id&&!i.reversal&&!i.reversed?btn('Estornar','reverse',i.id):''}</div>`).join('')||empty);
}
const pairs=rows=>rows.map(i=>[i.id,i.name]);
const select=(title,key,rows)=>choose(title,key,pairs(rows));
const fold=(title,html)=>`<details class="op-fold"><summary>${esc(title)}</summary>${html}</details>`;
const qty=(n,u)=>`${(n/100).toLocaleString('pt-BR',{maximumFractionDigits:2})} ${esc(u)}`;
const check=(title,key,on=false)=>`<label class="op-check"><input type="checkbox" name="${key}" ${on?'checked':''}>${title}</label>`;
const hidden=id=>`<input type="hidden" name="id" value="${esc(id)}">`;
const by=(rows,id)=>rows.find(i=>i.id===id);
const unpriced=j=>!j.received&&j.status!=='Cancelada';
const outstanding=j=>unpriced(j)?j.total-(j.deposit||0):0;
function stock(){
 const items=model.inventory;
 const batches=model.lots.filter(l=>l.left);
 const purchase=items.length&&model.vendors.length?form('purchase',
 select('Ingrediente ou embalagem','item',items)+select('Fornecedor','vendor',model.vendors)+
 field('Lote','code')+field('Validade','expires','','date')+num('Quantidade','qty')+
 choose('Unidade da compra','unit',['g','kg','ml','L','un'].map(v=>[v,v]))+num('Total da compra (R$)','price')+
 check('Registrar saída no caixa hoje','paid',true),'Dar entrada no lote'):'<p>Cadastre um insumo em Ingredientes e um fornecedor em Fornecedores.</p>';
 return '<h2>Estoque e compras</h2><p>Os pedidos com ficha reservam lotes válidos em ordem de produção. A baixa acontece ao iniciar a produção. Entradas atualizam o custo da ficha.</p>'+
 fold('+ Entrada de compra',purchase)+
 (items.length?fold('Estoque mínimo',form('minimum',select('Insumo','item',items)+num('Mínimo em g, ml ou un','minimum',0,0),'Definir mínimo')):'')+
 (batches.length?fold('Registrar perda',form('loss',choose('Lote','lot',batches.map(l=>[l.id,by(items,l.item).name+' • '+l.code+' • '+qty(l.left,by(items,l.item).unit)]))+num('Quantidade na unidade base','qty')+field('Motivo','reason'),'Baixar perda')):'')+
 box('Lista de compras',items.filter(i=>i.buy).map(i=>`<p>${esc(i.name)} <strong>${qty(i.buy,i.unit)}</strong> • falta para produção ${qty(i.missing,i.unit)}</p>`).join('')||'<p>Nenhuma falta prevista.</p>')+
 '<div class="op-grid">'+items.map(i=>box(i.name,`<strong>${qty(i.available,i.unit)} livres</strong><p>Em estoque ${qty(i.onHand,i.unit)} • Reservado ${qty(i.reserved,i.unit)} • Mínimo ${qty(i.minimum||0,i.unit)}</p>`+
 batches.filter(l=>l.item===i.id).sort((a,b)=>a.expires.localeCompare(b.expires)).map(l=>`<p>${esc(l.code)} • ${qty(l.left,i.unit)} • ${l.expires<today()?'Vencido':'Validade'} ${br(l.expires)}</p>`).join(''))).join('')+'</div>'+
 fold('Histórico de perdas',model.losses.slice().reverse().map(l=>`<p>${br(l.date)} • ${esc(l.name)} • ${qty(l.qty,l.unit)} • ${esc(l.reason)} • ${money(l.value)}</p>`).join('')||empty);
}
const contactForm=key=>form(key,field('Nome','name')+field('Contato','contact'),'Cadastrar');
function vendors(){
 return '<h2>Fornecedores</h2>'+contactForm('vendor')+
 model.vendors.map(v=>box(v.name,`<p>${esc(v.contact)}</p>`)).join('')+
 '<h3>Comparar compras por unidade</h3>'+model.ingredients.map(i=>{
 const lots=model.lots.filter(l=>l.item===i.id).sort((a,b)=>a.price/a.qty-b.price/b.qty);
 return lots.length?box(i.name,lots.map(l=>`<p>${esc(by(model.vendors,l.vendor).name)} • ${br(l.date)} • ${money(l.price)} por ${qty(l.qty,i.unit)} • R$ ${(l.price/l.qty).toFixed(4).replace('.',',')}/${esc(i.unit)}</p>`).join('')):'';
 }).join('');
}
let doorOrders=[];
function delivery(){
 const routes=model.jobs.filter(j=>j.mode==='delivery'&&!['Cancelada','Entregue'].includes(j.status)).sort((a,b)=>(a.due+a.time).localeCompare(b.due+b.time));
 return '<h2>Pagamentos na entrega</h2>'+(doorOrders.map(orderCard).join('')||'<p>Sem cobranças pendentes.</p>')+'<h2>Entregas programadas</h2>'+fold('Regiões e frete',form('zone',field('Bairro ou região','name')+num('Frete em R$','fee',0,0),'Salvar região')+model.zones.map(z=>`<p>${esc(z.name)} • ${money(z.fee)}</p>`).join(''))+
 fold('Entregadores',contactForm('driver')+model.drivers.map(d=>`<p>${esc(d.name)} • ${esc(d.contact)}</p>`).join(''))+
 fold('Capacidade • zero significa sem limite',form('limits',num('Unidades por dia de produção','capacity',model.capacity||0,0,1)+num('Entregas por hora','slotLimit',model.slotLimit||0,0,1),'Salvar limites'))+
 (routes.map(j=>box(`${br(j.due)} às ${j.time} • ${j.customer}`,`<p>${esc(j.address)} • ${esc(j.zone)} • ${money(j.freight)}<br>${esc(j.contact)} • ${esc(j.status)} • ${esc(j.driver||'Sem entregador')}</p>`+
 (j.attempts||[]).map(a=>`<p>${esc(new Date(a.at).toLocaleString('pt-BR'))} • ${esc(a.note)}</p>`).join('')+
 (j.status==='Em rota'?form('attempt',hidden(j.id)+field('Recebedor ou motivo da tentativa','note')+check('Entrega concluída','success'),'Registrar tentativa'):
 (model.drivers.length?form('assign',hidden(j.id)+select('Entregador','driver',model.drivers),'Atribuir'):'<p>Cadastre um entregador.</p>')+
 (j.status==='Pronta'&&j.driver?btn('Iniciar rota','dispatch',j.id):'')))).join('')||empty);
}
function production(){
 const open=model.jobs.filter(j=>!['Cancelada','Entregue'].includes(j.status)).sort((a,b)=>a.production.localeCompare(b.production));
 const needed=new Map();
 for(const j of open)for(const l of j.plan||[])needed.set(l.id,(needed.get(l.id)||0)+l.qty);
 return '<h2>Ordens de produção</h2>'+box('Separar para as próximas receitas',[...needed].map(([id,n])=>{const i=by(model.ingredients,id);return `<p>${esc(i.name)} • ${qty(n,i.unit)}</p>`}).join('')||empty)+
 (open.map(j=>box(`${br(j.production)} • ${j.qty} × ${j.product}`,`<p>${esc(j.customer)} • ${esc(j.status)} • ${esc(j.notes)}</p>`+
 (!j.materials?'<p>Pedido manual sem ficha vinculada. Atualize a etapa pela Agenda.</p>':
 `<p>${esc(j.instructions)}</p>`+(j.plan||j.materials).map(l=>`<p>${esc(l.name)} • ${qty(l.qty,l.unit)} ${l.missing?' • Faltam '+qty(l.missing,l.unit):''}</p>`).join('')+
 (j.status==='Agendada'?btn('Iniciar e baixar insumos','start',j.id):'')+
 (j.status==='Em produção'?form('checklist',hidden(j.id)+check('Produção conferida','checked',j.checked)+check('Embalagem conferida','packed',j.packed)+field('Validade','expires',j.expires||j.due,'date')+field('Conservação','storage',j.storage),'Salvar checklist')+(j.packed&&j.checked?btn('Marcar pronta','ready',j.id):''):'')+
 (j.packed&&j.checked?btn('Imprimir etiqueta','print',j.id):'')))).join('')||empty);
}
function customers(){
 const people=new Map();
 for(const j of model.jobs){if(j.contact==='—')continue;if(!people.has(j.contact))people.set(j.contact,[]);people.get(j.contact).push(j);}
 return '<h2>Clientes de encomendas</h2>'+([...people].map(([contact,jobs])=>box(jobs.at(-1).customer,`<p>${esc(contact)} • Em aberto ${money(jobs.reduce((s,j)=>s+outstanding(j),0))}</p>`+jobs.slice().reverse().map(j=>`<p>${br(j.due)} • ${esc(j.product)} × ${j.qty} • ${money(j.total)} • ${esc(j.status)} • ${esc(j.channel||'Manual')}</p>`).join(''))).join('')||empty);
}
function labelPrint(j){
 const sheet=document.createElement('section');sheet.id='op-print';
 sheet.innerHTML=`<h2>${esc(j.product)}</h2><p>Lote ${esc(j.id.slice(0,8))} • Fabricação ${br(j.started)} • Validade ${br(j.expires)}</p><p>Ingredientes e insumos: ${j.materials.map(l=>esc(l.name)).join(', ')}</p><p>Alérgenos: ${esc(j.allergens||'Verificar no cadastro')}</p><p>${esc(j.storage)}</p>`;
 document.body.append(sheet);window.print();sheet.remove();
}
function counter(){
 const available=model.products.filter(p=>p.active&&p.stock>0);
 return '<h2>Pronta entrega</h2><p>Registre somente vendas já recebidas. A venda baixa o estoque de produtos prontos e entra no caixa uma vez. Não gera nova produção nem cobrança.</p>'+
 (available.length?form('counter',choose('Produto','product',available.map(p=>[p.id,p.name+' • '+money(p.price)+' • estoque '+p.stock]))+
 num('Quantidade','qty',1,1,1)+choose('Recebido por','method',['Pix','Cartão','Dinheiro'].map(x=>[x,x]))+
 '<label>Cliente (opcional)<input name="customer"></label><label>Contato (opcional)<input name="contact"></label>','Registrar venda paga'):'<p>Sem estoque disponível para pronta entrega.</p>')+
 model.jobs.filter(j=>j.channel==='PDV').slice().reverse().map(j=>box(j.product,`<p>${br(j.completed)} • ${j.qty} un. • ${money(j.total)} • ${esc(j.method)}</p>`)).join('');
}
function quotes(){
 return '<h2>Orçamentos para retirada</h2><p>O cliente recebe um link privado para aprovar e acompanhar o pedido. A aprovação valida a capacidade e inclui a encomenda na agenda. Apenas a descrição abaixo será compartilhada.</p>'+
 form('quote',field('Cliente','customer')+field('Contato','contact')+product()+
 num('Unidades para a produção','qty',1,1,1)+choose('Preço por','basis',['kg','fatia','convidado','unidade'].map(x=>[x,x]))+
 num('Quantidade para cobrança','count',1)+num('R$ por medida','unitPrice')+num('Adicional ou urgência (R$)','surcharge',0,0)+
 field('Válido até','valid',today(),'date')+field('Produção','production',today(),'date')+field('Retirada','due',today(),'date')+
 '<label>Detalhes públicos: sabor, tamanho, recheio, cobertura<textarea name="description" maxlength="500" required></textarea></label>','Gerar proposta')+
 model.quotes.slice().reverse().map(q=>box(`${q.customer} • ${q.product}`,`<p>${esc(q.description)}<br>${q.count/100} × ${money(q.unit)}/${esc(q.basis)} + ${money(q.extra)} • <strong>${money(q.total)}</strong><br>${esc(q.status)} • Válido até ${br(q.valid)}</p>`+
 (q.status==='Retirada'?'':btn('Copiar link privado','link',q.token))+
 (q.status==='Proposta'?btn('Retirar proposta','withdrawQuote',q.id):''))).join('');
}

function reportPdf(title,data){
 // A4 landscape, built-in PDF fonts and ASCII-only streams for byte-accurate offsets.
 function literal(value){
  return [...String(value).normalize('NFC')].map(c=>{
    const code=({'•':149,'—':151,'–':150,'“':147,'”':148,'’':146,'…':133})[c]||c.codePointAt(0);
    if(code>255)return '?';
    return code<32||code>126||'()\\'.includes(c)?'\\'+code.toString(8).padStart(3,'0'):c;
  }).join('');
 }
 const objects=['','<< /Type /Catalog /Pages 2 0 R >>','',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const pages=[],width=780/data.headers.length;
 const ctx=document.createElement('canvas').getContext('2d');
 ctx.font='bold 9px Arial';
 function wrap(v,limit){
  const out=[];let line='';
  for(const c of String(v)){
   if(c==='\n'||ctx.measureText(line+c).width>limit-14){out.push(line);line='';}
   if(c!=='\n')line+=c;
  }
  out.push(line);return out;
 }
 let stream='',y=0;
 function draw(x,y,text,size=9,bold=false,color='.19 .13 .14'){
  stream+=`BT ${color} rg /F${bold?2:1} ${size} Tf ${x.toFixed(2)} ${y} Td (${literal(text)}) Tj ET\n`;
 }
 function start(){
  stream='';draw(31,554,title,20,true,'.52 .17 .28');
  draw(31,532,data.period.slice(0,105),10);
  draw(31,514,data.summary,11,true);
  draw(710,554,'Página '+(pages.length+1),10);
  stream+='.52 .17 .28 rg 31 463 780 36 re f\n';
  data.headers.forEach((v,i)=>wrap(v,width).forEach((s,j)=>draw(36+i*width,482-j*11,s,9,true,'1 1 1')));
  y=448;
 }
 function finish(){
  const id=objects.length;
  pages.push(id+' 0 R');
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`,
   `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
 }
 start();
 for(const row of data.rows){
  const cells=row.map(v=>wrap(v,width));
  const lines=Math.max(...cells.map(c=>c.length));
  if(y-lines*12<30&&y<448){finish();start();}
  for(let n=0;n<lines;n++){
   if(y<32){finish();start();}
   cells.forEach((c,i)=>{if(c[n])draw(36+i*width,y,c[n]);});
   y-=12;
  }
  stream+=`.89 .84 .84 RG 31 ${y+4} m 811 ${y+4} l S\n`;y-=12;
 }
 finish();
 objects[2]=`<< /Type /Pages /Kids [${pages.join(' ')}] /Count ${pages.length} >>`;
 let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n';
 for(let i=1;i<objects.length;i++){
  xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
  pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;
 }
 const startXref=pdf.length;
 pdf+=`xref\n0 ${objects.length}\n${xref}trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;
 return new Blob([pdf],{type:'application/pdf'});
}
let reportKey='Ingredientes',reportStart='',reportEnd='',reportQuery='',reportOrders=[],reportEvents=[];
function definitions(){
 const m=model;
 const day=v=>new Date(v).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
 const item=id=>by(m.ingredients,id)||{name:'Removido',unit:''};
 const type=(headers,rows,dated=false,total=-1)=>({headers:headers.split('|'),rows,dated,total});
 const paid=j=>j.received?j.total:j.deposit||0;
 const jobs=m.jobs.filter(j=>j.channel!=='PDV');
 const clients=new Map();
 for(const j of m.jobs){
   if(!j.contact||j.contact==='—'||j.status==='Cancelada')continue;
   const c=clients.get(j.contact)||[j.customer,j.contact,0,0,0];
   c[2]++;c[3]+=paid(j);c[4]+=outstanding(j);clients.set(j.contact,c);
 }
 return {
 'Ingredientes':type('Nome|Compra|Custo|Base|Custo por unidade',m.ingredients.map(i=>[i.name,i.measure?i.measure.quantity+' '+i.measure.unit:qty(i.qty,i.unit),money(i.price),qty(i.qty,i.unit),'R$ '+(i.price/i.qty).toFixed(5).replace('.',',')+'/'+i.unit])),
 'Produtos':type('Produto|Situação|Estoque|Preço',m.products.map(p=>[p.name,p.active?'Ativo':'Pausado',p.stock,money(p.price)])),
 'Pedidos online':type('Criação|Código|Situação|Modalidade|Pagamento|Troco|Total',reportOrders.map(o=>[day(o.createdAt),o.id,statuses[o.status]||o.status,o.fulfillment==='delivery'?'Entrega':'Retirada',(o.payOnDelivery?'Na entrega • ':'Online • ')+(paymentNames[o.method]||'—'),money(o.changeDue||0),money(o.total)]),true),
 'Encomendas':type('Entrega|Cliente|Produto|Qtd.|Etapa|Total|Recebido|Saldo',jobs.map(j=>[j.due,j.customer,j.product,j.qty,j.status,money(j.total),money(paid(j)),money(outstanding(j))]),true),
 'Orçamentos':type('Validade|Cliente|Produto|Situação|Total',m.quotes.map(q=>[q.valid,q.customer,q.product,q.status==='Proposta'&&q.valid<today()?'Expirada':q.status,money(q.total)]),true),
 'PDV':type('Venda|Produto|Qtd.|Pagamento|Valor',m.jobs.filter(j=>j.channel==='PDV').map(j=>[j.completed,j.product,j.qty,j.method,j.total]),true,4),
 'Produção':type('Produção|Entrega|Produto|Qtd.|Situação|Embalado|Custo',jobs.map(j=>[j.production,br(j.due),j.product,j.qty,j.status,j.packed?'Sim':'Não',j.cost==null?'—':money(j.cost)]),true),
 'Fichas técnicas':type('Produto|Rendimento|Ingrediente|Quantidade|Custo',m.recipes.flatMap(r=>r.lines.map(l=>[r.name,r.yieldCount,l.name,qty(l.qty,l.unit),money(l.cost)]))),
 'Precificação':type('Produto|Custo|Preço mínimo|Sugerido|Atual|Margem',m.recipes.map(r=>[r.name,money(r.unit),money(r.floor),money(r.suggested),r.price?money(r.price):'—',r.price?((1-r.unit/r.price-(r.rate||0)/10000)*100).toFixed(2).replace('.',',')+'%':'—'])),
 'Estoque':type('Insumo|Válido|Reservado|Livre|Mínimo|Comprar',m.inventory.map(i=>[i.name,...[i.onHand,i.reserved,i.available,i.minimum||0,i.buy].map(n=>qty(n,i.unit))])),
 'Compras':type('Compra|Fornecedor|Insumo|Lote|Quantidade|Valor',m.lots.map(l=>[l.date,by(m.vendors,l.vendor)?.name,item(l.item).name,l.code,qty(l.qty,item(l.item).unit),l.price]),true,5),
 'Validades':type('Validade|Insumo|Lote|Saldo|Situação',m.lots.filter(l=>l.left).map(l=>[l.expires,item(l.item).name,l.code,qty(l.left,item(l.item).unit),l.expires<today()?'Vencido':'Válido']),true),
 'Perdas':type('Data|Insumo|Motivo|Quantidade|Valor',m.losses.map(l=>[l.date,l.name,l.reason,qty(l.qty,l.unit),l.value]),true,4),
 'Fornecedores':type('Fornecedor|Contato|Compras|Total',m.vendors.map(v=>{const lots=m.lots.filter(l=>l.vendor===v.id);return [v.name,v.contact,lots.length,lots.reduce((n,l)=>n+l.price,0)]}),false,3),
 'Delivery':type('Entrega|Hora|Cliente|Região|Entregador|Situação|Frete',jobs.filter(j=>j.mode==='delivery').map(j=>[j.due,j.time,j.customer,j.zone,j.driver||'—',j.status,money(j.freight)]),true),
 'Clientes':type('Cliente|Contato|Compras|Recebido|Em aberto',[...clients.values()].map(c=>[...c.slice(0,3),money(c[3]),money(c[4])])),
 'Financeiro':type('Data|Lançamento|Valor',m.ledger.map(l=>[l.date,l.name,l.amount]),true,2),
 'A receber':type('Vencimento previsto|Cliente|Produto|Saldo',jobs.filter(outstanding).map(j=>[j.due,j.customer,j.product,outstanding(j)]).concat(doorOrders.map(o=>[day(o.createdAt),o.customer.name,'Entrega • '+paymentNames[o.method],o.total])),true,3),
 'Atividade':type('Data|Hora|Usuário|Ação',reportEvents.map(e=>[day(e.at),new Date(e.at).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'}),e.actor,e.action]),true)
 };
}
let cachedReports;
function reports(){
 cachedReports=definitions();
 const source=cachedReports[reportKey];
 const period=source.dated?`<label>De<input name="start" type="date" value="${esc(reportStart)}"></label><label>Até<input name="end" type="date" value="${esc(reportEnd)}"></label>`:'';
 return `<h2>Relatórios</h2><div class="k-grid">${choose('Relatório','reportKey',Object.keys(cachedReports).map(n=>[n,n]),reportKey)}${period}<label>Buscar<input type="search" name="query" placeholder="Filtrar registros" value="${esc(reportQuery)}"></label></div>
 <div class="k-row">${btn('Baixar PDF','pdf')}${btn('Exportar CSV','csv')}${btn('Imprimir','paper')}</div><div id="results">${table()}</div>`;
}
function filtered(){
 const {headers,rows,dated,total}=cachedReports[reportKey];
 const result=rows.filter(r=>!dated||((!reportStart||r[0]>=reportStart)&&(!reportEnd||r[0]<=reportEnd)))
 .map(r=>({amount:r[total],values:r.map((v,i)=>String(i===total?money(v):dated&&i===0?br(v):v??'—'))}))
 .filter(r=>r.values.join(' ').toLocaleLowerCase('pt-BR').includes(reportQuery.toLocaleLowerCase('pt-BR')));
 if(dated)result.sort((a,b)=>a.values[0].split('/').reverse().join('').localeCompare(b.values[0].split('/').reverse().join('')));
 const summary=result.length+' registros'+(total>=0?' • '+(reportKey==='Financeiro'?'Saldo':'Total')+': '+money(result.reduce((s,r)=>s+r.amount,0)):'');
 const period=dated?(reportStart?br(reportStart):'Início')+' a '+(reportEnd?br(reportEnd):'hoje e datas futuras'):'Posição atual';
 return {headers,rows:result.map(r=>r.values),summary,period:period+(reportQuery?' • Busca: '+reportQuery:'')};
}
function table(){
 const d=filtered();
 return `<h3>${esc(reportKey)}</h3><p>${esc(d.period)} • ${esc(d.summary)}</p><div class="report-scroll"><table><thead><tr>${d.headers.map(v=>'<th>'+esc(v)+'</th>').join('')}</tr></thead><tbody>${d.rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
}
function exportRows(op){
 const d=filtered();
 if(op==='paper'){
  const sheet=document.createElement('section');sheet.id='report-print';sheet.innerHTML=table();
  document.body.append(sheet);window.print();sheet.remove();return;
 }
 const csvCell=value=>'"'+(/^[\s\u0000-\u001f]*[=+\-@]/.test(value)?"'":'')+value.replaceAll('"','""')+'"';
 const blob=op==='pdf'?reportPdf(reportKey,d):new Blob(['\uFEFF'+[d.headers,...d.rows].map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=reportKey+'-'+today()+'.'+op;
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
host.addEventListener('input',e=>{
 if(page!=='Relatórios')return;
 const t=e.target;
 if(t.name==='reportKey'){reportKey=t.value;reportQuery='';render();return;}
 if(t.name==='query')reportQuery=t.value;
 if(t.name==='start')reportStart=t.value;
 if(t.name==='end')reportEnd=t.value;
 $('#results').innerHTML=table();
});

const pages={'Relatórios':reports,'Agenda':agenda,'Orçamentos':quotes,'PDV':counter,'Produção':production,'Estoque':stock,'Fornecedores':vendors,'Delivery':delivery,'Clientes':customers,'Ingredientes':ingredients,'Fichas e preços':recipes,'Financeiro':finance};
function render(){
 host.innerHTML='<div class="op-refresh">'+btn('Atualizar','reload')+'</div>'+pages[page]();
}
async function load(body){
 if(busy)return;
 busy=true;
 try{
  model=await api(endpoint,body?{method:'POST',body:JSON.stringify({...body,version:model.version})}:{});

  if(['Delivery','Financeiro','Relatórios'].includes(page)){
    const result=await api('/api/admin/orders');
    doorOrders=result.orders.filter(o=>o.status==='delivery_pending');
  }
  if(page==='Relatórios'){
    const details=await api('/api/admin/report-data');
    reportOrders=details.orders;reportEvents=details.events;
  }
  if(['price','counter'].includes(body?.action))await dashboard();
  editing='';render();
  if(body)toast('Alterações salvas.');
 }catch(e){toast(e.message);if(body?.action==='status')render();}
 finally{busy=false;}
}
$$('[data-section]').forEach(link=>link.addEventListener('click',()=>{
 if(link.hidden)return;
 page=link.dataset.section;editing='';day='';month=today().slice(0,7);
 host.textContent='Carregando…';load();
}));
host.onchange=e=>{
 const t=e.target;
 if(t.name==='unit'&&t.form?.dataset.action==='ingredient')changeMeasure(t.form);
 if(t.name==='day'){day=t.value;render();}
 if(t.name==='month'){month=t.value;render();}
 if(t.dataset.job){
   if(['Em produção','Cancelada'].includes(t.value)&&!confirm('Alterar etapa? A produção consome os lotes reservados. O cancelamento após a baixa registra perda.'))return render();
   load({action:'status',id:t.dataset.job,status:t.value});
 }
 if(t.name==='product'&&page==='Fichas e preços'){editing=t.value;render();}
};
host.onclick=e=>{
 const t=e.target.closest('[data-op]');if(!t||busy)return;
 const {op,id}=t.dataset;
 if(op==='link'){
   navigator.clipboard.writeText(location.origin+'/#pedido='+id).then(()=>toast('Link privado copiado. Envie apenas ao cliente.')).catch(()=>prompt('Copie o link privado',location.origin+'/#pedido='+id));return;
 }
 if(op==='withdrawQuote'){if(confirm('Retirar a proposta?'))load({action:op,id});return;}
 if(['pdf','csv','paper'].includes(op))return exportRows(op);
 if(op==='print')return labelPrint(by(model.jobs,id));
 if(op==='refund'){if(confirm('O sinal foi devolvido? Remover o recebimento do caixa?'))load({action:'payment',id,date:null});return;}
 if(['start','ready','dispatch'].includes(op)){
   if(op==='start'&&!confirm('Confirmar consumo dos lotes reservados?'))return;
   return load({action:'status',id,status:{start:'Em produção',ready:'Pronta',dispatch:'Em rota'}[op]});
 }
 if(op==='reload')return load();

 if(op==='edit')editing=id;
 if(op==='all')day='';
 if(op==='payment'){
  const j=model.jobs.find(j=>j.id===id);
  if(confirm(j.received?'Remover este recebimento do financeiro?':'Confirmar recebimento de '+money(outstanding(j))+' hoje?'))load({action:op,id,date:j.received?null:today()});
  return;
 }
 if(op==='price'){
  const r=model.recipes.find(r=>r.product===id);
  if(confirm('Alterar o preço de '+r.name+' na loja para '+money(r.suggested)+'?'))load({action:op,product:id,price:r.price});
  return;
 }
 if(op==='reverse'){if(confirm('Estornar este movimento hoje?'))load({action:op,id,date:today()});return;}
 render();host.scrollIntoView({block:'start'});
};
host.onsubmit=e=>{
 e.preventDefault();
 const action=e.target.dataset.action,f=Object.fromEntries(new FormData(e.target));
 const b={action,...f};
 for(const key of ['deposit','labor','energy','packaging','rate','minimum','fee'])if(key in f)b[key]=amount(f[key]);
 if(action==='counter'){
   b.qty=+f.qty;b.price=by(model.products,f.product).price;
   if(!confirm('Confirmar recebimento de '+money(b.qty*b.price)+' e baixar o estoque?'))return;
 }
 if(action==='quote'){b.qty=+f.qty;b.count=amount(f.count);b.surcharge=amount(f.surcharge);b.unitPrice=amount(f.unitPrice);}
 if(action==='purchase'){b.qty=amount(f.qty);b.price=amount(f.price);b.paid=!!f.paid;}
 if(action==='loss')b.qty=amount(f.qty);
 if(action==='limits'){b.capacity=+f.capacity;b.slotLimit=+f.slotLimit;}
 if(action==='checklist'){b.checked=!!f.checked;b.packed=!!f.packed;}
 if(action==='attempt')b.success=!!f.success;
 if(action==='ingredient')Object.assign(b,{id:editing,price:amount(f.price),quantityText:f.qty,equivalent:f.equivalent?amount(f.equivalent):undefined});
 if(action==='recipe'){
  if(model.recipes.some(r=>r.product===f.product)&&!confirm('Substituir a ficha deste produto?'))return;
  Object.assign(b,{yieldCount:+f.yieldCount,extra:amount(f.extra),margin:amount(f.margin),
    lines:model.ingredients.map(i=>({id:i.id,qty:amount(f['i'+i.id])})).filter(l=>l.qty)});
 }
 if(action==='job'){b.qty=+f.qty;b.price=model.products.find(p=>p.id===f.product).price;day=f.production;}
 if(action==='entry'){b.amount=amount(f.amount);month=f.date.slice(0,7);}
 load(b);
};
})();
const report=$('#tab-insights');
let reportRequest=0;
async function showInsights(period=''){
  const request=++reportRequest;
  report.textContent='Calculando indicadores…';
  try{
    const d=await api('/api/admin/insights?month='+encodeURIComponent(period));
    if(request!==reportRequest)return;
    const row=(name,value)=>'<li><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong></li>';
    const card=(title,value,note)=>'<article><span>'+title+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>';
    const list=(title,rows,note)=>'<article><h3>'+title+'</h3><ul>'+(rows||'<li>'+esc(note)+'</li>')+'</ul></article>';
    const peak=Math.max(1,...d.chart.map(m=>m.amount));
    const chart=d.chart.map(m=>{
      const label=new Date(m.month+'-15').toLocaleDateString('pt-BR',{month:'short'});
      return '<li><span>'+esc(label)+'</span><meter min="0" max="'+peak+'" value="'+m.amount+'"></meter><strong>'+money(m.amount)+'</strong></li>';
    }).join('');
    report.innerHTML=`
      <div class="ins-head"><div><small>${esc(d.company)}</small><h2>Visão geral</h2></div>
      <label>Mês de referência <input type="month" min="2000-01" max="2099-12" value="${d.month}"></label>
      <button class="button secondary" type="button">Atualizar</button></div>
      <div class="ins-kpi">
      ${card('Vendas recebidas',money(d.revenue),'Loja e encomendas')}
      ${card('Pedidos pagos',d.count,'No mês selecionado')}
      ${card('Ticket médio',money(d.ticket),'Por pedido pago')}
      ${card('Saldo do mês',money(d.balance),'Saídas: '+money(d.expenses))}
      </div>
      <p>Valores brutos por recebimento ou criação da venda paga. O saldo inclui lançamentos manuais. O lucro líquido depende do registro de custos e taxas.</p>
      <div class="ins-panels">
      <article class="ins-chart"><h3>Vendas em seis meses</h3><ul>${chart}</ul></article>
      ${list('Mais vendidos',d.ranking.map(([name,n])=>row(name,n+' un.')).join(''),'Sem vendas no mês.')}
      ${list('Canais de venda',d.channels.map(c=>row(c.name,money(c.amount))).join(''))}
      </div>
      <div class="ins-panels">
      ${list('Resultado por produto • encomendas entregues e pagas',d.margins.map(([n,v])=>row(n,money(v))).join(''),'Sem entregas com custo registrado.')}
      ${list('Indicadores do mês',row('Perdas registradas',money(d.waste))+row('Recompra em encomendas',d.repeat==null?'Sem dados':d.repeat+'%'))}
      </div>
      <h2>Operação agora</h2>
      <div class="ins-panels">
      ${list('Pedidos e encomendas',row('Aguardando pagamento',d.pending)+d.stages.map(s=>row(s.name,s.count)).join('')+row('Para hoje',d.due)+row('Em atraso',d.late)+row('Entregas agendadas',d.scheduled)+row('Insumos para comprar',d.low))}
      ${list('Próximas produções e atrasos',d.calendar.map(c=>row(c.date.split('-').reverse().join('/'),c.units+' un. • '+c.count+' enc.')).join(''),'Sem produção em aberto.')}
      ${list('Revisar preços',row('Ativos sem ficha',d.noRecipe)+d.losses.map(r=>row(r.name,'−'+money(r.loss)+'/un.')).join('')+(d.losses.length?'':row('Abaixo do custo','Nenhum')))}
      </div>
      ${d.events?.length?'<details><summary>Atividade recente da gestão</summary>'+list('Alterações',d.events.map(e=>row(new Date(e.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),e.actor+' • '+e.action)).join(''))+'</details>':''}
    `;
    report.querySelector('input').onchange=e=>showInsights(e.target.value);
    report.querySelector('button').onclick=()=>showInsights(report.querySelector('input').value);
  }catch(e){if(request===reportRequest)report.textContent=e.message;}
}
