const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let products=[],categories=[],settings={},paymentsReady=false,timer;
const statuses={creating:'Preparando checkout',pending:'Aguardando pagamento',paid:'Pago',rejected:'Não aprovado',cancelled:'Cancelado',refunded:'Reembolsado',charged_back:'Contestado',in_mediation:'Em análise'};
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4000);}
function error(id,e){$(id).textContent=e.message;$(id).hidden=false;}
async function api(path,options={}){const response=await fetch(path,{...options,headers:{'Content-Type':'application/json','X-Shop-Request':'1',...options.headers}});const data=await response.json();if(!response.ok){if(response.status===401&&path!=='/api/login')loginView();throw new Error(data.error||'Não foi possível salvar.');}return data;}
function loginView(){reportRequest++;$('#tab-insights').replaceChildren();$('#tab-kitchen').replaceChildren();$('#login-panel').hidden=false;$('#dashboard').hidden=true;$('#logout').hidden=true;}
async function dashboard(){
  const {viewer}=await api('/api/session');
  const entering=$('#dashboard').hidden;
  $$('[data-tab]').forEach(t=>t.hidden=viewer&&t.dataset.tab!=='insights');
  if(viewer){
    $('#login-panel').hidden=true;$('#dashboard').hidden=false;$('#logout').hidden=false;
    $('#admin-notice').hidden=true;$('[data-tab="insights"]').click();return;
  }
  if(entering)$('[data-tab="insights"]').click();
  const [catalog,config]=await Promise.all([api('/api/admin/products'),api('/api/admin/settings')]);products=catalog.products;categories=catalog.categories;settings=config.settings;paymentsReady=config.paymentsReady;$('#login-panel').hidden=true;$('#dashboard').hidden=false;$('#logout').hidden=false;renderProducts();renderSettings();}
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
$('#logout').onclick=async()=>{try{await api('/api/logout',{method:'POST',body:'{}'});location.reload();}catch(e){toast(e.message);}};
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
  const method=({pix:'PIX',boleto:'Boleto',credit:'Crédito',debit:'Débito'})[order.method];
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
    <p>${esc(method)} · ${order.fulfillment==='delivery'?'Entrega':'Retirada'}
      ${order.customer.address?`<br>${esc(order.customer.address)}`:''}
      ${order.customer.notes?`<br>Observações: ${esc(order.customer.notes)}`:''}</p>
    <div class="order-actions">
      <a class="button secondary" href="/api/admin/orders/${encodeURIComponent(order.id)}/receipt" target="_blank" rel="noopener" aria-label="Abrir via térmica do pedido ${code}">Via térmica ↗</a>
      <button class="button secondary" data-sync="${esc(order.id)}">Consultar pagamento</button>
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
  const tab=e.target.closest('[data-tab]');if(tab){$$('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===tab)));['insights','products','orders','settings','kitchen'].forEach(name=>$('#tab-'+name).hidden=name!==tab.dataset.tab);if(tab.dataset.tab==='insights')showInsights();if(tab.dataset.tab==='orders')orders().catch(e=>toast(e.message));return;}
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
const status=['Agendada','Em produção','Pronta','Entregue','Cancelada'];
function agenda(){
 const jobs=model.jobs.filter(j=>!day||j.production===day||j.due===day).sort((a,b)=>a.production.localeCompare(b.production));
 return `<h2>Agenda de produção</h2><p>Encomendas manuais, sem reserva de estoque. Registre aqui os pedidos confirmados pelo WhatsApp.</p>
 <details><summary>+ Nova encomenda</summary>${form('job',field('Cliente','customer')+field('Contato','contact')+product()+num('Quantidade','qty',1,1,1)+field('Produção','production',day||today(),'date')+field('Entrega','due',day||today(),'date')+'<label>Detalhes e horário<textarea name="notes" maxlength="500"></textarea></label>','Agendar encomenda')}</details>
 <div class="k-row">${field('Produção ou entrega','day',day,'date')}${btn('Todas as datas','all')}</div>`+
 (jobs.map(j=>box(`${br(j.production)} • ${j.qty} × ${j.product}`,`<p>${esc(j.customer)} • ${esc(j.contact)}<br>Entrega ${br(j.due)} • ${money(j.total)} • ${j.received?'Pago em '+br(j.received):'Sem recebimento'}<br>${esc(j.notes)}</p>
 <div class="k-row"><label>Etapa<select data-job="${j.id}">${options(status.map(s=>[s,s]),j.status)}</select></label>${j.status==='Cancelada'?'':btn(j.received?'Desfazer recebimento':'Receber hoje','payment',j.id)}</div>`)).join('')||empty);
}
function ingredients(){
 const i=model.ingredients.find(i=>i.id===editing);
 return '<h2>Ingredientes</h2><p>Use a mesma unidade na compra e na receita. Para um quilo, informe 1000 g.</p>'+
 form('ingredient',field('Ingrediente','name',i?.name)+choose('Unidade','unit',['g','ml','un'].map(v=>[v,v]),i?.unit)+num('Quantidade comprada','qty',i?.qty/100||'')+num('Preço da compra (R$)','price',i?fixed(i.price):''),i?'Atualizar custo':'Cadastrar ingrediente')+
 (i?btn('Cancelar edição','edit'):'')+model.ingredients.map(i=>box(i.name,`<p>${money(i.price)} por ${i.qty/100} ${i.unit} • R$ ${(i.price/i.qty).toFixed(4).replace('.',',')}/${i.unit}</p>`+btn('Editar','edit',i.id))).join('');
}
function recipes(){
 const r=model.recipes.find(r=>r.product===(editing||model.products[0]?.id));
 const inputs=model.ingredients.map(i=>`<label>${esc(i.name)} (${i.unit})<input type="number" min="0" step="0.01" name="i${i.id}" value="${(r?.lines.find(l=>l.id===i.id)?.qty/100)||''}"></label>`).join('');
 return '<h2>Fichas técnicas</h2><p>Informe as quantidades por lote. A sugestão divide o custo unitário por 1 menos a margem desejada. Inclua embalagem, mão de obra e demais despesas nos extras.</p>'+
 (inputs&&model.products.length?form('recipe',product(editing)+num('Rendimento (unidades)','yieldCount',r?.yieldCount||1,1,1)+num('Extras do lote (R$)','extra',r?fixed(r.extra):0,0)+num('Margem alvo (%)','margin',r?fixed(r.margin):30,0)+inputs+`<label>Modo de preparo<textarea name="notes" maxlength="2000">${esc(r?.notes||'')}</textarea></label>`,'Salvar e calcular'):'<p>Cadastre ingredientes e produtos para começar.</p>')+
 model.recipes.map(r=>box(r.name,`<p>${r.lines.map(l=>`${esc(l.name)} • ${l.qty/100} ${l.unit} • ${money(l.cost)}`).join('<br>')}</p><p>${esc(r.notes)}</p><p>Lote ${money(r.batch)} • ${r.yieldCount} unidades • Custo unitário ${money(r.unit)}</p>
 <p>Preço sugerido <strong>${money(r.suggested)}</strong> para ${r.margin/100}% de margem</p>`+(r.price?`<p>Atual ${money(r.price)} • Lucro unitário ${money(r.price-r.unit)} • Margem ${((1-r.unit/r.price)*100).toFixed(1)}%</p>`+btn('Editar ficha','edit',r.product)+btn('Aplicar preço','price',r.product):'Produto removido'))).join('');
}
function finance(){
 const rows=model.ledger.filter(i=>i.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date));
 const sum=sign=>rows.reduce((s,i)=>s+Math.max(0,sign*i.amount),0);
 return '<h2>Financeiro</h2><p>Inclui vendas online pagas pela data de pagamento ou criação e encomendas recebidas. Lance apenas outros movimentos. Valores brutos, sem dedução automática de taxas.</p>'+
 field('Mês','month',month,'month')+`<div class="k-grid">${box('Entradas',money(sum(1)))}${box('Saídas',money(sum(-1)))}${box('Saldo',money(sum(1)-sum(-1)))}</div>`+
 form('entry',choose('Movimento','kind',[['out','Despesa'],['in','Receita']])+field('Descrição','name')+num('Valor (R$)','amount')+field('Data','date',today(),'date'),'Registrar movimento')+
 (rows.map(i=>`<div class="k-row"><span>${br(i.date)} • ${esc(i.name)}</span><strong>${money(i.amount)}</strong>${i.id&&!i.reversal&&!i.reversed?btn('Estornar','reverse',i.id):''}</div>`).join('')||empty);
}
const pages={'Agenda':agenda,'Ingredientes':ingredients,'Fichas e preços':recipes,'Financeiro':finance};
function render(){
 host.innerHTML=`<div class="k-row">${Object.keys(pages).map(p=>p===page?`<strong>${p}</strong>`:btn(p,'page',p)).join('')}${btn('Atualizar','reload')}</div>`+pages[page]();
}
async function load(body){
 if(busy)return;
 busy=true;
 try{
  model=await api(endpoint,body?{method:'POST',body:JSON.stringify({...body,version:model.version})}:{});

  if(body?.action==='price')await dashboard();
  editing='';render();
  if(body)toast('Alterações salvas.');
 }catch(e){toast(e.message);if(body?.action==='status')render();}
 finally{busy=false;}
}
$('[data-tab="kitchen"]').addEventListener('click',()=>{month=today().slice(0,7);host.textContent='Carregando…';load();});
host.onchange=e=>{
 const t=e.target;
 if(t.name==='day'){day=t.value;render();}
 if(t.name==='month'){month=t.value;render();}
 if(t.dataset.job)load({action:'status',id:t.dataset.job,status:t.value});
 if(t.name==='product'&&page==='Fichas e preços'){editing=t.value;render();}
};
host.onclick=e=>{
 const t=e.target.closest('[data-op]');if(!t||busy)return;
 const {op,id}=t.dataset;
 if(op==='reload')return load();
 if(op==='page'){page=id;editing='';}
 if(op==='edit')editing=id;
 if(op==='all')day='';
 if(op==='payment'){
  const j=model.jobs.find(j=>j.id===id);
  if(confirm(j.received?'Remover este recebimento do financeiro?':'Confirmar recebimento integral de '+money(j.total)+' hoje?'))load({action:op,id,date:j.received?null:today()});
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
 if(action==='ingredient')Object.assign(b,{id:editing,price:amount(f.price),qty:amount(f.qty)});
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
      <h2>Operação agora</h2>
      <div class="ins-panels">
      ${list('Pedidos e encomendas',row('Aguardando pagamento',d.pending)+d.stages.map(s=>row(s.name,s.count)).join('')+row('Para hoje',d.due)+row('Em atraso',d.late))}
      ${list('Próximas produções e atrasos',d.calendar.map(c=>row(c.date.split('-').reverse().join('/'),c.units+' un. • '+c.count+' enc.')).join(''),'Sem produção em aberto.')}
      ${list('Revisar preços',row('Ativos sem ficha',d.noRecipe)+d.losses.map(r=>row(r.name,'−'+money(r.loss)+'/un.')).join('')+(d.losses.length?'':row('Abaixo do custo','Nenhum')))}
      </div>
      ${d.events?.length?'<details><summary>Atividade recente da gestão</summary>'+list('Alterações',d.events.map(e=>row(new Date(e.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),e.actor+' • '+e.action)).join(''))+'</details>':''}
    `;
    report.querySelector('input').onchange=e=>showInsights(e.target.value);
    report.querySelector('button').onclick=()=>showInsights(report.querySelector('input').value);
  }catch(e){if(request===reportRequest)report.textContent=e.message;}
}
