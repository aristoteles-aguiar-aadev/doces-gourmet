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