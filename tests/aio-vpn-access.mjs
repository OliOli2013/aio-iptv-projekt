import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {isAioProject, projectCategory} from '../assets/js/aio-ia-core-v1.mjs';
import {projectPreview} from '../assets/js/aio-command-catalog.mjs';
import {publicPluginKey} from '../functions/_aio_free_plugins_v1.js';
import {isRetired, isVipOnly, r2KeyFromPath} from '../functions/_aio_private_files.js';
import {isAioPanelIpkAlias} from '../functions/_aio_panel_public_v1.js';
import {canOpenPostLink} from '../functions/_aio_post_link_projection.js';

const path = name => new URL('../' + name, import.meta.url);
const read = name => JSON.parse(readFileSync(path(name), 'utf8'));
const catalog = read('data/aio-catalog-v1.json');
const project = catalog.projects.find(p => p.id === 'aio-vpn');

test('AIO VPN is listed as an AIO Team plugin with its own project page and cover', () => {
  assert.ok(isAioProject(project));
  assert.equal(projectCategory(project.category), 'Wtyczki');
  assert.equal(project.page, 'plugin-aio-vpn.html');
  assert.ok(existsSync(path(project.page)));
  assert.ok(existsSync(path(projectPreview(project.page)[0])));
});

test('Both AIO VPN formats use the 7-day/VIP route, never static files, public mirrors or Panel aliases', () => {
  const inventory = read('integrity/aio-protected-downloads-v1.json').objects;
  const files = catalog.files.filter(f => f.project_id === project.id && f.status === 'Aktualna');
  assert.deepEqual(files.map(f => f.kind).sort(), ['DEB', 'IPK']);
  for (const file of files) {
    const key = 'pliki/enigma2-plugin-extensions-aiovpn_' + project.version + '_all.' + file.kind.toLowerCase();
    const url = '/' + key;
    assert.equal(file.access, 'vip_lub_7_dni');
    assert.equal(file.href, key);
    assert.equal(file.sourcePage, project.page);
    assert.equal(r2KeyFromPath(url), key);
    assert.equal(isAioPanelIpkAlias(url), false);
    assert.equal(publicPluginKey(url), null);
    assert.equal(isRetired(url), false);
    assert.equal(isVipOnly(url), false);
    assert.equal(existsSync(path(key)), false);
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
    assert.equal(inventory.find(obj => obj.key === key)?.sha256, file.sha256);
  }
  assert.equal(canOpenPostLink(null), false);
  assert.equal(canOpenPostLink({email_verified:true, active:false, free_remaining:3}), false);
  assert.equal(canOpenPostLink({email_verified:false, active:true}), false);
  for (const vip of [false, true]) assert.equal(canOpenPostLink({email_verified:true, active:true, vip}), true);
});
