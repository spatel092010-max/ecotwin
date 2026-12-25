import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchSchools, loadSchoolFromOSM, PRESET_CAMPUSES } from '../src/geocoder.js';

test('search validates coordinates, deduplicates and throttles public requests', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([
    { name: 'Example College', lat: '42', lon: '-83', osm_type: 'way', osm_id: 1 },
    { lat: 91, lon: 0 }, { lat: '45a', lon: null }, null,
  ]));
  assert.deepEqual(await searchSchools('ab'), []);
  const [a, b] = await Promise.all([searchSchools('Example'), searchSchools(' example ')]);
  assert.equal(a.length, 1);
  assert.equal(a[0].id, 'osm-w1');
  assert.deepEqual(a, b);
  await assert.rejects(searchSchools('Different'), /one second/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('rejects invalid locations before querying a map', async () => {
  await assert.rejects(loadSchoolFromOSM({ lat: 92, lon: 0 }), /Invalid/);
  await assert.rejects(loadSchoolFromOSM({ lat: 42, lon: -181 }), /Invalid/);
});

test('partial Overpass response retries, skeletons preserve tags, imperial height converts to metres', async t => {
  const place = { lat: 42, lon: -83, name: 'Campus' };
  const elements = [
    ...[[0, 0], [0, 1], [1, 1], [1, 0]].map(([x, y], id) => ({
      type: 'node', id, lat: 42 + y / 1000, lon: -83 + x / 1000,
    })),
    { type: 'way', id: 101, tags: { building: 'yes', height: "30'6\"" }, nodes: [0, 1, 2, 3, 0] },
    { type: 'way', id: 101, nodes: [0, 1, 2, 3, 0] },
    { type: 'node', id: 55, lat: 42, lon: -83, tags: { natural: 'tree' } },
    { type: 'node', id: 55, lat: 42, lon: -83 },
  ];
  let count = 0;
  t.mock.method(globalThis, 'fetch', async () => Response.json(++count === 1
    ? { remark: 'runtime error', elements: [] } : { elements }));
  const scene = await loadSchoolFromOSM(place);
  assert.equal(count, 2);
  assert.equal(scene.buildings.length, 1);
  assert.equal(scene.buildings[0].heightSource, 'tagged');
  assert.equal(scene.buildings[0].height, 9.3);
  assert.equal(scene.trees.length, 1);
});

test('each bundled building has a bounded height and traceable source', () => {
  for (const preset of PRESET_CAMPUSES) {
    const data = JSON.parse(readFileSync(new URL('../public' + preset.url, import.meta.url), 'utf8'));
    assert.ok(data.buildings.length > 150);
    for (const b of data.buildings) {
      assert.ok(b.height >= 2 && b.height <= 85);
      assert.ok(['lidar', 'tagged', 'levels', 'estimated'].includes(b.heightSource));
    }
  }
});
