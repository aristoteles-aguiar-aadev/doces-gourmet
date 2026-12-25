import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
import {request as httpRequest} from 'node:http';

test('API protege painel, persiste produto e não inventa pagamento sem credencial',async()=>{
  const {createApp}=await import('../server.mjs');
  const directory=await mkdtemp(join(tmpdir(),'delicias-api-'));
  const app=await createApp({dataDir:directory,adminPassword:'senha-forte-de-teste',quiet:true});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.address().port}`;
  const call=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Shop-Request':'1',Origin:base,...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try{
    assert.equal((await call('/api/admin/products')).status,401);
    assert.equal((await call('/api/login',{password:'errada'})).status,401);
    assert.equal((await call('/api/login',{password:'senha-forte-de-teste'})).status,401);
    assert.equal((await call('/api/login',{username:'outro',password:'senha-forte-de-teste'})).status,401);
    const login=await call('/api/login',{username:'admin',password:'senha-forte-de-teste'});
    assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
    const product={name:'Teste de doce',category:'Brigadeiros',description:'',price:550,stock:3,active:true,image:'/marca.jpeg'};
    const saved=await call('/api/admin/products',product,cookie);assert.equal(saved.status,201);
    const {id}=await saved.json();
    const catalog=await(await call('/api/catalog')).json();assert.equal(catalog.products.find(p=>p.id===id).price,550);
    const csrf=await fetch(base+'/api/admin/products',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json',Origin:'https://outro.example'},body:JSON.stringify(product)});assert.equal(csrf.status,403);
    const checkout=await call('/api/checkout',{items:[{id,quantity:1}],fulfillment:'pickup',name:'Maria Silva',email:'maria@example.com',phone:'85999999999',method:'pix',key:'a'.repeat(32)});
    assert.equal(checkout.status,503);
    const orders=await(await call('/api/admin/orders',null,cookie)).json();assert.equal(orders.orders.length,0);
    const home=await fetch(base+'/');assert.equal(home.status,200);assert.match(await home.text(),/Dois Amores Doceria/);
    assert.equal((await fetch(base+'/data/loja.json')).status,404);
  }finally{await new Promise(resolve=>app.close(resolve));await rm(directory,{recursive:true,force:true});}
});

test('contas administrativas adicionais têm credenciais independentes',async(t)=>{
  const {createApp}=await import('../server.mjs');
  const directory=await mkdtemp(join(tmpdir(),'delicias-admins-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const app=await createApp({
    dataDir:directory,quiet:true,adminPassword:'senha-forte-de-teste',
    adminAccounts:JSON.stringify({'conta.um':'senha-de-teste-um','conta.dois':'senha-de-teste-dois'}),
  });
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  try {
    const base=`http://127.0.0.1:${app.address().port}`;
    const login=(username,password)=>fetch(base+'/api/login',{
      method:'POST',headers:{'Content-Type':'application/json','X-Shop-Request':'1'},
      body:JSON.stringify({username,password}),
    });
    assert.equal((await login('conta.um','senha-de-teste-dois')).status,401);
    for(const [username,password] of Object.entries({
      'conta.um':'senha-de-teste-um','conta.dois':'senha-de-teste-dois',admin:'senha-forte-de-teste',
    })){
      const response=await login(username,password);
      assert.equal(response.status,200,username);
      const cookie=response.headers.get('set-cookie').split(';')[0];
      assert.equal((await fetch(base+'/api/admin/products',{headers:{Cookie:cookie}})).status,200);
    }
  } finally {
    await new Promise(resolve=>app.close(resolve));
  }
});

test('relatório A4 por período e via térmica usam os itens registrados e exigem login',async(t)=>{
  const {createApp}=await import('../server.mjs');
  const {FileStore}=await import('../lib/store.mjs');
  const directory=await mkdtemp(join(tmpdir(),'delicias-relatorios-'));
  const store=new FileStore(directory);
  const app=await createApp({store,dataDir:directory,adminPassword:'senha-forte-de-teste',quiet:true});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    await new Promise(resolve=>app.close(resolve));
    await rm(directory,{recursive:true,force:true});
  });
  const customer={name:'Cliente de teste',email:'cliente@example.com',phone:'85999999999',notes:'Observação interna'};
  const order={id:'aaaaaaaa-0000-0000-0000-000000000000',createdAt:'2026-11-23T02:30:00.000Z',customer,
    items:[{name:'Brigadeiro',description:'Chocolate <70%>',price:450,quantity:3}],status:'paid',method:'pix',
    paymentType:'credit_card',installments:3,
    fulfillment:'delivery',subtotal:1350,deliveryFee:500,total:1850,receiptToken:'privado'};
  const older={...order,id:'bbbbbbbb-0000-0000-0000-000000000000',createdAt:'2026-11-21T12:00:00Z',
    items:[{name:'Bolo antigo',price:1000,quantity:1}],subtotal:1000,deliveryFee:0,total:1000,status:'pending',
    method:'credit',paymentType:undefined,installments:undefined};
  await store.update(s=>{s.orders=[order,older];});
  const base=`http://127.0.0.1:${app.address().port}`;
  const report='/api/admin/orders/report?from=2026-11-22&to=2026-11-22';
  const receipt=`/api/admin/orders/${order.id}/receipt?paper=58`;
  const unauthorized=await fetch(base+report);
  assert.equal(unauthorized.status,401);
  assert.equal((await fetch(base+receipt)).status,401);
  const login=await fetch(base+'/api/login',{
    method:'POST',headers:{'Content-Type':'application/json','X-Shop-Request':'1'},
    body:JSON.stringify({username:'admin',password:'senha-forte-de-teste'}),
  });
  assert.equal(login.status,200);
  const headers={Cookie:login.headers.get('set-cookie').split(';')[0]};
  const response=await fetch(base+report,{headers});
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/^text\/html/);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const a4=await response.text();
  assert.match(a4,/Relatório de pedidos/);
  assert.match(a4,/Forma de pagamento<\/dt><dd>Cartão de crédito<\/dd>/);
  assert.match(a4,/Chocolate &lt;70%&gt;/);
  assert.match(a4,/<td[^>]*>3<\/td>/);
  for(const amount of ['4,50','13,50','5,00','18,50'])assert.ok(a4.includes(amount),amount);
  assert.doesNotMatch(a4,/Bolo antigo|privado/);
  assert.match(a4,/href="\/order-print.css"/);
  assert.match(a4,/src="\/order-print.js"/);
  assert.match((await fetch(base+'/order-print.css')).headers.get('content-type'),/^text\/css/);
  assert.match((await fetch(base+'/order-print.js')).headers.get('content-type'),/^text\/javascript/);
  assert.equal((await fetch(base+'/api/admin/orders/report?from=2026-02-31',{headers})).status,400);

  const thermal=await fetch(base+receipt,{headers});
  assert.equal(thermal.status,200);
  const receiptHtml=await thermal.text();
  assert.match(receiptHtml,/Via do cliente/);
  assert.match(receiptHtml,/src="\/dois-amores-doceria-cabecalho\.png"/);
  assert.match((await fetch(base+'/dois-amores-doceria-cabecalho.png')).headers.get('content-type'),/^image\/png/);
  assert.match(receiptHtml,/Forma de pagamento<\/dt><dd>Cartão de crédito<\/dd>/);
  assert.match(receiptHtml,/Parcelas<\/dt><dd>3×<\/dd>/);
  assert.match(receiptHtml,/thermal-58/);
  assert.match(receiptHtml,/Chocolate &lt;70%&gt;/);
  assert.match(receiptHtml,/18,50/);
  assert.doesNotMatch(receiptHtml,/Bolo antigo|cliente@example\.com|85999999999|Observação interna|privado/);
  const legacy=await(await fetch(base+`/api/admin/orders/${older.id}/receipt`,{headers})).text();
  assert.match(legacy,/Bolo antigo/);
  assert.match(legacy,/thermal-80/);
  assert.match(legacy,/Aguardando pagamento/);
  assert.match(legacy,/Forma de pagamento<\/dt><dd>Cartão de crédito<\/dd>/);
  assert.match(legacy,/Parcelas<\/dt><dd>Não informadas<\/dd>/);
});

test('checkout reserva estoque uma vez, filtra pagamento e exige confirmação assinada',async()=>{
  const {createApp}=await import('../server.mjs');const {FileStore}=await import('../lib/store.mjs');
  const directory=await mkdtemp(join(tmpdir(),'delicias-pay-'));const store=new FileStore(directory);await store.init();
  await store.update(s=>{s.settings.catalogExample=false;s.settings.pickupAddress='Rua Exemplo, 123';s.products=[{id:'doce',name:'Doce de teste',description:'Receita original',price:450,stock:2,active:true}];});
  let preferenceBody,orderId,providerCalls=0,providerStatus='rejected';
  const app=await createApp({dataDir:directory,adminPassword:'senha-forte-de-teste',quiet:true,accessToken:'token-test',webhookSecret:'secret-test',baseUrl:'https://loja.example',paymentFetch:async(url,init)=>{
    if(url.endsWith('/checkout/preferences')){providerCalls++;preferenceBody=JSON.parse(init.body);orderId=preferenceBody.external_reference;return Response.json({id:'pref-test',init_point:'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-test'});}
    if(/\/v1\/payments\/\d+$/.test(url))return Response.json({
      id:Number(url.split('/').pop()),external_reference:orderId,currency_id:'BRL',transaction_amount:4.5,status:providerStatus,
      ...(providerStatus==='approved'?{payment_type_id:'credit_card',installments:3}:{payment_type_id:'debit_card',installments:1}),
    });
    throw new Error('Unexpected provider request');
  }});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${app.address().port}`;
  const payload={items:[{id:'doce',quantity:1,price:1}],fulfillment:'pickup',method:'pix',name:'Maria Silva',email:'maria@example.com',phone:'85999999999',key:'b'.repeat(32)};
  const checkout=()=>fetch(base+'/api/checkout',{method:'POST',headers:{'Content-Type':'application/json','X-Shop-Request':'1',Origin:'https://loja.example'},body:JSON.stringify(payload)});
  try{
    const [first,second]=await Promise.all([checkout(),checkout()]);assert.equal(first.status,200);const a=await first.json();
    assert.equal(second.status,200);assert.equal((await second.json()).id,a.id);
    assert.equal(providerCalls,1);assert.equal(preferenceBody.items[0].unit_price,4.5);assert.equal(preferenceBody.payment_methods.excluded_payment_types.some(x=>x.id==='bank_transfer'),false);
    assert.equal((await store.read()).products[0].stock,1);assert.equal((await store.read()).orders[0].status,'pending');
    await store.update(s=>{s.products[0].description='Receita nova';});
    assert.equal((await store.read()).orders[0].items[0].description,'Receita original');
    assert.equal((await fetch(base+`/api/orders/${a.id}?key=wrong`)).status,404);
    const forged=await fetch(base+'/api/payments/webhook?data.id=123',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'payment',data:{id:'123'}})});assert.equal(forged.status,401);assert.equal((await store.read()).orders[0].status,'pending');
    const ts=String(Date.now());
    const notify=(id)=>{const signature=createHmac('sha256','secret-test').update(`id:${id};request-id:req-test;ts:${ts};`).digest('hex');return fetch(base+`/api/payments/webhook?data.id=${id}`,{method:'POST',headers:{'Content-Type':'application/json','x-request-id':'req-test','x-signature':`ts=${ts},v1=${signature}`},body:JSON.stringify({type:'payment',data:{id}})});};
    assert.equal((await notify('123')).status,200);assert.equal((await store.read()).orders[0].status,'rejected');
    providerStatus='approved';assert.equal((await notify('124')).status,200);assert.equal((await notify('124')).status,200);
    const receipt=await(await fetch(base+`/api/orders/${a.id}?key=${a.receiptToken}`)).json();assert.equal(receipt.order.status,'paid');assert.equal((await store.read()).products[0].stock,1);
    providerStatus='pending';await notify('123');assert.equal((await store.read()).orders[0].status,'paid');
    const paidOrder=(await store.read()).orders[0];
    assert.equal(paidOrder.paymentType,'credit_card');
    assert.equal(paidOrder.installments,3);
    payload.key='c'.repeat(32);payload.items[0].quantity=2;assert.equal((await checkout()).status,409);
  }finally{await new Promise(resolve=>app.close(resolve));await rm(directory,{recursive:true,force:true});}
});

test('sessão administrativa sobrevive a outra instância e logout revoga em ambas',async()=>{
  const {createApp}=await import('../server.mjs');const directory=await mkdtemp(join(tmpdir(),'delicias-session-'));
  const a=await createApp({dataDir:directory,adminPassword:'senha-forte-de-teste',quiet:true});
  await new Promise(resolve=>a.listen(0,'127.0.0.1',resolve));
  let b;
  try{
    const baseA=`http://127.0.0.1:${a.address().port}`;
    const login=await fetch(baseA+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Shop-Request':'1',Origin:baseA},body:JSON.stringify({username:'admin',password:'senha-forte-de-teste'})});
    const cookie=login.headers.get('set-cookie').split(';')[0];
    b=await createApp({dataDir:directory,quiet:true});await new Promise(resolve=>b.listen(0,'127.0.0.1',resolve));const baseB=`http://127.0.0.1:${b.address().port}`;
    assert.equal((await fetch(baseB+'/api/admin/products',{headers:{Cookie:cookie}})).status,200);
    const backup=await(await fetch(baseB+'/api/admin/backup',{headers:{Cookie:cookie}})).json();assert.equal(backup.sessions,undefined);assert.equal(backup.loginAttempts,undefined);assert.equal(backup.admin,undefined);
    await fetch(baseB+'/api/logout',{method:'POST',headers:{Cookie:cookie,'X-Shop-Request':'1',Origin:baseB}});
    assert.equal((await fetch(baseA+'/api/admin/products',{headers:{Cookie:cookie}})).status,401);
  }finally{await new Promise(resolve=>a.close(resolve));if(b)await new Promise(resolve=>b.close(resolve));await rm(directory,{recursive:true,force:true});}
});

test('login Vercel aceita aliases do próprio site e continua bloqueando outras origens',async()=>{
  const {createApp}=await import('../server.mjs');const {FileStore}=await import('../lib/store.mjs');
  const directory=await mkdtemp(join(tmpdir(),'delicias-alias-'));
  const app=await createApp({serverless:true,store:new FileStore(directory),baseUrl:'https://cafesdelicias.vercel.app',adminPassword:'senha-forte-de-teste',quiet:true});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${app.address().port}`;
  const login=(host,origin,extra={})=>new Promise((resolve,reject)=>{
    const req=httpRequest(base+'/api/login',{method:'POST',headers:{Host:host,Origin:origin,'Content-Type':'application/json','X-Shop-Request':'1',...extra}},res=>{
      res.resume();res.on('end',()=>resolve({status:res.statusCode,cookie:res.headers['set-cookie']?.[0]}));
    });req.on('error',reject);req.end(JSON.stringify({username:'admin',password:'senha-forte-de-teste'}));
  });
  try{
    for(const host of ['cafesdelicias.vercel.app','doces-gourmet-aristoteles-aguiars-projects.vercel.app']){
      const response=await login(host,`https://${host}`);assert.equal(response.status,200,host);assert.match(response.cookie,/; Secure/);
    }
    assert.equal((await login('cafesdelicias.vercel.app','https://outro.example')).status,403);
    assert.equal((await login('cafesdelicias.vercel.app','https://outro.example',{'X-Forwarded-Host':'outro.example'})).status,403);
    assert.equal((await login('cafesdelicias.vercel.app','https://cafesdelicias.vercel.app',{'X-Shop-Request':''})).status,403);
    assert.equal((await login('cafesdelicias.vercel.app','null')).status,403);
  }finally{await new Promise(resolve=>app.close(resolve));await rm(directory,{recursive:true,force:true});}
});
