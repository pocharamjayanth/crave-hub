import { useAuth } from '../context/AuthContext.tsx';
import { formatINR } from '../lib/maps.ts';
import type { OrderRecord } from '../types/index.ts';

interface OrdersModalProps {
  open: boolean;
  onClose: () => void;
  onTrackOrder: (order: OrderRecord) => void;
  onOpenPreviewTracking: () => void;
}

export function OrdersModal({
  open,
  onClose,
  onTrackOrder,
  onOpenPreviewTracking,
}: OrdersModalProps) {
  const { firebaseUser, orders, signInWithGoogle, signingIn } = useAuth();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-on-surface">Your Orders</h2>
            <p className="text-xs text-on-surface-variant">
              View saved receipts and jump into live Google Maps courier tracking
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3">
          {!firebaseUser ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary-fixed mx-auto flex items-center justify-center text-primary-container">
                <span className="material-symbols-outlined text-[30px]">receipt_long</span>
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-on-surface">
                  Sign in to access your order history
                </h3>
                <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                  Your CraveHub orders, doorstep addresses, and bookmarks stay synced across
                  sessions when signed in with Google.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={signInWithGoogle}
                  className="px-5 py-2.5 rounded-full bg-on-surface hover:bg-primary text-surface-container-lowest text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {signingIn ? 'Signing in...' : 'Continue with Google'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPreviewTracking();
                  }}
                  className="px-5 py-2.5 rounded-full bg-surface-container text-on-surface text-xs font-bold cursor-pointer"
                >
                  Open Live Map Preview
                </button>
              </div>
            </div>
          ) : orders.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <span className="material-symbols-outlined text-4xl text-outline-variant">
                takeout_dining
              </span>
              <h3 className="text-base font-extrabold text-on-surface">No orders placed yet</h3>
              <p className="text-xs text-on-surface-variant">
                Add dishes from any Bengaluru kitchen and complete checkout to track your live
                delivery here.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPreviewTracking();
                }}
                className="px-4 py-2 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-xs font-bold cursor-pointer"
              >
                Preview Live Delivery Map
              </button>
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {order.restaurant?.imageUrl && (
                    <img
                      src={order.restaurant.imageUrl}
                      alt={order.restaurant.name}
                      className="w-14 h-14 rounded-xl object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-extrabold text-on-surface truncate">
                        {order.restaurant?.name || 'CraveHub Kitchen'}
                      </h4>
                      <span className="text-[11px] font-bold text-on-surface-variant tabular-nums">
                        {order.orderCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          order.status === 'delivered'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : 'bg-primary-fixed text-on-primary-fixed-variant'
                        }`}
                      >
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant truncate mt-0.5">
                      {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </p>
                    <p className="text-xs font-bold text-on-surface mt-1 tabular-nums">
                      {formatINR(order.totalAmount, true)} • PIN: {order.deliveryPin}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTrackOrder(order);
                  }}
                  className="shrink-0 px-4 py-2 rounded-xl bg-primary-container hover:bg-on-primary-container text-on-primary text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">map</span>
                  <span>Track Live</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
