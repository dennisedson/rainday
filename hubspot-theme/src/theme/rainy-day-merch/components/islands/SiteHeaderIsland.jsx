import { useState, useEffect, useRef } from 'react';
import { getFavoritesCount } from '../../utils/favorites';
import { verifySession, getSessionToken } from '../../utils/auth';
import { get } from '../../utils/api';
import {
  categoryHref,
  subcategoryHref,
  sameCategory,
  readCategoryParams,
  onCategoryParamsChange,
} from '../../utils/categories';

/**
 * Nav items from the API's category tree. A category with subcategories
 * carries them in `children`, which gives it a dropdown on desktop and an
 * accordion in the mobile drawer; one without stays a plain link.
 */
function buildNavItems(categories, { showAboutLink, aboutLinkText, aboutLinkUrl }) {
  const categoryItems = (categories || []).map((cat) => ({
    label: cat.name,
    href: categoryHref(cat.name),
    isCategory: true,
    children: (cat.children || []).map((child) => ({
      label: child.name,
      href: subcategoryHref(cat.name, child.name),
    })),
  }));

  const items = [{ label: 'All Products', href: '/shop' }, ...categoryItems];
  if (showAboutLink) items.push({ label: aboutLinkText, href: aboutLinkUrl });
  return items;
}

const navId = (label) => `nav-sub-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function ChevronIcon({ open, className = 'w-3.5 h-3.5' }) {
  return (
    <svg
      aria-hidden="true"
      className={`${className} transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 9l6 6 6-6" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export default function SiteHeaderIsland({ 
  siteName = 'Artisan & Co.', 
  logoImage = null,
  showAboutLink = true,
  aboutLinkText = 'About',
  aboutLinkUrl = '/about',
  categories = null // Categories from HubSpot CMS module field
}) {
  const [cartCount, setCartCount] = useState(0);
  const [favoritesCount, setFavoritesCount] = useState(0);
  const [heartbeat, setHeartbeat] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [navigationItems, setNavigationItems] = useState([]);
  const [isMounted, setIsMounted] = useState(false);
  const [openMenu, setOpenMenu] = useState(null); // desktop dropdown, by label
  const [openMobileMenu, setOpenMobileMenu] = useState(undefined); // drawer accordion, by label
  const [currentCategory, setCurrentCategory] = useState(null);
  const navRef = useRef(null);
  const navOptions = { showAboutLink, aboutLinkText, aboutLinkUrl };

  // Initialize navigation items after mount to avoid hydration mismatch
  useEffect(() => {
    setIsMounted(true);
    
    // First priority: Categories from HubSpot CMS module field (server-side rendered)
    if (categories && Array.isArray(categories) && categories.length > 0) {
      setNavigationItems(buildNavItems(categories, navOptions));
      return;
    }
    
    // Second priority: Pre-fetched categories from sync script
    const preFetchedCategories = window.__CATEGORIES__;
    
    if (preFetchedCategories && Array.isArray(preFetchedCategories) && preFetchedCategories.length > 0) {
      setNavigationItems(buildNavItems(preFetchedCategories, navOptions));
      return;
    }
    
    // Default fallback items
    const fallbackItems = [{ label: 'Shop', href: '/shop' }];
    if (showAboutLink) {
      fallbackItems.push({ label: aboutLinkText, href: aboutLinkUrl });
    }
    setNavigationItems(fallbackItems);
  }, []);

  // Update cart count from localStorage
  const updateCartCount = () => {
    try {
      console.log('[Header] Updating cart count...');
      const cart = localStorage.getItem('cart');
      if (cart) {
        const items = JSON.parse(cart);
        const count = items.reduce((sum, item) => sum + item.quantity, 0);
        console.log('[Header] Cart count:', count);
        setCartCount(count);
      } else {
        console.log('[Header] Cart empty');
        setCartCount(0);
      }
    } catch (e) {
      console.error('[Header] Failed to parse cart:', e);
      setCartCount(0);
    }
  };

  // Fetch Square categories for navigation (only if not already pre-fetched)
  useEffect(() => {
    // Declared before the branches below: the 2-second fallback calls it,
    // and as a const declared after an early return it was never defined.
    const fetchCategoriesViaAPI = async () => {
      try {
        console.log('[Nav] Fetching categories via API');
        const data = await get('/square-products');

        // Store in window for future use
        if (typeof window !== 'undefined') {
          window.__CATEGORIES__ = data.categories || [];
        }

        setNavigationItems(buildNavItems(data.categories, navOptions));
      } catch (error) {
        console.error('[Nav] Failed to fetch categories:', error);
        // Keep fallback navigation items
      }
    };
    
    // Check if categories were already pre-fetched
    const preFetchedCategories = typeof window !== 'undefined' && window.__CATEGORIES__;
    
    // If categories are already loaded (not null and not empty), skip fetch
    if (preFetchedCategories && Array.isArray(preFetchedCategories) && preFetchedCategories.length > 0) {
      console.log('[Nav] Using pre-fetched categories');
      return; // Categories already loaded, no need to fetch
    }
    
    // If still loading (null), wait a bit and check again
    if (preFetchedCategories === null) {
      const checkInterval = setInterval(() => {
        const categories = window.__CATEGORIES__;
        if (categories !== null) {
          clearInterval(checkInterval);
          if (Array.isArray(categories) && categories.length > 0) {
            setNavigationItems(buildNavItems(categories, navOptions));
            return;
          }
        }
      }, 50); // Check every 50ms
      
      // Fallback: if still loading after 2 seconds, fetch via API
      setTimeout(() => {
        clearInterval(checkInterval);
        if (window.__CATEGORIES__ === null || (Array.isArray(window.__CATEGORIES__) && window.__CATEGORIES__.length === 0)) {
          fetchCategoriesViaAPI();
        }
      }, 2000);
      
      return;
    }
    
    // No pre-fetch available, fetch via API
    fetchCategoriesViaAPI();
  }, [showAboutLink, aboutLinkText, aboutLinkUrl]);

  // The category in the URL, for the nav underline and the drawer's open row
  useEffect(() => {
    const update = ({ category }) => setCurrentCategory(category);
    update(readCategoryParams());
    return onCategoryParamsChange(update);
  }, []);

  // Close the desktop dropdown on a tap or click anywhere outside the nav
  useEffect(() => {
    if (!openMenu) return undefined;
    const handlePointerDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setOpenMenu(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [openMenu]);

  // Escape closes the open dropdown and returns focus to its toggle
  const handleNavKeyDown = (e) => {
    if (e.key !== 'Escape' || !openMenu) return;
    const toggle = navRef.current?.querySelector(`[aria-controls="${navId(openMenu)}"]`);
    setOpenMenu(null);
    toggle?.focus();
  };

  // Moving focus out of a category's link, toggle and dropdown closes it
  const handleItemBlur = (label) => (e) => {
    if (!e.currentTarget.contains(e.relatedTarget) && openMenu === label) setOpenMenu(null);
  };

  const isCurrentItem = (item) => item.isCategory && sameCategory(item.label, currentCategory);

  // Handle search submission
  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      // Navigate to shop page with search query
      window.location.href = `/shop?search=${encodeURIComponent(searchQuery.trim())}`;
    }
  };

  // Update favorites count
  const updateFavoritesCount = async () => {
    try {
      const count = await getFavoritesCount();
      const previousCount = favoritesCount;
      setFavoritesCount(count);
      
      // Trigger heartbeat if count increased
      if (count > previousCount) {
        setHeartbeat(true);
        setTimeout(() => setHeartbeat(false), 1000);
      }
    } catch (error) {
      console.error('Failed to get favorites count:', error);
      setFavoritesCount(0);
    }
  };

  // Check URL for search query and pre-populate search input
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const urlSearch = urlParams.get('search');
    if (urlSearch) {
      setSearchQuery(urlSearch);
      setIsSearchOpen(true); // Keep search bar open if there's a search query
    }
  }, []);

  // Check authentication status
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const token = getSessionToken();
        if (token) {
          const contact = await verifySession();
          setIsAuthenticated(contact !== null);
        } else {
          setIsAuthenticated(false);
        }
      } catch (error) {
        setIsAuthenticated(false);
      } finally {
        setAuthLoading(false);
      }
    };

    checkAuth();

    // Listen for auth state changes
    const handleAuthChange = () => {
      checkAuth();
    };

    window.addEventListener('authStateChanged', handleAuthChange);
    return () => window.removeEventListener('authStateChanged', handleAuthChange);
  }, []);

  // Update cart count on mount and when localStorage changes
  useEffect(() => {
    updateCartCount();
    updateFavoritesCount();

    // Listen for storage events (cart updates from other tabs)
    const handleStorageChange = (e) => {
      if (e.key === 'cart') {
        updateCartCount();
      } else if (e.key === 'favorites') {
        updateFavoritesCount();
      }
    };

    // Listen for custom cart update events
    const handleCartUpdate = () => {
      updateCartCount();
    };

    // Listen for favorites update events
    const handleFavoritesUpdate = () => {
      updateFavoritesCount();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('cartUpdated', handleCartUpdate);
    window.addEventListener('favoritesUpdated', handleFavoritesUpdate);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('cartUpdated', handleCartUpdate);
      window.removeEventListener('favoritesUpdated', handleFavoritesUpdate);
    };
  }, []);

  // Search, favorites, account and cart. On desktop they sit on the nav row;
  // below lg the nav row is hidden, so they stay beside the logo.
  const renderActions = () => (
    <div className="flex items-center gap-2 sm:gap-4">
      {/* Search - Hidden on mobile */}
      <button
        onClick={() => setIsSearchOpen(!isSearchOpen)}
        className="hidden sm:block p-2 text-gray-600 hover:text-primary transition-colors duration-200"
        aria-label="Search"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </button>

      {/* Favorites - Hidden on mobile */}
      <>
        <style dangerouslySetInnerHTML={{__html: `
          @keyframes heartbeat {
            0%, 100% {
              transform: scale(1);
            }
            10%, 30% {
              transform: scale(1.1);
            }
            20%, 40% {
              transform: scale(1.15);
            }
            50% {
              transform: scale(1.2);
            }
          }
          .heartbeat-animation {
            animation: heartbeat 0.6s ease-in-out;
          }
        `}} />
        <a
          href="/favorites"
          className="hidden sm:block relative p-2 text-gray-600 hover:text-red-500 transition-colors duration-200 group"
          aria-label={`Favorites (${favoritesCount} items)`}
          onMouseEnter={() => {
            setHeartbeat(true);
            setTimeout(() => setHeartbeat(false), 600);
          }}
        >
          <svg 
            className={`w-8 h-8 text-red-500 ${heartbeat ? 'heartbeat-animation' : ''}`}
            fill="currentColor" 
            viewBox="0 0 24 24"
          >
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
          {/* Count inside heart */}
          {favoritesCount > 0 && (
            <span className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-white text-sm font-bold pointer-events-none z-10">
              {favoritesCount > 9 ? '9+' : favoritesCount}
            </span>
          )}
        </a>
      </>

      {/* Account - Hidden on mobile */}
      <a
        href={isAuthenticated ? "/account" : "/login"}
        className="hidden sm:block p-2 text-gray-600 hover:text-primary transition-colors duration-200"
        aria-label={isAuthenticated ? "Account" : "Sign In"}
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      </a>

      {/* Cart with Badge */}
      <a
        href="/cart"
        className="relative p-2 text-gray-600 hover:text-primary transition-colors duration-200"
        aria-label={`Cart with ${cartCount} items`}
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
        {cartCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-primary text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
            {cartCount > 9 ? '9+' : cartCount}
          </span>
        )}
      </a>

      {/* Mobile Menu Button */}
      <button
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        className="lg:hidden p-2 text-gray-600 hover:text-primary transition-colors duration-200"
        aria-label="Toggle menu"
      >
        {isMobileMenuOpen ? (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        )}
      </button>
    </div>
  );

  return (
    <header
      className="bg-white shadow-md fixed top-0 left-0 right-0 z-50"
      onMouseLeave={() => setOpenMenu(null)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Row 1: the logo on its own line (with the actions below lg) */}
        <div className="flex items-center justify-between h-20 lg:h-[72px]">
          {/* Logo */}
          <a href="/" className="flex items-center gap-2">
            {logoImage ? (
              <img 
                src={logoImage} 
                alt={siteName}
                className="h-10 w-auto object-contain"
              />
            ) : (
              <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center">
                <span className="text-white font-bold text-lg">
                  {siteName.charAt(0).toUpperCase()}
                </span>
              </div>
            )}
            <span className="text-xl font-display font-semibold text-gray-900">
              {siteName}
            </span>
          </a>

          <div className="lg:hidden">{renderActions()}</div>
        </div>

        {/* Row 2 (lg and up): category nav, then the actions */}
        <div className="hidden lg:flex items-center justify-between h-14 border-t border-gray-100">
          <nav
            ref={navRef}
            aria-label="Main"
            className="flex items-center gap-6 h-14"
            onKeyDown={handleNavKeyDown}
          >
            {navigationItems.map((item) => {
              const hasChildren = item.children && item.children.length > 0;
              const isOpen = hasChildren && openMenu === item.label;
              const isCurrent = isCurrentItem(item);
              return (
                <div
                  key={item.label}
                  className="relative h-14 flex items-center gap-0.5"
                  onMouseEnter={() => setOpenMenu(hasChildren ? item.label : null)}
                  onBlur={hasChildren ? handleItemBlur(item.label) : undefined}
                >
                  <a
                    href={item.href}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                      isOpen || isCurrent ? 'text-gray-900' : 'text-gray-700 hover:text-primary'
                    }`}
                  >
                    {item.label}
                  </a>
                  {hasChildren && (
                    <button
                      type="button"
                      onClick={() => setOpenMenu(isOpen ? null : item.label)}
                      aria-expanded={isOpen}
                      aria-controls={navId(item.label)}
                      aria-label={`Show ${item.label} subcategories`}
                      className={`w-6 h-6 flex items-center justify-center rounded-md hover:bg-gray-100 transition-colors ${
                        isOpen || isCurrent ? 'text-gray-900' : 'text-gray-500'
                      }`}
                    >
                      <ChevronIcon open={isOpen} />
                    </button>
                  )}
                  {(isOpen || isCurrent) && (
                    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-primary"></span>
                  )}
                  {hasChildren && (
                    <div
                      id={navId(item.label)}
                      hidden={!isOpen}
                      className="absolute top-14 -left-4 w-64 p-2 bg-white border border-beige-300 border-t-0 rounded-b-xl shadow-lg z-50"
                    >
                      <a
                        href={item.href}
                        className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-900 hover:bg-beige-100"
                      >
                        <span>Shop all {item.label}</span>
                        <ArrowIcon />
                      </a>
                      <div className="h-px mx-1 my-1.5 bg-beige-200"></div>
                      {item.children.map((child) => (
                        <a
                          key={child.label}
                          href={child.href}
                          className="block px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-beige-100 hover:text-gray-900"
                        >
                          {child.label}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          {renderActions()}
        </div>

        {/* Search Bar (slides down when open) */}
        {isSearchOpen && (
          <div className="py-4 border-t border-gray-200">
            <form onSubmit={handleSearch} className="relative">
              <input
                type="search"
                placeholder="Search for products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-4 py-3 pl-12 pr-4 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                autoFocus
              />
              <svg className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <button
                type="submit"
                className="absolute right-2 top-1/2 transform -translate-y-1/2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-600 transition-colors text-sm font-medium"
              >
                Search
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        ></div>
      )}

      {/* Mobile Menu Drawer */}
      <div 
        className={`fixed top-0 right-0 h-full w-80 bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out lg:hidden ${
          isMobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Mobile Menu Header */}
          <div className="flex items-center justify-between p-4 border-b border-gray-200">
            <span className="text-lg font-display font-semibold text-gray-900">Menu</span>
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="p-2 text-gray-600 hover:text-primary transition-colors"
              aria-label="Close menu"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Mobile Navigation Links */}
          <nav className="flex-1 overflow-y-auto py-4">
            {navigationItems.map((item) => {
              const hasChildren = item.children && item.children.length > 0;
              if (!hasChildren) {
                return (
                  <a
                    key={item.label}
                    href={item.href}
                    className="block px-6 py-3 text-base font-medium text-gray-700 hover:bg-beige-100 hover:text-primary transition-colors"
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    {item.label}
                  </a>
                );
              }
              // Until the visitor toggles a row, the current category starts open
              const openLabel = openMobileMenu === undefined
                ? navigationItems.find(isCurrentItem)?.label
                : openMobileMenu;
              const isOpen = openLabel === item.label;
              const panelId = `${navId(item.label)}-mobile`;
              return (
                <div key={item.label}>
                  <button
                    type="button"
                    onClick={() => setOpenMobileMenu(isOpen ? null : item.label)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className={`w-full min-h-[48px] flex items-center justify-between pl-6 pr-5 py-3 text-left text-base transition-colors hover:bg-beige-100 ${
                      isOpen ? 'bg-beige-100 font-semibold text-gray-900' : 'font-medium text-gray-700'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronIcon open={isOpen} className="w-[18px] h-[18px]" />
                  </button>
                  <div id={panelId} hidden={!isOpen} className="bg-beige-100 pt-1 pb-2">
                    <a
                      href={item.href}
                      className="flex items-center gap-1.5 pl-10 pr-6 py-2.5 text-[15px] font-semibold text-gray-900 hover:text-primary"
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      Shop all {item.label}
                      <ArrowIcon />
                    </a>
                    {item.children.map((child) => (
                      <a
                        key={child.label}
                        href={child.href}
                        className="block pl-10 pr-6 py-2.5 text-[15px] text-gray-600 hover:text-primary"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        {child.label}
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Divider */}
            <div className="my-4 border-t border-gray-200"></div>

            {/* Additional Mobile Links */}
            <a
              href="/favorites"
              className="flex items-center px-6 py-3 text-base font-medium text-gray-700 hover:bg-beige-100 hover:text-primary transition-colors relative"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <svg 
                className={`w-5 h-5 mr-3 text-red-500 ${heartbeat ? 'heartbeat-animation' : ''}`}
                fill="currentColor" 
                viewBox="0 0 24 24"
              >
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
              <span className="relative">
                Favorites
                {favoritesCount > 0 && (
                  <span className="absolute -top-1 -right-6 bg-red-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                    {favoritesCount > 9 ? '9+' : favoritesCount}
                  </span>
                )}
              </span>
            </a>
            <a
              href={isAuthenticated ? "/account" : "/login"}
              className="flex items-center px-6 py-3 text-base font-medium text-gray-700 hover:bg-beige-100 hover:text-primary transition-colors"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              {isAuthenticated ? "Account" : "Sign In"}
            </a>
          </nav>

          {/* Mobile Menu Footer */}
          <div className="p-4 border-t border-gray-200 bg-beige-50">
            <a
              href="/cart"
              className="flex items-center justify-between px-4 py-3 bg-primary text-white rounded-lg font-semibold hover:bg-primary-600 transition-colors"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <span>View Cart</span>
              {cartCount > 0 && (
                <span className="bg-white text-primary px-2 py-1 rounded-full text-sm font-bold">
                  {cartCount}
                </span>
              )}
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}

