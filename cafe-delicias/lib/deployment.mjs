import {BlobStore} from './blob-store.mjs';

export function deploymentOptions(env) {
  const options = {serverless:true};
  if (env.VERCEL_ENV === 'production') {
    // Keep the existing hosted checkout until live webhook validation.
    return {...options, transparentAccessToken:null, transparentPublicKey:null, transparentWebhookSecret:null};
  }
  if (!['preview','development'].includes(env.VERCEL_ENV)) throw new Error('Unknown deployment environment');
  const branch = encodeURIComponent(env.VERCEL_GIT_COMMIT_REF || env.VERCEL_URL || 'local');
  const sandbox = env.MP_TRANSPARENT_ACCESS_TOKEN?.startsWith('TEST-') &&
    env.MP_TRANSPARENT_PUBLIC_KEY?.startsWith('TEST-');
  return {
    ...options, store:new BlobStore({prefix:'previews/'+branch+'/'}),
    adminUsername:'admin', adminPassword:env.PREVIEW_ADMIN_PASSWORD || null, adminAccounts:'{}',
    baseUrl:env.VERCEL_URL ? 'https://'+env.VERCEL_URL : null,
    accessToken:null, webhookSecret:null,
    transparentAccessToken:sandbox ? env.MP_TRANSPARENT_ACCESS_TOKEN : null,
    transparentPublicKey:sandbox ? env.MP_TRANSPARENT_PUBLIC_KEY : null,
    transparentWebhookSecret:sandbox ? env.MP_TRANSPARENT_WEBHOOK_SECRET : null
  };
}

// Hostnames come exclusively from the preview operator's allowlist.
export function resolveWorkspace(env,host){
  const base=deploymentOptions(env);
  if(env.VERCEL_ENV==='production'||!env.PREVIEW_WORKSPACES){
    return {id:'pilot',options:{...base,company:'Dois Amores Doceria'}};
  }
  const registry=JSON.parse(env.PREVIEW_WORKSPACES);
  const ids=Object.values(registry).map(workspace=>workspace.id);
  if(new Set(ids).size!==ids.length)throw new Error('Duplicate preview workspace');
  const domain=String(host||'').toLowerCase();
  if(!/^[a-z0-9.-]+$/.test(domain)||!Object.hasOwn(registry,domain))return null;
  const {id,name,password,viewers={}}=registry[domain];
  if(typeof id!=='string'||!/^[a-z][a-z0-9-]{1,47}$/.test(id)||
     typeof name!=='string'||!name.trim()||typeof password!=='string'||password.length<12||
     !viewers||Array.isArray(viewers)||typeof viewers!=='object'){
    throw new Error('Invalid preview workspace');
  }
  const branch=encodeURIComponent(env.VERCEL_GIT_COMMIT_REF||env.VERCEL_URL||'local');
  return {id:domain,options:{...base,company:name,store:new BlobStore({prefix:'tenants/'+id+'/previews/'+branch+'/'}),
    adminPassword:password,adminAccounts:JSON.stringify(viewers),viewers:Object.keys(viewers),
    baseUrl:'https://'+domain,transparentPublicKey:null,transparentAccessToken:null,transparentWebhookSecret:null}};
}
