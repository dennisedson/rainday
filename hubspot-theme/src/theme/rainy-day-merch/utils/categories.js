/**
 * Category helpers shared by the header, the category banner and the grid.
 *
 * The API returns top-level categories, each with its subcategories in
 * `children` (see workers/src/categories.js). A category page lives at
 * /shop?category=Earrings, and a subcategory at
 * /shop?category=Earrings&subcategory=Hoops, so the parent is always in the
 * URL for the breadcrumb and a subcategory name can repeat under two parents.
 */

/** Fired on window when the shop's category or subcategory changes in place. */
export const CATEGORY_CHANGE_EVENT = 'shopCategoryChanged';

export function categoryHref(categoryName) {
  return `/shop?category=${encodeURIComponent(categoryName)}`;
}

export function subcategoryHref(categoryName, subcategoryName) {
  return `${categoryHref(categoryName)}&subcategory=${encodeURIComponent(subcategoryName)}`;
}

/**
 * True when two category names mean the same category: case-insensitive,
 * and "necklace" matches "necklaces", as the grid filter always allowed.
 */
export function sameCategory(a, b) {
  if (!a || !b) return false;
  const x = String(a).trim().toLowerCase();
  const y = String(b).trim().toLowerCase();
  return x === y || x.replace(/s$/, '') === y.replace(/s$/, '');
}

export function findCategory(categories, name) {
  return (categories || []).find((category) => sameCategory(category.name, name)) || null;
}

export function findSubcategory(category, name) {
  return (category?.children || []).find((child) => sameCategory(child.name, name)) || null;
}

/** The category and subcategory named in the current URL. */
export function readCategoryParams() {
  if (typeof window === 'undefined') return { category: null, subcategory: null };
  const params = new URLSearchParams(window.location.search);
  const category = params.get('category') || null;
  return { category, subcategory: category ? params.get('subcategory') || null : null };
}

/**
 * Switch the shop to another category or subcategory without a page load:
 * updates the URL (so back, refresh and sharing work) and tells the other
 * islands on the page.
 */
export function setCategoryParams({ category = null, subcategory = null }) {
  const params = new URLSearchParams(window.location.search);
  params.delete('search');
  if (category) params.set('category', category);
  else params.delete('category');
  if (category && subcategory) params.set('subcategory', subcategory);
  else params.delete('subcategory');

  const query = params.toString();
  window.history.pushState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  window.dispatchEvent(new CustomEvent(CATEGORY_CHANGE_EVENT, { detail: readCategoryParams() }));
}

/**
 * Calls `onChange` with the URL's category and subcategory whenever they
 * change: in place (setCategoryParams) or through back and forward.
 * Returns the cleanup function.
 */
export function onCategoryParamsChange(onChange) {
  const handler = () => onChange(readCategoryParams());
  window.addEventListener(CATEGORY_CHANGE_EVENT, handler);
  window.addEventListener('popstate', handler);
  return () => {
    window.removeEventListener(CATEGORY_CHANGE_EVENT, handler);
    window.removeEventListener('popstate', handler);
  };
}
