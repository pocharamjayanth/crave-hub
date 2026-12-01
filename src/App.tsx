import { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CartProvider, useCart } from './context/CartContext.tsx';
import { CheckoutView } from './components/CheckoutView.tsx';
import { ExploreView } from './components/ExploreView.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { LiveTrackingView } from './components/LiveTrackingView.tsx';
import { MapsAgentView } from './components/MapsAgentView.tsx';
import { OffersView } from './components/OffersView.tsx';
import { OrdersModal } from './components/OrdersModal.tsx';
import { RestaurantMenuView } from './components/RestaurantMenuView.tsx';
import type { AppView, Coupon, OrderRecord, Restaurant } from './types/index.ts';

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

function CraveHubShell({ mapsReady }: { mapsReady: boolean }) {
  const { orders, setOrders } = useAuth();
  const { applyCoupon } = useCart();

  const [currentView, setCurrentView] = useState<AppView>('explore');
  const [selectedSlug, setSelectedSlug] = useState<string>('meghana-foods');
  const [trackedOrder, setTrackedOrder] = useState<OrderRecord | null>(null);
  const [agentPrefill, setAgentPrefill] = useState<string | null>(null);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    Promise.all([
      fetch('/api/restaurants').then((r) => r.json()),
      fetch('/api/coupons').then((r) => r.json()),
    ])
      .then(([restData, couponData]) => {
        if (!active) return;
        setRestaurants(Array.isArray(restData.restaurants) ? restData.restaurants : []);
        setCoupons(Array.isArray(couponData.coupons) ? couponData.coupons : []);
      })
      .catch(() => {
        if (active) notify('Could not refresh Bengaluru restaurant catalog.', 'error');
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });

    return () => {
      active = false;
    };
  }, [notify]);

  const navigate = useCallback((view: AppView) => {
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectRestaurant = useCallback(
    (slug: string) => {
      setSelectedSlug(slug);
      navigate('restaurant');
    },
    [navigate]
  );

  const handleOpenMapsAgent = useCallback(
    (prefillPrompt: string) => {
      setAgentPrefill(prefillPrompt);
      navigate('agent');
    },
    [navigate]
  );

  const handleClaimCouponCode = useCallback(
    (code: string) => {
      const matched = coupons.find((c) => c.code.toUpperCase() === code.toUpperCase());
      if (matched) {
        applyCoupon(matched);
      }
    },
    [coupons, applyCoupon]
  );

  const activeTrackedOrder = trackedOrder ?? orders[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Header
        currentView={currentView}
        onNavigate={navigate}
        restaurants={restaurants}
        onSelectRestaurant={handleSelectRestaurant}
        onOpenOrders={() => setOrdersModalOpen(true)}
        onNotify={notify}
      />

      <main className="flex-1 w-full">
        {currentView === 'explore' && (
          <ExploreView
            restaurants={restaurants}
            loading={catalogLoading}
            onSelectRestaurant={handleSelectRestaurant}
            onNavigate={navigate}
            onClaimCouponCode={handleClaimCouponCode}
            onNotify={notify}
          />
        )}

        {currentView === 'restaurant' && (
          <RestaurantMenuView
            slug={selectedSlug}
            onBack={() => navigate('explore')}
            onProceedToCheckout={() => navigate('checkout')}
            onOpenMapsConcierge={handleOpenMapsAgent}
            onNotify={notify}
          />
        )}

        {currentView === 'checkout' && (
          <CheckoutView
            coupons={coupons}
            onBackToRestaurant={handleSelectRestaurant}
            onExplore={() => navigate('explore')}
            onOrderPlaced={(order) => {
              setTrackedOrder(order);
              navigate('tracking');
            }}
            onNotify={notify}
          />
        )}

        {currentView === 'tracking' && (
          <LiveTrackingView
            order={activeTrackedOrder}
            mapsReady={mapsReady}
            onOrderUpdated={(updated) => {
              setTrackedOrder(updated);
              setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            }}
            onExplore={() => navigate('explore')}
            onOpenMapsAgent={handleOpenMapsAgent}
            onNotify={notify}
          />
        )}

        {currentView === 'agent' && (
          <MapsAgentView
            mapsReady={mapsReady}
            initialPrompt={agentPrefill}
            onConsumeInitialPrompt={() => setAgentPrefill(null)}
            onBack={() => navigate('explore')}
            onNotify={notify}
          />
        )}

        {currentView === 'offers' && (
          <OffersView
            coupons={coupons}
            onBack={() => navigate('explore')}
            onSelectRestaurant={handleSelectRestaurant}
            onNotify={notify}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />

      <OrdersModal
        open={ordersModalOpen}
        onClose={() => setOrdersModalOpen(false)}
        onTrackOrder={(order) => {
          setTrackedOrder(order);
          navigate('tracking');
        }}
        onOpenPreviewTracking={() => {
          setTrackedOrder(null);
          navigate('tracking');
        }}
      />

      {/* Clean In-App Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-4 py-3 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2.5 border ${
                t.tone === 'success'
                  ? 'bg-secondary text-on-secondary border-secondary'
                  : t.tone === 'error'
                  ? 'bg-tertiary text-on-tertiary border-tertiary'
                  : 'bg-inverse-surface text-surface border-inverse-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {t.tone === 'success'
                  ? 'check_circle'
                  : t.tone === 'error'
                  ? 'error'
                  : 'info'}
              </span>
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Tier 1 & Tier 2 global listener for Google Maps Platform Demo Key quota exhaustion
  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Resolve Maps API key from server runtime env if Vite build-time env was empty
  useEffect(() => {
    if (mapsApiKey) return;
    fetch('/api/maps/config')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data?.apiKey === 'string' && data.apiKey.trim()) {
          setMapsApiKey(data.apiKey.trim());
        }
      })
      .catch(() => {});
  }, [mapsApiKey]);

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  return (
    <AuthProvider>
      <CartProvider>
        {quotaBanner}
        {mapsApiKey ? (
          <APIProvider apiKey={mapsApiKey} language="en" region="IN">
            <CraveHubShell mapsReady={true} />
          </APIProvider>
        ) : (
          <CraveHubShell mapsReady={false} />
        )}
      </CartProvider>
    </AuthProvider>
  );
}
