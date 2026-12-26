import {resolveWorkspace} from '../lib/deployment.mjs';
import {createApp} from '../server.mjs';

const applications=new Map();
export default async function handler(request,response){
  try{
    const workspace=resolveWorkspace(process.env,request.headers.host);
    if(!workspace){response.writeHead(404);response.end();return;}
    if(!applications.has(workspace.id)){
      const pending=createApp(workspace.options).catch(error=>{applications.delete(workspace.id);throw error;});
      applications.set(workspace.id,pending);
    }
    const app=await applications.get(workspace.id);
    const incoming=new URL(request.url,'http://localhost');
    const route=incoming.searchParams.get('__route');
    if(route){incoming.searchParams.delete('__route');request.url=route+(incoming.search?incoming.search:'');}
    await new Promise(resolve=>{response.once('finish',resolve);response.once('close',resolve);app.emit('request',request,response);});
  }catch(error){
    // Never log exception text containing workspace configuration.
    console.error('Falha ao inicializar a loja:',error.name);
    response.statusCode=503;response.setHeader('Content-Type','application/json');
    response.end(JSON.stringify({error:'A loja está temporariamente indisponível. Tente novamente.'}));
  }
}
