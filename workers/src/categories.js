/**
 * Square's category hierarchy, shaped for the storefront nav.
 *
 * Square nests a category under another through
 * `category_data.parent_category.id`; a category without one is top level.
 * An item names every category it sits in through `item_data.categories`,
 * plus one `reporting_category`. The storefront used to read only the
 * reporting category, which flattened subcategories into the nav as if they
 * were top level, and left an item filed under "Hoops" out of "Earrings".
 *
 * The nav shows two levels: top-level categories, each with its direct
 * subcategories. Deeper levels are not shown on their own, but their items
 * still match every ancestor, so nothing goes missing from a page.
 */

export function slugify(name) {
  return String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Menu and kitchen categories are Square Online and restaurant structures
 * that often mirror the regular ones under the same names. Only regular
 * categories (older objects carry no type at all) shape the nav.
 */
function isRegular(categoryData) {
  const type = categoryData?.category_type;
  return !type || type === 'REGULAR_CATEGORY';
}

/** Map of category id to a plain record, from CATEGORY catalog objects. */
export function indexCategories(categoryObjects = [], imageMap = {}) {
  const byId = new Map();
  for (const obj of categoryObjects) {
    if (obj?.type !== 'CATEGORY' || !obj.category_data || obj.is_deleted) continue;
    const data = obj.category_data;
    const name = data.name || 'Uncategorized';
    const imageId = data.image_ids?.[0];
    byId.set(obj.id, {
      id: obj.id,
      name,
      description: data.description || '',
      image: imageId ? imageMap[imageId] || null : null,
      slug: slugify(name),
      parentId: data.parent_category?.id || null,
      ordinal: typeof data.parent_category?.ordinal === 'number' ? data.parent_category.ordinal : null,
      regular: isRegular(data),
    });
  }

  // A parent that is missing from the list (deleted, or not returned) would
  // otherwise hide the child entirely. Promote it to top level instead.
  for (const category of byId.values()) {
    if (category.parentId && !byId.has(category.parentId)) category.parentId = null;
  }
  return byId;
}

/** The category and its ancestors, nearest first. Guards against cycles. */
export function ancestorIds(byId, id) {
  const out = [];
  const seen = new Set();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    out.push(current.id);
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : null;
  }
  return out;
}

/**
 * The ids of the categories an item is filed under directly: its reporting
 * category (always, as before) and any regular category in its list.
 */
export function itemCategoryIds(byId, itemData) {
  const ids = [];
  const reportingId = itemData?.reporting_category?.id;
  if (reportingId && byId.has(reportingId)) ids.push(reportingId);
  for (const ref of itemData?.categories || []) {
    const category = ref?.id ? byId.get(ref.id) : null;
    if (category?.regular && !ids.includes(ref.id)) ids.push(ref.id);
  }
  return ids;
}

/**
 * Every category name an item belongs to, its ancestors' included, so a
 * filter on "Earrings" finds an item filed only under "Hoops".
 */
export function itemCategoryNames(byId, itemData) {
  const names = [];
  for (const id of itemCategoryIds(byId, itemData)) {
    for (const ancestorId of ancestorIds(byId, id)) {
      const name = byId.get(ancestorId).name;
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

function publicCategory(category) {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    image: category.image,
    slug: category.slug,
    parentId: category.parentId,
  };
}

/** Square's sibling order when it has one, then by name. */
function bySiblingOrder(a, b) {
  if (a.ordinal !== null && b.ordinal !== null && a.ordinal !== b.ordinal) return a.ordinal - b.ordinal;
  if (a.ordinal !== null && b.ordinal === null) return -1;
  if (a.ordinal === null && b.ordinal !== null) return 1;
  return a.name.localeCompare(b.name);
}

/**
 * Top-level categories, alphabetical as the nav has always been, each with
 * `children`: its direct subcategories in Square's order.
 *
 * With `items`, only categories holding an item (directly or through a
 * descendant) are kept, so the nav never links to an empty page. Without
 * it, every regular category is kept.
 */
export function buildCategoryTree(byId, items = null) {
  let keep;
  if (items) {
    const kept = new Set();
    for (const itemData of items) {
      for (const id of itemCategoryIds(byId, itemData)) {
        for (const ancestorId of ancestorIds(byId, id)) kept.add(ancestorId);
      }
    }
    keep = (category) => kept.has(category.id);
  } else {
    keep = (category) => category.regular;
  }

  const all = [...byId.values()].filter(keep);
  return all
    .filter((category) => !category.parentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((category) => ({
      ...publicCategory(category),
      children: all
        .filter((child) => child.parentId === category.id)
        .sort(bySiblingOrder)
        .map(publicCategory),
    }));
}
