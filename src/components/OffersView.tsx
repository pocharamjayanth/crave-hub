import { useCart } from '../context/CartContext.tsx';
import type { Coupon } from '../types/index.ts';

interface OffersViewProps {
  coupons: Coupon[];
  onBack: () => void;
  onSelectRestaurant: (slug: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function OffersView({
  coupons,
  onBack,
  onSelectRestaurant,
  onNotify,
}: OffersViewProps) {
  const { appliedCoupon, applyCoupon, items } = useCart();

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-surface-container-lowest shadow-sm hover:bg-surface-container flex items-center justify-center text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <h1 className="text-2xl font-extrabold text-on-surface tracking-tight">
              Bengaluru Deals &amp; Promo Codes
            </h1>
            <p className="text-xs text-on-surface-variant">
              Tap any offer to copy the code or apply it directly to your basket
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {coupons.map((coupon) => {
          const isApplied = appliedCoupon?.code === coupon.code;
          return (
            <div
              key={coupon.id}
              className="bg-surface-container-lowest rounded-2xl shadow-sm hover:shadow-lg transition-shadow p-6 flex flex-col justify-between gap-5 border border-outline-variant/20"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                      coupon.badgeTone === 'secondary'
                        ? 'bg-secondary-container text-on-secondary-container'
                        : coupon.badgeTone === 'tertiary'
                        ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                        : 'bg-primary-fixed text-on-primary-fixed-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">local_offer</span>
                    {coupon.code}
                  </span>
                  <span className="text-[11px] font-bold text-on-surface-variant tabular-nums">
                    Min order ₹{coupon.minOrder}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-extrabold text-on-surface">{coupon.title}</h2>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    {coupon.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-surface-container">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(coupon.code).catch(() => {});
                    if (items.length > 0) {
                      const res = applyCoupon(coupon);
                      onNotify(res.message, res.ok ? 'success' : 'info');
                    } else {
                      applyCoupon(coupon);
                      onNotify(`Code ${coupon.code} copied & armed for checkout!`, 'success');
                    }
                  }}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer ${
                    isApplied
                      ? 'bg-secondary text-on-secondary'
                      : 'bg-primary-container hover:bg-on-primary-container text-on-primary'
                  }`}
                >
                  {isApplied ? 'Applied to Cart' : 'Apply Code'}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectRestaurant(coupon.restaurantSlug || 'meghana-foods')}
                  className="px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-bold cursor-pointer"
                >
                  Order Now
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
