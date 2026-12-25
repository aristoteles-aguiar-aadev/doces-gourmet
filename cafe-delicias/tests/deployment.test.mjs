import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deploymentOptions} from '../lib/deployment.mjs';

test('production keeps hosted checkout and original storage',()=>{
  const prod=deploymentOptions({VERCEL_ENV:'production'});
  assert.equal(prod.transparentAccessToken,null);
  assert.equal('accessToken' in prod,false);
  assert.equal('store' in prod,false);
  assert.throws(()=>deploymentOptions({}));
});
test('development isolates data, assets and credentials',async()=>{
  const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'development',MP_TRANSPARENT_ACCESS_TOKEN:'live',ADMIN_PASSWORD:'live'};
  const opts=deploymentOptions(env);
  assert.equal(opts.accessToken,null);
  assert.equal(opts.transparentAccessToken,null);
  assert.equal(opts.adminPassword,null);
  assert.equal(opts.store.key,'previews/development/system/loja.json');
  const paths=[];
  opts.store.sdk={put:async p=>paths.push(p),get:async p=>{paths.push(p);return null}};
  await opts.store.saveAsset('system/acesso-admin.txt','fake','text/plain');
  await opts.store.readAsset('uploads/image.png');
  assert.deepEqual(paths,['previews/development/system/acesso-admin.txt','previews/development/uploads/image.png']);
  assert.notEqual(opts.store.key,deploymentOptions({...env,VERCEL_GIT_COMMIT_REF:'other'}).store.key);
});