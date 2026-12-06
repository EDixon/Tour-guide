// Rebuild a tour's whole navigation network: streets from OpenStreetMap, then public transport.
// Usage: node tools/build-network.mjs <site-id>
//   1. tools/osm-network.mjs --write   (street paths; stop and entrance links; small OSM gaps bridged)
//   2. tools/add-transit.mjs --write   (only if sites/<id>/transit.json exists)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const id = process.argv[2];
if (!id) { console.error('Usage: node tools/build-network.mjs <site-id>'); process.exit(2); }
const run = (tool, ...a) => { const r = spawnSync('node', [root + 'tools/' + tool, id, ...a], { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
run('osm-network.mjs', '--write');
if (fs.existsSync(root + `sites/${id}/transit.json`)) run('add-transit.mjs', '--write');
console.log(`Now check it: node tools/validate-tour.mjs tours/${id}.json 240 && npm test`);
