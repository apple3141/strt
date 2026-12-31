// Unit tests for the biomes (cosmetic styles). Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Biomes = require('../biomes.js');

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test('the biomes have unique IDs and names, classic first and as default', () => {
  const ids = Biomes.BIOMES.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(Biomes.BIOMES.map((b) => b.name)).size, ids.length);
  assert.equal(ids[0], 'classic');
  assert.equal(Biomes.DEFAULT_BIOME, 'classic');
  for (const id of ['meadow', 'spring', 'summer', 'autumn', 'winter', 'bw', 'space', 'abstract', 'reduce', 'pixel']) {
    assert.ok(Biomes.find(id), id);
  }
});

test('every biome has a different background for each of the 10 regions', () => {
  for (const biome of Biomes.BIOMES) {
    if (biome.id === 'pixel') continue; // textures are drawn in the browser
    const backgrounds = Biomes.regionBackgrounds(biome.id);
    assert.equal(backgrounds.length, 10, biome.id);
    assert.equal(new Set(backgrounds).size, 10, `${biome.id}: all different`);
  }
});

test('the chosen biome is saved; unknown or missing values give the default', () => {
  const storage = memoryStorage();
  assert.equal(Biomes.load(storage), 'classic');
  assert.equal(Biomes.save(storage, 'space'), true);
  assert.equal(Biomes.load(storage), 'space');
  storage.setItem(Biomes.STORAGE_KEY, 'volcano');
  assert.equal(Biomes.load(storage), 'classic');
  assert.equal(Biomes.load(null), 'classic');
  assert.equal(Biomes.save(null, 'space'), false);
});

test('index.html loads biomes.js with the current version tag', () => {
  const dir = path.join(__dirname, '..');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'biomes.js'))).digest('hex').slice(0, 10);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const tag = `<script src="biomes.js?v=${hash}"></script>`;
  assert.ok(html.includes(tag), `alberi/index.html must contain: ${tag}`);
});
