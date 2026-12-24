import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ancestorIds,
  buildCategoryTree,
  indexCategories,
  itemCategoryNames,
} from '../src/categories.js';

const category = (id, name, extra = {}) => ({
  type: 'CATEGORY',
  id,
  category_data: { name, category_type: 'REGULAR_CATEGORY', ...extra },
});
const child = (id, name, parentId, ordinal) =>
  category(id, name, { parent_category: { id: parentId, ordinal }, is_top_level: false });

const catalog = [
  category('EAR', 'Earrings', { is_top_level: true, image_ids: ['IMG1'] }),
  child('HOOPS', 'Hoops', 'EAR', 2),
  child('STUDS', 'Studs', 'EAR', 1),
  child('CLIPS', 'Clip-ons', 'EAR', 3),
  child('MINI', 'Mini Hoops', 'HOOPS', 1),
  category('KEY', 'Keychains', { is_top_level: true }),
  category('BRA', 'Bracelets', { is_top_level: true }),
  category('MENU', 'Earrings', { category_type: 'MENU_CATEGORY' }),
];
const index = indexCategories(catalog, { IMG1: 'https://img/1.jpg' });

test('top-level categories are alphabetical and carry their subcategories in Square order', () => {
  const tree = buildCategoryTree(index);
  assert.deepEqual(tree.map((c) => c.name), ['Bracelets', 'Earrings', 'Keychains']);
  const earrings = tree.find((c) => c.name === 'Earrings');
  assert.deepEqual(earrings.children.map((c) => c.name), ['Studs', 'Hoops', 'Clip-ons']);
  assert.equal(earrings.image, 'https://img/1.jpg');
  assert.equal(earrings.children[0].parentId, 'EAR');
  assert.deepEqual(tree.find((c) => c.name === 'Keychains').children, []);
});

test('menu categories never appear in the nav', () => {
  const tree = buildCategoryTree(index);
  assert.equal(tree.filter((c) => c.name === 'Earrings').length, 1);
});

test('with items, only categories holding something are kept, ancestors included', () => {
  const items = [
    { reporting_category: { id: 'HOOPS' }, categories: [{ id: 'HOOPS' }] },
    { reporting_category: { id: 'KEY' } },
  ];
  const tree = buildCategoryTree(index, items);
  assert.deepEqual(tree.map((c) => c.name), ['Earrings', 'Keychains']);
  assert.deepEqual(tree[0].children.map((c) => c.name), ['Hoops']);
});

test('an item deeper than two levels still keeps its level-two ancestor', () => {
  const tree = buildCategoryTree(index, [{ categories: [{ id: 'MINI' }] }]);
  assert.deepEqual(tree[0].children.map((c) => c.name), ['Hoops']);
});

test('an item belongs to every ancestor of every category it is filed under', () => {
  const names = itemCategoryNames(index, {
    reporting_category: { id: 'MINI' },
    categories: [{ id: 'MINI' }, { id: 'BRA' }, { id: 'MENU' }],
  });
  assert.deepEqual(names, ['Mini Hoops', 'Hoops', 'Earrings', 'Bracelets']);
});

test('an item with only a reporting category keeps working as before', () => {
  assert.deepEqual(itemCategoryNames(index, { reporting_category: { id: 'KEY' } }), ['Keychains']);
  assert.deepEqual(itemCategoryNames(index, {}), []);
});

test('a subcategory whose parent is missing is promoted to top level', () => {
  const orphanIndex = indexCategories([child('X', 'Orphan', 'GONE', 1)]);
  assert.deepEqual(buildCategoryTree(orphanIndex).map((c) => c.name), ['Orphan']);
});

test('a parent cycle does not loop forever', () => {
  const cyc = indexCategories([child('A', 'A', 'B', 1), child('B', 'B', 'A', 1)]);
  assert.deepEqual(ancestorIds(cyc, 'A'), ['A', 'B']);
});

test('legacy categories with no type and no parent are top level', () => {
  const legacy = indexCategories([{ type: 'CATEGORY', id: 'L', category_data: { name: 'Lanyards' } }]);
  assert.deepEqual(buildCategoryTree(legacy).map((c) => c.name), ['Lanyards']);
});

test('GET /api/square-products nests subcategories and tags products with every category', async () => {
  const { handleGetProducts, clearCatalogCache } = await import('../src/square.js');
  clearCatalogCache();
  const item = (id, name, reportingId, categoryIds = []) => ({
    type: 'ITEM',
    id,
    item_data: {
      name,
      reporting_category: { id: reportingId },
      categories: categoryIds.map((cid) => ({ id: cid })),
      variations: [{ id: `${id}_V`, item_variation_data: { price_money: { amount: 1500 } } }],
    },
  });
  const pages = {
    CATEGORY: catalog,
    IMAGE: [],
    ITEM: [
      item('I1', 'Gold Hoops', 'HOOPS', ['HOOPS']),
      item('I2', 'Plain Earrings', 'EAR'),
      item('I3', 'Key Ring', 'KEY'),
    ],
  };
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const type = new URL(url).searchParams.get('types');
    const body = type ? { objects: pages[type] } : {};
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try {
    const response = await handleGetProducts(new Request('https://x/api/square-products'), {});
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.categories.map((c) => c.name), ['Earrings', 'Keychains']);
    assert.deepEqual(data.categories[0].children.map((c) => c.name), ['Hoops']);
    const hoops = data.products.find((p) => p.id === 'I1');
    assert.equal(hoops.category, 'Hoops');
    assert.deepEqual(hoops.categoryNames, ['Hoops', 'Earrings']);
  } finally {
    globalThis.fetch = real;
    clearCatalogCache();
  }
});
