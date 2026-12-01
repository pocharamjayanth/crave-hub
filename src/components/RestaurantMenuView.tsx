import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { formatINR } from '../lib/maps.ts';
import type { Coupon, MenuItem, Restaurant } from '../types/index.ts';

interface RestaurantMenuViewProps {
  slug: string;
  onBack: () => void;
  onProceedToCheckout: () => void;
  onOpenMapsConcierge: (prefillPrompt: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const SPICE_OPTIONS = ['Mild Spice', 'Medium Spicy (Recommended)', 'Extra Andhra Spicy'];
const ADDON_OPTIONS = [
  { label: 'Extra Cooling Raita (+₹35)', price: 35 },
  { label: 'Double Mirchi Salan (+₹40)', price: 40 },
  { label: 'Boiled Egg Add-on (+₹30)', price: 30 },
];

export function RestaurantMenuView({
  slug,
  onBack,
  onProceedToCheckout,
  onOpenMapsConcierge,
  onNotify,
}: RestaurantMenuViewProps) {
  const { firebaseUser, bookmarkedIds, toggleBookmark, signInWithGoogle } = useAuth();
  const {
    restaurant: cartRestaurant,
    items: cartItems,
    appliedCoupon,
    totals,
    addItem,
    incrementItem,
    decrementItem,
    getDishQuantity,
    applyCoupon,
  } = useCart();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Menu Filters
  const [dishSearch, setDishSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [nonVegOnly, setNonVegOnly] = useState(false);
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [midPriceOnly, setMidPriceOnly] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  // Dish Customization Modal
  const [customizingDish, setCustomizingDish] = useState<MenuItem | null>(null);
  const [selectedSpice, setSelectedSpice] = useState(SPICE_OPTIONS[1]);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/restaurants/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Restaurant not found');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setRestaurant(data.restaurant);
        setMenuItems(data.menuItems || []);
        setCoupons(data.coupons || []);
        const firstCat = data.menuItems?.[0]?.category || '';
        setActiveCategory(firstCat);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load menu.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (dishSearch.trim()) {
        const q = dishSearch.toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !item.description.toLowerCase().includes(q) &&
          !item.category.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (vegOnly && !item.isVeg) return false;
      if (nonVegOnly && item.isVeg) return false;
      if (bestsellerOnly && !item.isBestseller) return false;
      if (spicyOnly && !item.isSpicy) return false;
      if (midPriceOnly && (item.price < 200 || item.price > 350)) return false;
      return true;
    });
  }, [menuItems, dishSearch, vegOnly, nonVegOnly, bestsellerOnly, spicyOnly, midPriceOnly]);

  const categorizedGroups = useMemo(() => {
    const order: string[] = [];
    const grouped: Record<string, MenuItem[]> = {};
    for (const item of filteredItems) {
      if (!grouped[item.category]) {
        grouped[item.category] = [];
        order.push(item.category);
      }
      grouped[item.category].push(item);
    }
    return order.map((category) => ({ category, items: grouped[category] }));
  }, [filteredItems]);

  const isSaved = restaurant ? bookmarkedIds.includes(restaurant.id) : false;

  const handleBookmark = async () => {
    if (!restaurant) return;
    if (!firebaseUser) {
      const ok = await signInWithGoogle();
      if (!ok) {
        onNotify('Sign in with Google to save restaurants.', 'info');
        return;
      }
    }
    const saved = await toggleBookmark(restaurant.id);
    if (saved !== null) {
      onNotify(saved ? `Saved ${restaurant.name}` : `Removed ${restaurant.name} from saved`, 'success');
    }
  };

  const handleAddClick = (dish: MenuItem) => {
    if (!restaurant) return;
    if (dish.customizable) {
      setCustomizingDish(dish);
      setSelectedSpice(dish.isSpicy ? SPICE_OPTIONS[1] : SPICE_OPTIONS[0]);
      setSelectedAddons([]);
    } else {
      addItem(restaurant, dish);
      onNotify(`Added ${dish.name} to cart`, 'success');
    }
  };

  const confirmCustomization = () => {
    if (!restaurant || !customizingDish) return;
    const addonTotal = ADDON_OPTIONS.filter((a) => selectedAddons.includes(a.label)).reduce(
      (sum, a) => sum + a.price,
      0
    );
    const customParts = [selectedSpice, ...selectedAddons.map((a) => a.split(' (+')[0])];
    const customLabel = customParts.join(' • ');
    addItem(
      restaurant,
      { ...customizingDish, price: customizingDish.price + addonTotal },
      customLabel
    );
    onNotify(`Added customized ${customizingDish.name}`, 'success');
    setCustomizingDish(null);
  };

  const findDishCartKey = (menuItemId: number) => {
    const found = cartItems.find((i) => i.menuItemId === menuItemId);
    return found?.key ?? null;
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6 animate-pulse">
        <div className="h-52 bg-surface-container-lowest rounded-2xl shadow-sm" />
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 lg:col-span-3 h-72 bg-surface-container-lowest rounded-2xl" />
          <div className="col-span-12 lg:col-span-6 space-y-4">
            <div className="h-36 bg-surface-container-lowest rounded-2xl" />
            <div className="h-36 bg-surface-container-lowest rounded-2xl" />
          </div>
          <div className="col-span-12 lg:col-span-3 h-72 bg-surface-container-lowest rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16 text-center space-y-4">
        <h2 className="text-xl font-extrabold text-on-surface">Menu unavailable</h2>
        <p className="text-sm text-on-surface-variant">{error || 'This kitchen could not be loaded.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-full bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
        >
          Back to Explore
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full pb-24 lg:pb-12">
      {/* Top Restaurant Summary & Deals Header */}
      <div className="w-full bg-surface-container-low pb-7">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
          {/* Breadcrumbs */}
          <nav className="flex items-center gap-1.5 text-xs text-on-surface-variant mb-3">
            <button type="button" onClick={onBack} className="hover:text-primary transition-colors cursor-pointer">
              Home
            </button>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span>Bengaluru</span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span>{restaurant.area}</span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span className="text-on-surface font-semibold">{restaurant.name}</span>
          </nav>

          {/* Outlet Header Card */}
          <div className="relative bg-surface-container-lowest rounded-2xl shadow-md overflow-hidden p-5 sm:p-7">
            <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-primary-fixed/35 blur-3xl pointer-events-none" />
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex items-center gap-2 flex-wrap">
                  {restaurant.isLegendary && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[10px] font-extrabold uppercase tracking-wider">
                      <span className="material-symbols-outlined text-[13px]">military_tech</span>
                      Legendary Outlet
                    </span>
                  )}
                  {restaurant.fssaiCertified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase tracking-wider">
                      <span className="material-symbols-outlined text-[13px]">verified</span>
                      FSSAI Certified
                    </span>
                  )}
                  {restaurant.isPureVeg && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary text-on-secondary text-[10px] font-extrabold uppercase tracking-wider">
                      Pure Veg
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl text-on-surface font-extrabold tracking-tight">
                    {restaurant.name}
                  </h1>
                  <span className="material-symbols-outlined material-symbols-filled text-secondary text-[24px]">
                    verified
                  </span>
                </div>

                <p className="text-sm text-on-surface-variant">{restaurant.tagline}</p>

                <div className="flex items-center gap-3 pt-1 text-on-surface-variant text-[13px] font-semibold flex-wrap">
                  <div className="flex items-center gap-1 text-on-surface font-bold">
                    <span className="material-symbols-outlined text-primary-container text-[18px]">
                      near_me
                    </span>
                    <span>{restaurant.area}</span>
                  </div>
                  <span className="w-1.5 h-1.5 rounded-full bg-outline-variant" />
                  <div className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[17px]">straighten</span>
                    <span>{restaurant.distanceKm} km away</span>
                  </div>
                  <span className="w-1.5 h-1.5 rounded-full bg-outline-variant" />
                  <div className="flex items-center gap-1 text-secondary font-bold">
                    <span className="material-symbols-outlined text-[17px]">schedule</span>
                    <span>{restaurant.deliveryTimeLabel.toLowerCase()} delivery</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="bg-surface-container rounded-2xl p-3.5 text-center flex flex-col items-center justify-center min-w-[106px]">
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-on-secondary text-xs font-bold tabular-nums">
                    <span>{restaurant.rating.toFixed(1)}</span>
                    <span className="material-symbols-outlined material-symbols-filled text-[13px]">
                      star
                    </span>
                  </div>
                  <span className="text-xs text-on-surface font-bold mt-1.5">
                    {restaurant.ratingCountLabel}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">Ratings</span>
                </div>
                <div className="bg-surface-container rounded-2xl p-3.5 text-center flex flex-col items-center justify-center min-w-[112px]">
                  <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary mb-1">
                    <span className="material-symbols-outlined text-[18px]">payments</span>
                  </div>
                  <span className="text-sm font-bold text-on-surface tabular-nums">
                    ₹{restaurant.costForTwo}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">Cost for two</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-outline-variant/20 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
                <span className="material-symbols-outlined text-secondary text-[20px]">moped</span>
                <span>Free delivery on orders above ₹800 • Sealed tamper-proof packaging</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    onOpenMapsConcierge(`Get directions and live travel time to ${restaurant.name} in ${restaurant.area}, Bengaluru`)
                  }
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant hover:bg-primary-fixed-dim/50 transition-colors text-xs font-bold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">directions</span>
                  Route on Maps
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href).catch(() => {});
                    onNotify(`Copied ${restaurant.name} menu link!`, 'success');
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors text-xs font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">share</span> Share
                </button>
                <button
                  type="button"
                  onClick={handleBookmark}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-full transition-colors text-xs font-semibold cursor-pointer ${
                    isSaved
                      ? 'bg-primary-container text-on-primary'
                      : 'bg-surface-container-high text-on-surface hover:bg-surface-container-highest'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {isSaved ? 'bookmark' : 'bookmark_border'}
                  </span>
                  {isSaved ? 'Saved' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setInfoModalOpen(true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors text-xs font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">info</span> Info
                </button>
              </div>
            </div>
          </div>

          {/* Deals & Offers */}
          {coupons.length > 0 && (
            <div className="mt-5">
              <h2 className="text-base font-extrabold text-on-surface flex items-center gap-1.5 mb-3">
                <span className="material-symbols-outlined text-primary-container text-[20px]">
                  local_offer
                </span>
                Deals &amp; Offers Just For You
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {coupons.slice(0, 3).map((coupon) => {
                  const isApplied = appliedCoupon?.code === coupon.code;
                  return (
                    <div
                      key={coupon.id}
                      className="bg-surface-container-lowest rounded-xl p-3.5 shadow-sm flex items-center gap-3 hover:shadow-md transition-shadow"
                    >
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                          coupon.badgeTone === 'secondary'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : coupon.badgeTone === 'tertiary'
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                            : 'bg-primary-fixed text-on-primary-fixed-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[22px]">
                          {coupon.badgeTone === 'secondary' ? 'redeem' : 'percent'}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary block">
                          Use Code: {coupon.code}
                        </span>
                        <p className="text-sm font-bold text-on-surface truncate">{coupon.title}</p>
                        <p className="text-xs text-on-surface-variant truncate">{coupon.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = applyCoupon(isApplied ? null : coupon);
                          onNotify(res.message, res.ok ? 'success' : 'error');
                        }}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                          isApplied
                            ? 'bg-secondary text-on-secondary'
                            : 'bg-primary-container text-on-primary hover:bg-on-primary-container'
                        }`}
                      >
                        {isApplied ? 'Applied' : 'Apply'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Dish Search & Dietary Filter Toolbar */}
      <div className="w-full bg-surface-container-lowest shadow-[0_2px_10px_rgba(0,0,0,0.04)] sticky top-20 z-30 border-b border-surface-container">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
              search
            </span>
            <input
              type="text"
              value={dishSearch}
              onChange={(e) => setDishSearch(e.target.value)}
              placeholder={`Search dishes inside ${restaurant.name}...`}
              className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-full text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary-container/30 transition-all"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => {
                setVegOnly((v) => !v);
                if (!vegOnly) setNonVegOnly(false);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                vegOnly
                  ? 'bg-secondary-container text-on-secondary-container font-bold'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-sm bg-surface-container-lowest flex items-center justify-center border border-secondary">
                <span className="w-2 h-2 rounded-full bg-secondary" />
              </span>
              Veg Only
            </button>

            <button
              type="button"
              onClick={() => {
                setNonVegOnly((v) => !v);
                if (!nonVegOnly) setVegOnly(false);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                nonVegOnly
                  ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-sm bg-surface-container-lowest flex items-center justify-center border border-tertiary">
                <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[6px] border-b-tertiary" />
              </span>
              Non-Veg
            </button>

            <button
              type="button"
              onClick={() => setBestsellerOnly((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                bestsellerOnly
                  ? 'bg-primary-fixed text-on-primary-fixed-variant font-bold'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">local_fire_department</span>
              Bestsellers
            </button>

            <button
              type="button"
              onClick={() => setSpicyOnly((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                spicyOnly
                  ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">whatshot</span>
              Spicy
            </button>

            <button
              type="button"
              onClick={() => setMidPriceOnly((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                midPriceOnly
                  ? 'bg-primary-fixed text-on-primary-fixed-variant font-bold'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              ₹200 - ₹350
            </button>
          </div>
        </div>
      </div>

      {/* 3-Column Menu Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 w-full">
        <div className="grid grid-cols-12 gap-6 items-start">
          {/* Left Sticky Category Index */}
          <aside className="col-span-12 lg:col-span-3 sticky top-36 hidden lg:block">
            <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-outline-variant/20">
                <h3 className="text-sm font-extrabold text-on-surface">Categories</h3>
                <span className="text-[11px] font-bold text-on-surface-variant uppercase">
                  {filteredItems.length} items
                </span>
              </div>
              <nav className="space-y-1">
                {categorizedGroups.map((group) => {
                  const isActive = activeCategory === group.category;
                  return (
                    <a
                      key={group.category}
                      href={`#cat-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      onClick={() => setActiveCategory(group.category)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-all ${
                        isActive
                          ? 'bg-primary-fixed text-on-primary-fixed font-bold'
                          : 'text-on-surface hover:bg-surface-container font-medium'
                      }`}
                    >
                      <span className="truncate">{group.category}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-primary-container text-on-primary'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        {group.items.length}
                      </span>
                    </a>
                  );
                })}
              </nav>
              <div className="mt-4 p-3 bg-surface-container-low rounded-xl flex items-start gap-2">
                <span className="material-symbols-outlined text-primary-container text-[19px] shrink-0 mt-0.5">
                  timer
                </span>
                <div>
                  <p className="text-xs text-on-surface font-bold">Fresh Batch Guarantee</p>
                  <p className="text-[11px] text-on-surface-variant">
                    Prepared to order in sealed containers for peak aroma at doorstep handover.
                  </p>
                </div>
              </div>
            </div>
          </aside>

          {/* Center Categorized Menu Feed */}
          <section className="col-span-12 lg:col-span-6 space-y-8">
            {categorizedGroups.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl p-10 text-center space-y-3 shadow-sm">
                <p className="text-base font-bold text-on-surface">No dishes match your filters</p>
                <button
                  type="button"
                  onClick={() => {
                    setDishSearch('');
                    setVegOnly(false);
                    setNonVegOnly(false);
                    setBestsellerOnly(false);
                    setSpicyOnly(false);
                    setMidPriceOnly(false);
                  }}
                  className="px-4 py-2 rounded-full bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
                >
                  Clear Dish Filters
                </button>
              </div>
            ) : (
              categorizedGroups.map((group) => (
                <div
                  key={group.category}
                  id={`cat-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  className="space-y-4 scroll-mt-40"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-outline-variant/30">
                    <h2 className="text-xl font-extrabold text-on-surface">{group.category}</h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface text-xs font-bold">
                      {group.items.length} {group.items.length === 1 ? 'Item' : 'Items'}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {group.items.map((dish) => {
                      const inCartSameRest = cartRestaurant?.id === restaurant.id;
                      const qty = inCartSameRest ? getDishQuantity(dish.id) : 0;
                      const existingKey = inCartSameRest ? findDishCartKey(dish.id) : null;

                      return (
                        <article
                          key={dish.id}
                          className="bg-surface-container-lowest rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row justify-between gap-4"
                        >
                          <div className="flex-1 space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {dish.isVeg ? (
                                <span
                                  className="w-4 h-4 rounded-sm bg-surface-container-lowest flex items-center justify-center border border-secondary shrink-0"
                                  title="Vegetarian"
                                >
                                  <span className="w-2 h-2 rounded-full bg-secondary" />
                                </span>
                              ) : (
                                <span
                                  className="w-4 h-4 rounded-sm bg-surface-container-lowest flex items-center justify-center border border-tertiary shrink-0"
                                  title="Non-Vegetarian"
                                >
                                  <span className="w-0 h-0 border-l-[4.5px] border-l-transparent border-r-[4.5px] border-r-transparent border-b-[7px] border-b-tertiary" />
                                </span>
                              )}
                              {dish.badge && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant font-extrabold uppercase">
                                  {dish.badge}
                                </span>
                              )}
                              {dish.isSpicy && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed-variant font-extrabold uppercase">
                                  Spicy
                                </span>
                              )}
                            </div>

                            <h3 className="text-[16px] text-on-surface font-bold leading-snug">
                              {dish.name}
                            </h3>

                            <p className="text-lg font-extrabold text-on-surface tabular-nums">
                              {formatINR(dish.price)}
                            </p>

                            <div className="flex items-center gap-1 text-secondary text-xs">
                              <span className="material-symbols-outlined material-symbols-filled text-[15px]">
                                star
                              </span>
                              <span className="font-bold tabular-nums">{dish.rating.toFixed(1)}</span>
                              <span className="text-on-surface-variant">({dish.ratingCountLabel})</span>
                            </div>

                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed line-clamp-2">
                              {dish.description}
                            </p>
                          </div>

                          <div className="relative shrink-0 flex flex-col items-center pb-5 sm:pb-3">
                            <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-xl overflow-hidden bg-surface-container">
                              <img
                                src={dish.imageUrl}
                                alt={dish.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="absolute -bottom-1 sm:bottom-0 flex flex-col items-center">
                              {qty > 0 && existingKey ? (
                                <div className="h-9 px-2 rounded-full bg-primary-container text-on-primary text-xs font-bold shadow-md flex items-center gap-2 border border-primary">
                                  <button
                                    type="button"
                                    onClick={() => decrementItem(existingKey)}
                                    className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-black/15 cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span className="px-1 font-extrabold tabular-nums">{qty}</span>
                                  <button
                                    type="button"
                                    onClick={() => incrementItem(existingKey)}
                                    className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-black/15 cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAddClick(dish)}
                                  className="h-9 px-5 rounded-full bg-surface-container-lowest text-secondary text-xs font-extrabold shadow-md hover:bg-secondary hover:text-on-secondary transition-all flex items-center justify-center border border-outline-variant/40 cursor-pointer"
                                >
                                  ADD
                                  <span className="material-symbols-outlined text-[16px] ml-1">add</span>
                                </button>
                              )}
                              {dish.customizable && (
                                <span className="text-[10px] text-on-surface-variant font-semibold mt-1">
                                  Customisable
                                </span>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Right Sticky Cart Sidebar */}
          <aside className="col-span-12 lg:col-span-3 sticky top-36 hidden lg:block">
            <div className="bg-surface-container-lowest rounded-2xl shadow-md p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary-container text-[22px]">
                    shopping_cart
                  </span>
                  <h3 className="text-base font-extrabold text-on-surface">Your Cart</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase tabular-nums">
                  {totals.itemCount} {totals.itemCount === 1 ? 'Item' : 'Items'}
                </span>
              </div>

              {cartItems.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <span className="material-symbols-outlined text-4xl text-outline-variant">
                    takeout_dining
                  </span>
                  <p className="text-sm font-bold text-on-surface">Your basket is empty</p>
                  <p className="text-xs text-on-surface-variant">
                    Add signature dishes from {restaurant.name} to build your meal.
                  </p>
                </div>
              ) : (
                <>
                  {cartRestaurant && cartRestaurant.id !== restaurant.id && (
                    <div className="p-2.5 rounded-xl bg-primary-fixed/50 text-xs text-on-primary-fixed-variant font-semibold">
                      Cart currently holds items from <strong>{cartRestaurant.name}</strong>. Adding from here will switch restaurants.
                    </div>
                  )}

                  <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                    {cartItems.map((item) => (
                      <div key={item.key} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                                item.isVeg ? 'border-secondary' : 'border-tertiary'
                              }`}
                            >
                              {item.isVeg ? (
                                <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                              ) : (
                                <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-tertiary" />
                              )}
                            </span>
                            <p className="text-xs font-bold text-on-surface leading-tight truncate">
                              {item.name}
                            </p>
                          </div>
                          {item.customization && (
                            <p className="text-[11px] text-on-surface-variant pl-5 truncate">
                              {item.customization}
                            </p>
                          )}
                          <p className="text-xs font-semibold text-on-surface-variant pl-5 tabular-nums mt-0.5">
                            {formatINR(item.price * item.quantity)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 bg-surface-container-low rounded-lg px-1.5 py-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => decrementItem(item.key)}
                            className="w-5 h-5 text-primary-container font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <span className="text-xs font-bold w-4 text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => incrementItem(item.key)}
                            className="w-5 h-5 text-primary-container font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-outline-variant/20 space-y-1.5 text-xs">
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Subtotal</span>
                      <span className="font-bold text-on-surface tabular-nums">
                        {formatINR(totals.itemSubtotal)}
                      </span>
                    </div>
                    {totals.discountAmount > 0 && (
                      <div className="flex justify-between text-secondary font-semibold">
                        <span>Coupon ({appliedCoupon?.code})</span>
                        <span className="tabular-nums">- {formatINR(totals.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-extrabold text-on-surface pt-1">
                      <span>Est. Total</span>
                      <span className="tabular-nums">{formatINR(totals.totalAmount, true)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onProceedToCheckout}
                    className="w-full py-3 rounded-xl bg-primary-container hover:bg-on-primary-container text-on-primary text-xs font-extrabold uppercase tracking-wider shadow-md shadow-primary-container/25 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Checkout</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Floating Bottom Cart Bar */}
      {totals.itemCount > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-40 lg:hidden">
          <button
            type="button"
            onClick={onProceedToCheckout}
            className="w-full bg-primary-container text-on-primary rounded-2xl px-5 py-3.5 shadow-2xl flex items-center justify-between cursor-pointer"
          >
            <div className="text-left">
              <p className="text-xs font-extrabold uppercase tracking-wide tabular-nums">
                {totals.itemCount} {totals.itemCount === 1 ? 'Item' : 'Items'} •{' '}
                {formatINR(totals.totalAmount, true)}
              </p>
              <p className="text-[11px] opacity-90">
                {cartRestaurant?.name} • Extra charges may apply
              </p>
            </div>
            <span className="flex items-center gap-1 text-xs font-extrabold uppercase">
              View Cart
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </span>
          </button>
        </div>
      )}

      {/* Dish Customization Modal */}
      {customizingDish && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 border-b border-surface-container flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
                  Customize Your Dish
                </p>
                <h3 className="text-lg font-extrabold text-on-surface">{customizingDish.name}</h3>
                <p className="text-sm font-bold text-on-surface-variant tabular-nums">
                  Base Price: {formatINR(customizingDish.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingDish(null)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[65vh] overflow-y-auto">
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-on-surface">
                  Spice Preference (Choose 1)
                </p>
                <div className="space-y-2">
                  {SPICE_OPTIONS.map((opt) => (
                    <label
                      key={opt}
                      className={`flex items-center justify-between p-3 rounded-xl cursor-pointer transition-colors ${
                        selectedSpice === opt
                          ? 'bg-primary-fixed/60 border border-primary-container'
                          : 'bg-surface-container-low hover:bg-surface-container'
                      }`}
                    >
                      <span className="text-sm font-semibold text-on-surface">{opt}</span>
                      <input
                        type="radio"
                        name="spice"
                        checked={selectedSpice === opt}
                        onChange={() => setSelectedSpice(opt)}
                        className="accent-primary-container w-4 h-4"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-on-surface">
                  Accompaniments (Optional)
                </p>
                <div className="space-y-2">
                  {ADDON_OPTIONS.map((addon) => {
                    const checked = selectedAddons.includes(addon.label);
                    return (
                      <label
                        key={addon.label}
                        className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-on-surface">{addon.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAddons((prev) =>
                              checked ? prev.filter((x) => x !== addon.label) : [...prev, addon.label]
                            )
                          }
                          className="accent-secondary w-4 h-4"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-surface-container bg-surface-container-low/50">
              <button
                type="button"
                onClick={confirmCustomization}
                className="w-full py-3 rounded-xl bg-primary-container hover:bg-on-primary-container text-on-primary text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  Add Item •{' '}
                  {formatINR(
                    customizingDish.price +
                      ADDON_OPTIONS.filter((a) => selectedAddons.includes(a.label)).reduce(
                        (s, a) => s + a.price,
                        0
                      )
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restaurant Info Modal */}
      {infoModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-on-surface">{restaurant.name}</h3>
              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <p className="text-sm text-on-surface-variant">{restaurant.tagline}</p>
            <div className="space-y-2 text-xs text-on-surface-variant bg-surface-container-low p-4 rounded-xl">
              <p>
                <strong className="text-on-surface">Locality:</strong> {restaurant.area}, {restaurant.city}
              </p>
              <p>
                <strong className="text-on-surface">Cuisines:</strong> {restaurant.cuisines}
              </p>
              <p>
                <strong className="text-on-surface">Hygiene:</strong> FSSAI Lic. No. 11224334001892
              </p>
              <p>
                <strong className="text-on-surface">Average Cost:</strong> ₹{restaurant.costForTwo} for two
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
