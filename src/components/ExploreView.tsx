import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { CRAVEHUB_IMAGES } from '../lib/maps.ts';
import type { AppView, Restaurant } from '../types/index.ts';

interface ExploreViewProps {
  restaurants: Restaurant[];
  loading: boolean;
  onSelectRestaurant: (slug: string) => void;
  onNavigate: (view: AppView) => void;
  onClaimCouponCode: (code: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const CUISINES = [
  { label: 'Biryani', image: CRAVEHUB_IMAGES.biryani },
  { label: 'Pizza', image: CRAVEHUB_IMAGES.pizza },
  { label: 'North Indian', image: CRAVEHUB_IMAGES.northIndian },
  { label: 'Burgers', image: CRAVEHUB_IMAGES.burger },
  { label: 'Rolls', image: CRAVEHUB_IMAGES.rolls },
  { label: 'Chinese', image: CRAVEHUB_IMAGES.asian },
  { label: 'South Indian', image: CRAVEHUB_IMAGES.southIndian },
  { label: 'Desserts', image: CRAVEHUB_IMAGES.desserts },
  { label: 'Healthy', image: CRAVEHUB_IMAGES.rolls },
  { label: 'Shawarma', image: CRAVEHUB_IMAGES.andhra },
];

const HERO_SLIDES = [
  {
    primary: {
      badge: 'First Order Special',
      title: 'FLAT 50% OFF',
      subtitle: "Up to ₹120 on your feast from Bengaluru's top kitchens",
      code: 'WELCOME50',
      image: CRAVEHUB_IMAGES.biryani,
      targetSlug: 'meghana-foods',
    },
    secondary: {
      badge: 'Gourmet Selection',
      title: 'Gourmet Delights 30% OFF',
      subtitle: "Magnolia Bakery, Glen's Bakehouse, Daily Sushi & crafted patisseries.",
      code: 'GOURMET30',
      image: CRAVEHUB_IMAGES.pizza,
      targetSlug: 'glens-bakehouse',
    },
  },
  {
    primary: {
      badge: 'Andhra Spice Fest',
      title: 'FLAT ₹100 OFF',
      subtitle: 'Signature Meghana Dum Biryani & Chicken 65 delivered piping hot',
      code: 'MEGHANA100',
      image: CRAVEHUB_IMAGES.andhra,
      targetSlug: 'meghana-foods',
    },
    secondary: {
      badge: 'Pure Veg Heritage',
      title: 'Classic Dosa & Sundaes',
      subtitle: 'Vidyarthi Bhavan Benne Dosa & Corner House Death By Chocolate.',
      code: 'PUREVEG40',
      image: CRAVEHUB_IMAGES.southIndian,
      targetSlug: 'vidyarthi-bhavan',
    },
  },
];

type SortMode = 'relevance' | 'delivery' | 'rating' | 'costLow' | 'costHigh';

export function ExploreView({
  restaurants,
  loading,
  onSelectRestaurant,
  onNavigate,
  onClaimCouponCode,
  onNotify,
}: ExploreViewProps) {
  const { firebaseUser, bookmarkedIds, toggleBookmark, signInWithGoogle, activeLocation } = useAuth();

  const [heroIndex, setHeroIndex] = useState(0);
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [fastDelivery, setFastDelivery] = useState(false);
  const [pureVeg, setPureVeg] = useState(false);
  const [offersOnly, setOffersOnly] = useState(false);
  const [priceRange, setPriceRange] = useState(false);
  const [rating45Plus, setRating45Plus] = useState(false);
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('relevance');
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);

  const cuisineRailRef = useRef<HTMLDivElement | null>(null);

  const chains = useMemo(() => restaurants.filter((r) => r.isChain), [restaurants]);

  const filteredRestaurants = useMemo(() => {
    let list = [...restaurants];

    if (selectedCuisine) {
      const q = selectedCuisine.toLowerCase();
      list = list.filter(
        (r) => r.cuisines.toLowerCase().includes(q) || r.tagline.toLowerCase().includes(q)
      );
    }
    if (fastDelivery) list = list.filter((r) => r.deliveryMins <= 25);
    if (pureVeg) list = list.filter((r) => r.isPureVeg);
    if (offersOnly) list = list.filter((r) => Boolean(r.offerBadge));
    if (priceRange) list = list.filter((r) => r.costForTwo >= 300 && r.costForTwo <= 600);
    if (rating45Plus) list = list.filter((r) => r.rating >= 4.5);
    if (bestsellerOnly) list = list.filter((r) => r.isBestseller);

    switch (sortBy) {
      case 'delivery':
        list.sort((a, b) => a.deliveryMins - b.deliveryMins);
        break;
      case 'rating':
        list.sort((a, b) => b.rating - a.rating);
        break;
      case 'costLow':
        list.sort((a, b) => a.costForTwo - b.costForTwo);
        break;
      case 'costHigh':
        list.sort((a, b) => b.costForTwo - a.costForTwo);
        break;
      default:
        break;
    }

    return list;
  }, [
    restaurants,
    selectedCuisine,
    fastDelivery,
    pureVeg,
    offersOnly,
    priceRange,
    rating45Plus,
    bestsellerOnly,
    sortBy,
  ]);

  const hasActiveFilter =
    Boolean(selectedCuisine) ||
    fastDelivery ||
    pureVeg ||
    offersOnly ||
    priceRange ||
    rating45Plus ||
    bestsellerOnly ||
    sortBy !== 'relevance';

  const resetFilters = () => {
    setSelectedCuisine(null);
    setFastDelivery(false);
    setPureVeg(false);
    setOffersOnly(false);
    setPriceRange(false);
    setRating45Plus(false);
    setBestsellerOnly(false);
    setSortBy('relevance');
  };

  const handleToggleBookmark = async (e: React.MouseEvent, restaurant: Restaurant) => {
    e.stopPropagation();
    if (!firebaseUser) {
      const signed = await signInWithGoogle();
      if (!signed) {
        onNotify('Sign in with Google to save your favourite kitchens.', 'info');
        return;
      }
    }
    const saved = await toggleBookmark(restaurant.id);
    if (saved !== null) {
      onNotify(
        saved ? `Saved ${restaurant.name} to your favourites.` : `Removed ${restaurant.name} from favourites.`,
        'success'
      );
    }
  };

  const handleCopyCode = (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(code).catch(() => {});
    onClaimCouponCode(code);
    onNotify(`Code ${code} copied & ready for your cart!`, 'success');
  };

  const activeHero = HERO_SLIDES[heroIndex];

  const offerBadgeClass = (tone: string) => {
    if (tone === 'tertiary') return 'bg-tertiary text-on-tertiary';
    if (tone === 'secondary') return 'bg-secondary text-on-secondary';
    return 'bg-primary-container text-on-primary';
  };

  return (
    <div className="flex flex-col w-full">
      {/* SECTION 1: PROMOTIONAL HERO BENTO BANNERS */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-primary font-bold">
              Curated Offers
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
            <span className="text-xs text-on-surface-variant font-medium">
              Delivering to {activeLocation.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous promo"
              onClick={() => setHeroIndex((prev) => (prev === 0 ? HERO_SLIDES.length - 1 : prev - 1))}
              className="w-9 h-9 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center hover:bg-surface-container transition-all active:scale-95 text-on-surface cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>
            <button
              type="button"
              aria-label="Next promo"
              onClick={() => setHeroIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
              className="w-9 h-9 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center hover:bg-surface-container transition-all active:scale-95 text-on-surface cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Primary Banner (7 cols) */}
          <div
            onClick={() => onSelectRestaurant(activeHero.primary.targetSlug)}
            className="md:col-span-7 relative rounded-2xl overflow-hidden shadow-md group cursor-pointer bg-inverse-surface"
          >
            <img
              src={activeHero.primary.image}
              alt={activeHero.primary.title}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-inverse-surface via-inverse-surface/80 to-transparent" />
            <div className="relative z-10 p-7 sm:p-8 flex flex-col justify-between h-full min-h-[250px] max-w-lg">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-on-primary text-[10px] font-extrabold tracking-wider uppercase shadow-sm">
                  <span className="material-symbols-outlined text-[13px]">bolt</span>
                  {activeHero.primary.badge}
                </span>
                <h1 className="text-3xl sm:text-4xl text-on-primary tracking-tight font-extrabold leading-none">
                  {activeHero.primary.title}
                </h1>
                <p className="text-sm text-surface-dim font-medium">
                  {activeHero.primary.subtitle}
                </p>
              </div>
              <div className="pt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => handleCopyCode(e, activeHero.primary.code)}
                  className="inline-flex items-center gap-2 bg-surface-container-lowest/15 backdrop-blur-md px-3 py-1.5 rounded-lg text-on-primary hover:bg-surface-container-lowest/25 transition-colors cursor-pointer"
                >
                  <span className="text-[10px] text-surface-dim uppercase font-bold">USE CODE</span>
                  <span className="text-xs font-extrabold tracking-widest text-primary-fixed">
                    {activeHero.primary.code}
                  </span>
                  <span className="material-symbols-outlined text-[15px] text-primary-fixed">
                    content_copy
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClaimCouponCode(activeHero.primary.code);
                    onSelectRestaurant(activeHero.primary.targetSlug);
                  }}
                  className="px-5 py-2 rounded-full bg-primary-container text-on-primary text-xs font-bold shadow-md shadow-primary-container/30 hover:bg-on-primary-container transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Claim Offer</span>
                  <span className="material-symbols-outlined text-[17px]">arrow_right_alt</span>
                </button>
              </div>
            </div>
          </div>

          {/* Secondary Banner (5 cols) */}
          <div
            onClick={() => onSelectRestaurant(activeHero.secondary.targetSlug)}
            className="md:col-span-5 relative rounded-2xl overflow-hidden shadow-md group cursor-pointer bg-inverse-surface"
          >
            <img
              src={activeHero.secondary.image}
              alt={activeHero.secondary.title}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r from-on-surface via-on-surface/80 to-transparent" />
            <div className="relative z-10 p-6 sm:p-7 flex flex-col justify-between h-full min-h-[250px]">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-on-secondary text-[10px] font-extrabold tracking-wider uppercase">
                  <span className="material-symbols-outlined text-[13px]">stars</span>
                  {activeHero.secondary.badge}
                </span>
                <h2 className="text-2xl text-on-primary font-extrabold tracking-tight leading-snug">
                  {activeHero.secondary.title}
                </h2>
                <p className="text-sm text-surface-dim line-clamp-2">
                  {activeHero.secondary.subtitle}
                </p>
              </div>
              <div className="pt-4 flex items-center justify-between">
                <span className="text-[11px] text-primary-fixed font-bold tracking-wide uppercase">
                  Code: {activeHero.secondary.code}
                </span>
                <span className="w-10 h-10 rounded-full bg-primary-container text-on-primary flex items-center justify-center shadow-md group-hover:translate-x-1 transition-transform">
                  <span className="material-symbols-outlined text-[20px]">east</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GOOGLE MAPS CONCIERGE CALLOUT STRIP */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-2">
        <div className="rounded-2xl bg-gradient-to-r from-surface-container-lowest via-primary-fixed/30 to-secondary-container/25 border border-outline-variant/30 p-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-on-surface text-surface-container-lowest flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-primary-container text-[24px]">
                map
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-on-surface">
                  CraveHub Google Maps Places &amp; Routes Concierge
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase">
                  Live Maps Data
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                Ask for real-time Bengaluru eateries open now, ratings, or turn-by-turn scooter &amp; driving directions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="shrink-0 px-4 py-2.5 rounded-full bg-on-surface hover:bg-primary text-surface-container-lowest text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Open Maps Agent</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </button>
        </div>
      </section>

      {/* SECTION 2: WHAT'S ON YOUR MIND? (CIRCULAR CUISINE CAROUSEL) */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
              What&apos;s on your mind?
            </h2>
            <p className="text-xs text-on-surface-variant">
              Handpicked culinary styles curated for your mood
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous cuisine"
              onClick={() => cuisineRailRef.current?.scrollBy({ left: -280, behavior: 'smooth' })}
              className="w-8 h-8 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center text-on-surface hover:bg-surface-container transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_left</span>
            </button>
            <button
              type="button"
              aria-label="Next cuisine"
              onClick={() => cuisineRailRef.current?.scrollBy({ left: 280, behavior: 'smooth' })}
              className="w-8 h-8 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center text-on-surface hover:bg-surface-container transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </button>
          </div>
        </div>

        <div
          ref={cuisineRailRef}
          className="flex items-center gap-5 overflow-x-auto scroll-smooth pb-2 no-scrollbar select-none"
        >
          {CUISINES.map((c) => {
            const active = selectedCuisine === c.label;
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => setSelectedCuisine(active ? null : c.label)}
                className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
              >
                <div
                  className={`w-22 h-22 sm:w-24 sm:h-24 rounded-full overflow-hidden p-1 transition-all ${
                    active
                      ? 'ring-2 ring-primary-container bg-primary-fixed scale-105 shadow-md'
                      : 'bg-surface-container-lowest shadow-sm group-hover:shadow-md group-hover:scale-105'
                  }`}
                >
                  <img
                    src={c.image}
                    alt={c.label}
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>
                <span
                  className={`text-[13px] font-semibold transition-colors ${
                    active ? 'text-primary-container font-bold' : 'text-on-surface group-hover:text-primary-container'
                  }`}
                >
                  {c.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: TOP RESTAURANT CHAINS IN BANGALORE */}
      {chains.length > 0 && (
        <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary-container text-[22px]">
                  workspace_premium
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                  Top restaurant chains in Bangalore
                </h2>
              </div>
              <p className="text-xs text-on-surface-variant">
                Iconic legendary eateries celebrated by thousands daily
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {chains.map((r) => {
              const saved = bookmarkedIds.includes(r.id);
              return (
                <div
                  key={r.id}
                  onClick={() => onSelectRestaurant(r.slug)}
                  className="bg-surface-container-lowest rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 group cursor-pointer flex flex-col"
                >
                  <div className="relative w-full aspect-[16/10] overflow-hidden bg-surface-container">
                    <img
                      src={r.imageUrl}
                      alt={r.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-on-primary">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded shadow-sm tracking-wide uppercase ${offerBadgeClass(
                          r.offerTone
                        )}`}
                      >
                        {r.offerBadge}
                      </span>
                      <span className="text-[11px] font-bold bg-inverse-surface/85 backdrop-blur-sm px-2 py-0.5 rounded text-surface tabular-nums">
                        {r.deliveryTimeLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Save ${r.name}`}
                      onClick={(e) => handleToggleBookmark(e, r)}
                      className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
                        saved
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-inverse-surface/45 text-on-primary hover:bg-primary-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {saved ? 'bookmark' : 'bookmark_border'}
                      </span>
                    </button>
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[16px] font-bold text-on-surface truncate group-hover:text-primary-container transition-colors">
                          {r.name}
                        </h3>
                        <div className="flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-secondary text-on-secondary text-[11px] font-bold shrink-0 tabular-nums">
                          <span>{r.rating.toFixed(1)}</span>
                          <span className="material-symbols-outlined material-symbols-filled text-[13px]">
                            star
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-on-surface-variant truncate mt-0.5">{r.cuisines}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-surface-container text-xs">
                      <div className="flex items-center gap-1 text-on-surface-variant truncate">
                        <span className="material-symbols-outlined text-[15px] text-primary-container">
                          near_me
                        </span>
                        <span className="truncate">
                          {r.distanceKm} km • {r.area}
                        </span>
                      </div>
                      <span className="font-semibold text-on-surface shrink-0 tabular-nums">
                        ₹{r.costForTwo} for two
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 4: STICKY FILTER TOOLBAR */}
      <div className="sticky top-20 z-30 w-full bg-surface-container-lowest/95 backdrop-blur-md shadow-sm border-y border-surface-container mt-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="shrink-0 hidden xl:block">
            <h3 className="text-[16px] font-extrabold text-on-surface">
              Restaurants with online food delivery
            </h3>
            <p className="text-xs text-on-surface-variant tabular-nums">
              {filteredRestaurants.length} curated Bengaluru kitchens open right now
            </p>
          </div>

          <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            {/* Sort Dropdown */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSortDropdownOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">tune</span>
                <span>
                  Sort:{' '}
                  {sortBy === 'relevance'
                    ? 'Relevance'
                    : sortBy === 'delivery'
                    ? 'Delivery Time'
                    : sortBy === 'rating'
                    ? 'Top Rated'
                    : sortBy === 'costLow'
                    ? 'Cost: Low to High'
                    : 'Cost: High to Low'}
                </span>
                <span className="material-symbols-outlined text-[16px]">keyboard_arrow_down</span>
              </button>
              {sortDropdownOpen && (
                <div className="absolute left-0 mt-1.5 w-48 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/30 py-1 z-50">
                  {(
                    [
                      ['relevance', 'Relevance (Default)'],
                      ['delivery', 'Fastest Delivery'],
                      ['rating', 'Ratings: High to Low'],
                      ['costLow', 'Cost: Low to High'],
                      ['costHigh', 'Cost: High to Low'],
                    ] as Array<[SortMode, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setSortBy(val);
                        setSortDropdownOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs font-semibold hover:bg-surface-container-low cursor-pointer ${
                        sortBy === val ? 'text-primary-container font-bold' : 'text-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFastDelivery((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                fastDelivery
                  ? 'bg-primary-fixed text-on-primary-fixed-variant font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px] text-primary-container">
                electric_bolt
              </span>
              <span>Fast Delivery (&le;25 mins)</span>
            </button>

            <button
              type="button"
              onClick={() => setPureVeg((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                pureVeg
                  ? 'bg-secondary-container text-on-secondary-container font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span className="w-3.5 h-3.5 border border-secondary flex items-center justify-center rounded-sm bg-surface-container-lowest">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
              </span>
              <span>Pure Veg</span>
            </button>

            <button
              type="button"
              onClick={() => setOffersOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                offersOnly
                  ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px] text-tertiary">local_offer</span>
              <span>Offers</span>
            </button>

            <button
              type="button"
              onClick={() => setPriceRange((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                priceRange
                  ? 'bg-primary-fixed text-on-primary-fixed-variant font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span>₹300 - ₹600</span>
            </button>

            <button
              type="button"
              onClick={() => setRating45Plus((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                rating45Plus
                  ? 'bg-secondary-container text-on-secondary-container font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined material-symbols-filled text-[15px] text-secondary">
                star
              </span>
              <span>Ratings 4.5+</span>
            </button>

            <button
              type="button"
              onClick={() => setBestsellerOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                bestsellerOnly
                  ? 'bg-primary-fixed text-on-primary-fixed-variant font-bold shadow-sm'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span>Bestseller</span>
            </button>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 text-xs font-bold text-primary hover:underline shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 5: MAIN DISCOVERY RESTAURANT GRID (4 COLUMNS) */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
              {selectedCuisine ? `${selectedCuisine} Kitchens in Bengaluru` : 'Explore Curated Bengaluru Kitchens'}
            </h2>
            <p className="text-xs text-on-surface-variant">
              Click any restaurant to browse full categorized menus &amp; customize dishes
            </p>
          </div>
          {selectedCuisine && (
            <button
              type="button"
              onClick={() => setSelectedCuisine(null)}
              className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>{selectedCuisine}</span>
              <span className="material-symbols-outlined text-[14px]">close</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="bg-surface-container-lowest rounded-2xl overflow-hidden shadow-sm animate-pulse"
              >
                <div className="w-full aspect-[4/3] bg-surface-container-high" />
                <div className="p-4 space-y-2.5">
                  <div className="h-4 bg-surface-container-high rounded w-2/3" />
                  <div className="h-3 bg-surface-container rounded w-5/6" />
                  <div className="h-3 bg-surface-container rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredRestaurants.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-12 text-center shadow-sm space-y-3">
            <span className="material-symbols-outlined text-4xl text-primary-container">
              restaurant_menu
            </span>
            <h3 className="text-lg font-extrabold text-on-surface">
              No kitchens match these exact filters
            </h3>
            <p className="text-sm text-on-surface-variant max-w-md mx-auto">
              Try resetting your filters or ask our Google Maps Concierge to discover live places open near you right now.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="px-5 py-2.5 rounded-full bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
              >
                Reset All Filters
              </button>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="px-5 py-2.5 rounded-full bg-surface-container text-on-surface text-xs font-bold cursor-pointer"
              >
                Ask Maps Concierge
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filteredRestaurants.map((r) => {
              const saved = bookmarkedIds.includes(r.id);
              return (
                <article
                  key={r.id}
                  onClick={() => onSelectRestaurant(r.slug)}
                  className="bg-surface-container-lowest rounded-2xl overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group cursor-pointer flex flex-col"
                >
                  <div className="relative w-full aspect-[4/3] overflow-hidden bg-surface-container">
                    <img
                      src={r.imageUrl}
                      alt={r.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between text-on-primary">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded shadow-sm tracking-wide uppercase ${offerBadgeClass(
                          r.offerTone
                        )}`}
                      >
                        {r.offerBadge}
                      </span>
                      <span className="text-[11px] font-bold bg-inverse-surface/85 backdrop-blur-sm px-2 py-0.5 rounded text-surface tabular-nums">
                        {r.deliveryTimeLabel}
                      </span>
                    </div>
                    {r.isPureVeg && (
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-secondary text-on-secondary text-[10px] font-extrabold uppercase">
                        Pure Veg
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Bookmark ${r.name}`}
                      onClick={(e) => handleToggleBookmark(e, r)}
                      className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
                        saved
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-inverse-surface/45 text-on-primary hover:bg-primary-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {saved ? 'bookmark' : 'bookmark_border'}
                      </span>
                    </button>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[16px] font-bold text-on-surface truncate group-hover:text-primary-container transition-colors">
                          {r.name}
                        </h3>
                        <div className="flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-secondary text-on-secondary text-[11px] font-bold shrink-0 tabular-nums">
                          <span>{r.rating.toFixed(1)}</span>
                          <span className="material-symbols-outlined material-symbols-filled text-[13px]">
                            star
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-on-surface-variant truncate mt-1">{r.cuisines}</p>
                    </div>
                    <div className="flex items-center justify-between pt-3 mt-3 border-t border-surface-container text-xs">
                      <span className="text-on-surface-variant truncate">
                        {r.area} • {r.distanceKm} km
                      </span>
                      <span className="font-bold text-on-surface shrink-0 tabular-nums">
                        ₹{r.costForTwo} for two
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
