import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const redirects = new Set(read('_redirects').split('\n').map(line => line.match(/^\/(\S+\.html)\s+\S+\s+301$/)?.[1]).filter(Boolean));
const docs = readdirSync(new URL('../', import.meta.url)).filter(file => file.endsWith('.html') && !redirects.has(file) && !/^google[0-9a-f]+\.html$/.test(file));
const dedicated = { 'owner-hub':'_owner_hub_markup','owner-safety':'owner-safety','owner-security-guide':'owner-security-guide','owner-block-search':'owner-block-search','aio-account-cleanup':'aio-account-cleanup' };
function checkPage(name, html) {
  assert.match(html, /<html\b[^>]*data-orbit-family="(?:home|catalog|projects|guides|lab|community|service|account|owner)"/,name);
  assert.ok(html.includes('data-orbit-page="' + name + '"'),name);
  assert.match(html, /<body\b[^>]*class="[^"]*\baio-orbit-site\b/,name);
  assert.ok(html.includes('/assets/css/aio-orbit.css'),name);
  assert.ok(html.includes('/assets/js/aio-orbit.js'),name);
  assert.ok(html.includes('/assets/js/aio-orbit-atlas.js'),name);
  if (/^(?:help|guide)-/.test(name)) assert.ok(html.includes('/assets/js/aio-orbit-reader.js'),name);
}
test('Every served HTML screen joins the design system and loads its local assets', () => {
  for (const file of docs) checkPage(file.slice(0,-5),read(file));
  for (const [name,template] of Object.entries(dedicated)) checkPage(name,read('functions/'+template+'.js'));
  for (const file of redirects) assert.ok(!read(file).includes('aio-orbit.js'),file);
});
test('Every public Atlas destination and fragment resolves to existing authored content', () => {
  const js=read('assets/js/aio-orbit-atlas.js').split('const storageKey')[0];
  const targets=[...js.matchAll(/\[\s*'([a-z][a-z0-9-]*(?:#[a-z0-9-]+)?)'\s*,\s*'/g)].map(match=>match[1]);
  assert.ok(new Set(targets).size>=30);
  for (const target of targets) {
    const [page,id]=target.split('#');
    assert.ok(docs.includes(page+'.html'),target);
    const html=read(page+'.html');
    assert.ok(!html.includes('data-orbit-family="owner"'),target);
    if(id) assert.ok(html.includes('id="'+id+'"'),target);
  }
});
test('All assets referenced directly by the new presentation exist in the checkout', () => {
  const exists = path => existsSync(new URL('../' + path,import.meta.url));
  for (const file of docs) {
    for (const match of read(file).matchAll(/(?:src|srcset|href)="\/(assets\/(?:js|css)\/aio-orbit[^"?]+|assets\/branding\/orbit-[^"?]+)(?:\?v=[^"\s]+)?"/g)) {
      assert.ok(exists(match[1]),match[1]);
    }
  }
  for(const name of ['circuit','optic','array']) assert.ok(exists('assets/branding/orbit-bands-'+name+'.webp'));
});
