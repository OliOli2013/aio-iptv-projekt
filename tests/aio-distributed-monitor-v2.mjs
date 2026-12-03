import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Pure policy extracted from actual module; no Cloudflare dependencies required.
const raw=readFileSync(new URL('../functions/_aio_distributed_monitor_v1.js',import.meta.url),'utf8');
const source=raw.slice(raw.indexOf('export function selectWave'),raw.indexOf('export async function ensureDistributedMonitor'));
const {selectWave,WAVE_SQL}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('thresholds and no global ban',()=>{
 assert.deepEqual(selectWave({fast_requests:20,fast_networks:3}),{requests:20,networks:3,seconds:15});
 assert.deepEqual(selectWave({slow_requests:12,slow_networks:8}),{requests:12,networks:8,seconds:120});
 assert.equal(selectWave({slow_requests:11,slow_networks:11}),null);
 assert.equal(selectWave({slow_requests:100,slow_networks:1}),null);
 assert.equal(selectWave({fast_requests:19,fast_networks:3,slow_requests:19,slow_networks:3}),null);
 assert.ok(WAVE_SQL.includes('COUNT(DISTINCT CASE'));
});
