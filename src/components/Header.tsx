import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { formatINR } from '../lib/maps.ts';
import type { AppView, Restaurant } from '../types/index.ts';
import { PlaceAutocompleteInput } from './PlaceAutocompleteInput.tsx';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  restaurants: Restaurant[];
  onSelectRestaurant: (slug: string) => void;
  onOpenOrders: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function Header({
  currentView,
  onNavigate,
  restaurants,
  onSelectRestaurant,
  onOpenOrders,
  onNotify,
}: HeaderProps) {
  const {
    firebaseUser,
    profile,
    addresses,
    activeLocation,
    setActiveLocation,
    signInWithGoogle,
    signingIn,
    logout,
    orders,
  } = useAuth();
  const { totals } = useCart();

  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  // Keyboard shortcut Cmd+K / Ctrl+K for global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen(true);
      } else if (e.key === 'Escape') {
        setSearchModalOpen(false);
        setLocationModalOpen(false);
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searchResults = searchQuery.trim()
    ? restaurants.filter((r) => {
        const q = searchQuery.toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          r.cuisines.toLowerCase().includes(q) ||
          r.area.toLowerCase().includes(q) ||
          r.tagline.toLowerCase().includes(q)
        );
      })
    : restaurants.slice(0, 6);

  const activeOrder = orders.find((o) => o.status !== 'delivered') || orders[0];

  const handleSignIn = async () => {
    const ok = await signInWithGoogle();
    if (ok) {
      onNotify('Signed in with Google. Your addresses, bookmarks & orders are synced.', 'success');
    }
  };

  return (
    <>
      <header className="sticky top-0 left-0 right-0 w-full z-40 bg-surface-container-lowest/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.06)]">
        <div className="h-20 max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Brand + Deliver To */}
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="flex items-center gap-2 group cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center shadow-md shadow-primary-container/20 group-hover:scale-105 transition-transform">
                <span className="material-symbols-outlined text-on-primary text-[24px]">
                  lunch_dining
                </span>
              </div>
              <span className="text-2xl tracking-tight text-on-surface font-extrabold">
                Crave<span className="text-primary-container">Hub</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              className="hidden xl:flex items-center gap-1.5 pl-4 border-l border-outline-variant/40 text-left group cursor-pointer"
            >
              <span className="material-symbols-outlined text-primary-container text-[20px]">
                location_on
              </span>
              <div className="flex flex-col">
                <span className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider leading-tight">
                  Deliver to
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[13px] text-on-surface font-semibold truncate max-w-[165px]">
                    {activeLocation.label}
                  </span>
                  <span className="material-symbols-outlined text-on-surface-variant text-[16px] group-hover:text-primary transition-colors">
                    expand_more
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Search Trigger */}
          <div className="flex-1 max-w-md mx-auto hidden lg:block">
            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              className="w-full h-11 px-4 bg-surface-container-low hover:bg-surface-container rounded-full flex items-center justify-between text-on-surface-variant transition-all cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-sm truncate">
                <span className="material-symbols-outlined text-[20px]">search</span>
                <span>Search for restaurant, cuisine or a dish...</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-surface-container-highest/70 text-[11px] font-bold text-on-surface-variant">
                ⌘K
              </span>
            </button>
          </div>

          {/* Nav Links + Cart + Profile */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <nav className="hidden md:flex items-center gap-5">
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className={`text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  currentView === 'agent'
                    ? 'text-primary-container font-bold'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[19px] text-primary-container">
                  explore
                </span>
                <span>Maps Concierge</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('offers')}
                className={`text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  currentView === 'offers'
                    ? 'text-primary-container font-bold'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="relative flex items-center">
                  <span className="material-symbols-outlined text-[19px] text-tertiary">
                    local_offer
                  </span>
                  <span className="absolute -top-2 -right-3 px-1 py-0.2 rounded-full bg-tertiary text-on-tertiary text-[9px] font-extrabold uppercase">
                    New
                  </span>
                </span>
                <span>Offers</span>
              </button>

              {activeOrder ? (
                <button
                  type="button"
                  onClick={() => onNavigate('tracking')}
                  className={`text-[13px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    currentView === 'tracking'
                      ? 'text-secondary font-bold'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
                  <span>Track Order</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="text-[13px] font-semibold text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                >
                  Orders
                </button>
              )}
            </nav>

            {/* Cart Button */}
            <button
              type="button"
              onClick={() => {
                if (totals.itemCount === 0) {
                  onSelectRestaurant('meghana-foods');
                  onNotify('Your cart is empty — explore Meghana Foods to start ordering!', 'info');
                } else {
                  onNavigate('checkout');
                }
              }}
              className="flex items-center gap-2 bg-primary-container text-on-primary px-4 py-2.5 rounded-full shadow-md shadow-primary-container/25 hover:bg-on-primary-container transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">shopping_bag</span>
              <div className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                <span>
                  {totals.itemCount} {totals.itemCount === 1 ? 'Item' : 'Items'}
                </span>
                {totals.itemCount > 0 && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-on-primary/60" />
                    <span>{formatINR(totals.totalAmount)}</span>
                  </>
                )}
              </div>
            </button>

            {/* Auth / Profile */}
            <div className="relative">
              {firebaseUser ? (
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer"
                >
                  {firebaseUser.photoURL ? (
                    <img
                      src={firebaseUser.photoURL}
                      alt={profile?.name || 'User'}
                      className="w-8 h-8 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-on-primary font-bold text-xs">
                      {(profile?.name || firebaseUser.displayName || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden sm:inline text-xs font-bold text-on-surface max-w-[90px] truncate">
                    {profile?.name || firebaseUser.displayName?.split(' ')[0] || 'Account'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleSignIn}
                  className="h-9 px-3.5 rounded-full bg-on-surface text-surface-container-lowest text-xs font-bold hover:bg-primary transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]">login</span>
                  <span>{signingIn ? 'Signing in...' : 'Sign In'}</span>
                </button>
              )}

              {profileMenuOpen && firebaseUser && (
                <div className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-2xl shadow-xl border border-outline-variant/30 p-2 z-50">
                  <div className="px-3 py-2.5 border-b border-surface-container">
                    <p className="text-sm font-bold text-on-surface truncate">
                      {profile?.name || firebaseUser.displayName}
                    </p>
                    <p className="text-xs text-on-surface-variant truncate">{firebaseUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenOrders();
                    }}
                    className="w-full px-3 py-2 text-left text-sm font-semibold text-on-surface hover:bg-surface-container-low rounded-xl flex items-center gap-2 mt-1"
                  >
                    <span className="material-symbols-outlined text-[18px] text-primary-container">
                      receipt_long
                    </span>
                    <span>Order History ({orders.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLocationModalOpen(true);
                    }}
                    className="w-full px-3 py-2 text-left text-sm font-semibold text-on-surface hover:bg-surface-container-low rounded-xl flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[18px] text-secondary">
                      home_pin
                    </span>
                    <span>Saved Addresses ({addresses.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setProfileMenuOpen(false);
                      await logout();
                      onNotify('Signed out cleanly.', 'info');
                    }}
                    className="w-full px-3 py-2 text-left text-sm font-semibold text-tertiary hover:bg-tertiary-fixed/40 rounded-xl flex items-center gap-2 mt-1"
                  >
                    <span className="material-symbols-outlined text-[18px]">logout</span>
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Quick Nav Strip */}
        <div className="flex md:hidden items-center justify-around border-t border-surface-container px-2 py-2 bg-surface-container-lowest">
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
              currentView === 'explore' ? 'bg-primary-fixed text-on-primary-fixed' : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">storefront</span>
            Explore
          </button>
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
              currentView === 'agent' ? 'bg-primary-fixed text-on-primary-fixed' : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">explore</span>
            Maps Agent
          </button>
          <button
            type="button"
            onClick={() => onNavigate('offers')}
            className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
              currentView === 'offers' ? 'bg-primary-fixed text-on-primary-fixed' : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">local_offer</span>
            Offers
          </button>
          <button
            type="button"
            onClick={() => setSearchModalOpen(true)}
            className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full text-on-surface-variant"
          >
            <span className="material-symbols-outlined text-[16px]">search</span>
            Search
          </button>
        </div>
      </header>

      {/* Location Picker Modal powered by Google Places Autocomplete */}
      {locationModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-on-surface">Choose Delivery Location</h3>
                <p className="text-xs text-on-surface-variant">
                  Search any Bengaluru locality using live Google Maps Places
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <PlaceAutocompleteInput
              placeholder="Search Koramangala, Indiranagar, HSR, Bellandur..."
              onSelect={(place) => {
                setActiveLocation({
                  label: place.name,
                  addressLine: place.addressLine,
                  lat: place.lat,
                  lng: place.lng,
                  addressId: null,
                });
                setLocationModalOpen(false);
                onNotify(`Delivery location updated to ${place.name}`, 'success');
              }}
            />

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                {addresses.length > 0 ? 'Your Saved Addresses' : 'Popular Bengaluru Hubs'}
              </p>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(addresses.length > 0
                  ? addresses.map((a) => ({
                      id: String(a.id),
                      label: a.label,
                      addressLine: a.addressLine,
                      lat: a.lat,
                      lng: a.lng,
                      addressId: a.id,
                    }))
                  : [
                      {
                        id: 'koramangala',
                        label: 'Koramangala 5th Block',
                        addressLine: 'Flat 402, Prestige Acropolis, 80ft Road, Koramangala, Bengaluru 560034',
                        lat: 12.9345,
                        lng: 77.6101,
                        addressId: null,
                      },
                      {
                        id: 'indiranagar',
                        label: 'Indiranagar 100 Feet Road',
                        addressLine: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
                        lat: 12.9784,
                        lng: 77.6408,
                        addressId: null,
                      },
                      {
                        id: 'bellandur',
                        label: 'Bellandur — Embassy TechVillage',
                        addressLine: 'Outer Ring Road, Devarabisanahalli, Bellandur, Bengaluru 560103',
                        lat: 12.9279,
                        lng: 77.6869,
                        addressId: null,
                      },
                    ]
                ).map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setActiveLocation({
                        label: loc.label,
                        addressLine: loc.addressLine,
                        lat: loc.lat,
                        lng: loc.lng,
                        addressId: loc.addressId,
                      });
                      setLocationModalOpen(false);
                      onNotify(`Delivering to ${loc.label}`, 'success');
                    }}
                    className="w-full p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-left flex items-start gap-3 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-primary-container text-[20px] mt-0.5">
                      location_on
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-on-surface">{loc.label}</p>
                      <p className="text-xs text-on-surface-variant line-clamp-1">{loc.addressLine}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Search Modal (Cmd+K) */}
      {searchModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-start justify-center pt-16 sm:pt-24 p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-surface-container">
              <span className="material-symbols-outlined text-primary-container text-[22px]">search</span>
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search biryani, burgers, dosa, Meghana Foods, Koramangala..."
                className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="px-2 py-1 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface-variant"
              >
                ESC
              </button>
            </div>

            <div className="p-3 max-h-96 overflow-y-auto space-y-1.5">
              {searchResults.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-bold text-on-surface">No local partner kitchen matched "{searchQuery}"</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchModalOpen(false);
                      onNavigate('agent');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary text-xs font-bold"
                  >
                    <span className="material-symbols-outlined text-[16px]">explore</span>
                    Ask Google Maps Concierge instead
                  </button>
                </div>
              ) : (
                searchResults.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSearchModalOpen(false);
                      setSearchQuery('');
                      onSelectRestaurant(r.slug);
                    }}
                    className="w-full p-2.5 rounded-xl hover:bg-surface-container-low flex items-center gap-3 text-left transition-colors cursor-pointer"
                  >
                    <img
                      src={r.imageUrl}
                      alt={r.name}
                      className="w-14 h-14 rounded-xl object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-on-surface truncate">{r.name}</p>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary text-on-secondary text-[11px] font-bold">
                          {r.rating.toFixed(1)}
                          <span className="material-symbols-outlined material-symbols-filled text-[12px]">star</span>
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant truncate">{r.cuisines}</p>
                      <p className="text-[11px] text-primary font-semibold mt-0.5">
                        {r.area} • {r.deliveryTimeLabel} • {r.offerBadge}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
