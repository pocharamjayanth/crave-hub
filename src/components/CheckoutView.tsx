import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { formatINR } from '../lib/maps.ts';
import type { Coupon, OrderRecord } from '../types/index.ts';
import { PlaceAutocompleteInput, SelectedPlacePayload } from './PlaceAutocompleteInput.tsx';

interface CheckoutViewProps {
  coupons: Coupon[];
  onBackToRestaurant: (slug: string) => void;
  onExplore: () => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const DELIVERY_INSTRUCTIONS = [
  { id: 'Leave at door', icon: 'door_front' },
  { id: 'Avoid calling', icon: 'phone_disabled' },
  { id: 'Ring doorbell', icon: 'notifications_active' },
  { id: 'Leave with security', icon: 'shield_person' },
];

export function CheckoutView({
  coupons,
  onBackToRestaurant,
  onExplore,
  onOrderPlaced,
  onNotify,
}: CheckoutViewProps) {
  const {
    firebaseUser,
    profile,
    addresses,
    activeLocation,
    setActiveLocation,
    signInWithGoogle,
    signingIn,
    authFetch,
    addAddress,
    setOrders,
  } = useAuth();
  const {
    restaurant,
    items,
    appliedCoupon,
    tipAmount,
    cookingNote,
    noCutlery,
    totals,
    incrementItem,
    decrementItem,
    applyCoupon,
    setTipAmount,
    setCookingNote,
    setNoCutlery,
    clearCart,
  } = useCart();

  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(
    activeLocation.addressId ?? addresses[0]?.id ?? null
  );
  const [selectedInstruction, setSelectedInstruction] = useState('Avoid calling');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NETBANKING' | 'COD'>('UPI');
  const [upiApp, setUpiApp] = useState<'Google Pay' | 'PhonePe' | 'Paytm UPI'>('PhonePe');
  const [cardCvv, setCardCvv] = useState('');
  const [netBank, setNetBank] = useState('HDFC Bank');
  const [customTipOpen, setCustomTipOpen] = useState(false);
  const [customTipInput, setCustomTipInput] = useState('');
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  // Add New Address Modal state
  const [addAddrModalOpen, setAddAddrModalOpen] = useState(false);
  const [newAddrLabel, setNewAddrLabel] = useState<'Home' | 'Work' | 'Other'>('Home');
  const [newAddrLandmark, setNewAddrLandmark] = useState('');
  const [pickedPlace, setPickedPlace] = useState<SelectedPlacePayload | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);

  const selectedAddress = useMemo(() => {
    if (addresses.length > 0) {
      return addresses.find((a) => a.id === selectedAddressId) || addresses[0];
    }
    return null;
  }, [addresses, selectedAddressId]);

  const handleSaveNewAddress = async () => {
    if (!pickedPlace) {
      onNotify('Please pick a location from the Google Places suggestions first.', 'error');
      return;
    }
    setSavingAddress(true);
    try {
      const saved = await addAddress({
        label: newAddrLabel,
        addressLine: pickedPlace.addressLine,
        landmark: newAddrLandmark,
        lat: pickedPlace.lat,
        lng: pickedPlace.lng,
        placeId: pickedPlace.placeId,
        isDefault: true,
      });
      if (saved) {
        setSelectedAddressId(saved.id);
        setAddAddrModalOpen(false);
        setPickedPlace(null);
        setNewAddrLandmark('');
        onNotify(`Saved ${saved.label} doorstep address!`, 'success');
      }
    } finally {
      setSavingAddress(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!restaurant || items.length === 0) return;

    if (!firebaseUser) {
      onNotify('Sign in with Google to confirm & save your order.', 'info');
      const signed = await signInWithGoogle();
      if (!signed) return;
    }

    if (paymentMethod === 'CARD' && cardCvv.trim().length < 3) {
      onNotify('Enter the 3-digit CVV for your saved HDFC card.', 'error');
      return;
    }

    setPlacingOrder(true);
    try {
      const deliveryLabel = selectedAddress?.label || activeLocation.label;
      const deliveryAddressSnapshot = selectedAddress?.addressLine || activeLocation.addressLine;
      const deliveryLat = selectedAddress?.lat ?? activeLocation.lat;
      const deliveryLng = selectedAddress?.lng ?? activeLocation.lng;
      const paymentDetail =
        paymentMethod === 'UPI'
          ? `${upiApp} UPI`
          : paymentMethod === 'CARD'
          ? 'HDFC Credit Card •••• 4242'
          : paymentMethod === 'NETBANKING'
          ? `${netBank} NetBanking`
          : 'Pay on Delivery (Cash / QR)';

      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: restaurant.id,
          addressId: selectedAddress?.id ?? null,
          deliveryLabel,
          deliveryAddressSnapshot,
          deliveryLat,
          deliveryLng,
          deliveryInstructions: selectedInstruction,
          cookingNote,
          noCutlery,
          paymentMethod,
          paymentDetail,
          couponCode: appliedCoupon?.code ?? null,
          itemSubtotal: totals.itemSubtotal,
          deliveryFee: totals.deliveryFee,
          packagingFee: totals.packagingFee,
          platformFee: totals.platformFee,
          gstAmount: totals.gstAmount,
          tipAmount: totals.tipAmount,
          discountAmount: totals.discountAmount,
          totalAmount: totals.totalAmount,
          etaMinutes: Math.max(12, Math.min(28, restaurant.deliveryMins - 6)),
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
            isVeg: i.isVeg,
            customization: i.customization,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not place order.');
      }

      const createdOrder: OrderRecord = data.order;
      setOrders((prev) => [createdOrder, ...prev]);
      clearCart();
      onNotify(`Order ${createdOrder.orderCode} confirmed! Live tracking started.`, 'success');
      onOrderPlaced(createdOrder);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place order.', 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  if (!restaurant || items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-primary-fixed mx-auto flex items-center justify-center text-primary-container">
          <span className="material-symbols-outlined text-[34px]">shopping_bag</span>
        </div>
        <h2 className="text-2xl font-extrabold text-on-surface">Your checkout cart is empty</h2>
        <p className="text-sm text-on-surface-variant">
          Pick a Bengaluru kitchen and add your favourite biryani, burgers, or desserts to proceed.
        </p>
        <button
          type="button"
          onClick={onExplore}
          className="px-6 py-3 rounded-full bg-primary-container text-on-primary text-xs font-extrabold uppercase tracking-wider cursor-pointer"
        >
          Browse Restaurants
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-7">
      {/* Breadcrumb / Header Context */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
          <button
            type="button"
            onClick={() => onBackToRestaurant(restaurant.slug)}
            className="hover:text-primary-container transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            <span>Back to {restaurant.name}</span>
          </button>
          <span>/</span>
          <span className="text-on-surface font-bold">Secure Checkout</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-secondary bg-surface-container-high px-3.5 py-1.5 rounded-full">
          <span className="material-symbols-outlined material-symbols-filled text-[16px]">lock</span>
          <span>100% Secure &amp; Encrypted Payments</span>
        </div>
      </div>

      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* LEFT COLUMN: 4-Step Flow (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* STEP 1: Account Verification */}
          <div className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl shadow-sm flex items-start gap-4">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                firebaseUser
                  ? 'bg-secondary/15 text-secondary'
                  : 'bg-primary-container text-on-primary font-bold'
              }`}
            >
              {firebaseUser ? (
                <span className="material-symbols-outlined material-symbols-filled text-[22px]">
                  check_circle
                </span>
              ) : (
                <span>1</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              {firebaseUser ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-on-surface">Logged In</span>
                      <span className="bg-secondary/15 text-secondary text-[10px] font-extrabold uppercase px-2 py-0.5 rounded">
                        Verified
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-on-surface-variant mt-1">
                    <span className="font-semibold text-on-surface">
                      {profile?.name || firebaseUser.displayName}
                    </span>{' '}
                    • {firebaseUser.email}
                  </p>
                </>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-on-surface">Sign in to save your order</h2>
                    <p className="text-xs text-on-surface-variant">
                      Sign in with Google to persist addresses, receipts, and live courier tracking.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={signInWithGoogle}
                    className="shrink-0 px-4 py-2.5 rounded-full bg-on-surface hover:bg-primary text-surface-container-lowest text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[16px]">login</span>
                    <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* STEP 2: Delivery Address & Instructions */}
          <div className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl shadow-sm flex flex-col gap-5">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary font-extrabold flex items-center justify-center shrink-0 shadow-md shadow-primary-container/20">
                2
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-on-surface">Select Delivery Address</h2>
                <p className="text-xs text-on-surface-variant">
                  Choose your Bengaluru drop-off point or add a precise doorstep address via Google Places
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {addresses.length > 0 ? (
                addresses.map((addr) => {
                  const isSelected = selectedAddress?.id === addr.id;
                  return (
                    <div
                      key={addr.id}
                      onClick={() => {
                        setSelectedAddressId(addr.id);
                        setActiveLocation({
                          label: addr.label,
                          addressLine: addr.addressLine,
                          lat: addr.lat,
                          lng: addr.lng,
                          addressId: addr.id,
                        });
                      }}
                      className={`p-4 rounded-xl flex flex-col justify-between cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-gradient-to-br from-primary-fixed/35 via-surface-container-lowest to-surface-container-lowest ring-2 ring-primary-container shadow-md'
                          : 'bg-surface-container-low hover:bg-surface-container'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-1.5 text-primary">
                            <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                              {addr.label.toLowerCase() === 'work' ? 'apartment' : 'home'}
                            </span>
                            <span className="text-sm font-bold text-on-surface">{addr.label}</span>
                          </div>
                          {isSelected ? (
                            <div className="w-5 h-5 rounded-full bg-primary-container flex items-center justify-center text-on-primary">
                              <span className="material-symbols-outlined text-[14px]">check</span>
                            </div>
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-surface-container-highest" />
                          )}
                        </div>
                        <p className="text-xs text-on-surface-variant mt-2 line-clamp-3">
                          {addr.addressLine}
                        </p>
                      </div>
                      <div className="mt-4 pt-2 flex items-center justify-between">
                        <span className="text-[11px] bg-surface-container px-2 py-0.5 rounded font-semibold text-on-surface">
                          {addr.deliveryMins} Mins Delivery
                        </span>
                        <span
                          className={`text-[11px] font-bold uppercase ${
                            isSelected
                              ? 'bg-primary-container text-on-primary px-3 py-1 rounded-full'
                              : 'text-primary'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Deliver Here'}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="md:col-span-2 p-4 rounded-xl bg-gradient-to-br from-primary-fixed/30 to-surface-container-lowest ring-2 ring-primary-container">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-primary">
                      <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                        home
                      </span>
                      <span className="text-sm font-bold text-on-surface">{activeLocation.label}</span>
                    </div>
                    <span className="text-[11px] font-bold bg-secondary-container text-on-secondary-container px-2.5 py-0.5 rounded-full">
                      24 Mins Delivery
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-2">{activeLocation.addressLine}</p>
                </div>
              )}

              {/* Add New Doorstep Address */}
              <button
                type="button"
                onClick={() => setAddAddrModalOpen(true)}
                className="md:col-span-2 bg-surface-container-low hover:bg-surface-container p-3.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span className="w-8 h-8 rounded-full bg-surface-container-lowest flex items-center justify-center text-primary-container shadow-sm">
                  <span className="material-symbols-outlined text-[20px]">add</span>
                </span>
                <span className="text-xs font-extrabold text-on-surface">
                  Add New Doorstep Address (Google Places)
                </span>
              </button>
            </div>

            {/* Delivery Instructions */}
            <div className="space-y-2 pt-1">
              <span className="text-[11px] uppercase tracking-wider text-on-surface-variant font-bold block">
                Delivery Instructions
              </span>
              <div className="flex flex-wrap gap-2">
                {DELIVERY_INSTRUCTIONS.map((inst) => {
                  const active = selectedInstruction === inst.id;
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => setSelectedInstruction(inst.id)}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary-fixed text-on-primary-fixed font-bold shadow-sm'
                          : 'bg-surface-container-high text-on-surface hover:bg-primary-fixed/50 font-medium'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">{inst.icon}</span>
                      <span>{inst.id}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* STEP 3: Payment Method Selector */}
          <div className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl shadow-sm flex flex-col gap-5">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary font-extrabold flex items-center justify-center shrink-0 shadow-md shadow-primary-container/20">
                3
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-on-surface">Choose Payment Method</h2>
                <p className="text-xs text-on-surface-variant">
                  Multiple fast options with instant confirmation
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* UPI */}
              <div
                onClick={() => setPaymentMethod('UPI')}
                className={`rounded-xl p-4 cursor-pointer transition-all ${
                  paymentMethod === 'UPI'
                    ? 'bg-gradient-to-r from-primary-fixed/20 to-surface-container-lowest ring-2 ring-primary-container'
                    : 'bg-surface-container-low hover:bg-surface-container'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center ${
                        paymentMethod === 'UPI'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-highest'
                      }`}
                    >
                      {paymentMethod === 'UPI' && (
                        <span className="material-symbols-outlined text-[14px]">check</span>
                      )}
                    </div>
                    <div>
                      <span className="text-sm font-bold text-on-surface">UPI Options (Fastest)</span>
                      <p className="text-xs text-on-surface-variant">Pay directly with your trusted UPI app</p>
                    </div>
                  </div>
                  <span className="text-[10px] uppercase bg-secondary/15 text-secondary px-2 py-0.5 rounded font-extrabold">
                    Fast &amp; Free
                  </span>
                </div>

                {paymentMethod === 'UPI' && (
                  <div className="grid grid-cols-3 gap-2.5 mt-4">
                    {(
                      [
                        ['Google Pay', 'payments'],
                        ['PhonePe', 'account_balance_wallet'],
                        ['Paytm UPI', 'qr_code_scanner'],
                      ] as const
                    ).map(([label, icon]) => {
                      const active = upiApp === label;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setUpiApp(label);
                          }}
                          className={`p-3 rounded-xl flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                            active
                              ? 'bg-surface-container shadow-sm ring-1 ring-primary-container'
                              : 'bg-surface-container-low hover:bg-surface-container'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm ${
                              active
                                ? 'bg-primary-container text-on-primary'
                                : 'bg-surface-container-lowest text-on-surface-variant'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[20px]">{icon}</span>
                          </div>
                          <span className="text-[11px] font-bold text-on-surface">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Saved Card */}
              <div
                onClick={() => setPaymentMethod('CARD')}
                className={`rounded-xl p-4 cursor-pointer transition-all ${
                  paymentMethod === 'CARD'
                    ? 'bg-gradient-to-r from-primary-fixed/20 to-surface-container-lowest ring-2 ring-primary-container'
                    : 'bg-surface-container-low hover:bg-surface-container'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center ${
                        paymentMethod === 'CARD'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-highest'
                      }`}
                    >
                      {paymentMethod === 'CARD' && (
                        <span className="material-symbols-outlined text-[14px]">check</span>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-primary text-[19px]">
                          credit_card
                        </span>
                        <span className="text-sm font-bold text-on-surface">
                          HDFC Bank Credit Card
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">Saved card ending in •••• 4242</p>
                    </div>
                  </div>
                  {paymentMethod === 'CARD' ? (
                    <input
                      type="password"
                      maxLength={4}
                      value={cardCvv}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                      placeholder="CVV"
                      className="w-20 h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs font-bold text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                    />
                  ) : (
                    <span className="text-xs font-semibold text-on-surface-variant">CVV required</span>
                  )}
                </div>
              </div>

              {/* Net Banking */}
              <div
                onClick={() => setPaymentMethod('NETBANKING')}
                className={`rounded-xl p-4 cursor-pointer transition-all ${
                  paymentMethod === 'NETBANKING'
                    ? 'bg-gradient-to-r from-primary-fixed/20 to-surface-container-lowest ring-2 ring-primary-container'
                    : 'bg-surface-container-low hover:bg-surface-container'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center ${
                        paymentMethod === 'NETBANKING'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-highest'
                      }`}
                    >
                      {paymentMethod === 'NETBANKING' && (
                        <span className="material-symbols-outlined text-[14px]">check</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-on-surface-variant text-[19px]">
                        account_balance
                      </span>
                      <span className="text-sm font-bold text-on-surface">Net Banking</span>
                    </div>
                  </div>
                  {paymentMethod === 'NETBANKING' && (
                    <select
                      value={netBank}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setNetBank(e.target.value)}
                      className="h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs font-semibold text-on-surface"
                    >
                      <option>HDFC Bank</option>
                      <option>ICICI Bank</option>
                      <option>SBI</option>
                      <option>Axis Bank</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Pay on Delivery */}
              <div
                onClick={() => setPaymentMethod('COD')}
                className={`rounded-xl p-4 cursor-pointer transition-all ${
                  paymentMethod === 'COD'
                    ? 'bg-gradient-to-r from-primary-fixed/20 to-surface-container-lowest ring-2 ring-primary-container'
                    : 'bg-surface-container-low hover:bg-surface-container'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center ${
                        paymentMethod === 'COD'
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-highest'
                      }`}
                    >
                      {paymentMethod === 'COD' && (
                        <span className="material-symbols-outlined text-[14px]">check</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-on-surface-variant text-[19px]">
                        local_atm
                      </span>
                      <span className="text-sm font-bold text-on-surface">Pay on Delivery</span>
                    </div>
                  </div>
                  <span className="text-xs text-on-surface-variant">Cash / QR at doorstep</span>
                </div>
              </div>
            </div>
          </div>

          {/* STEP 4: Delivery Partner Tip */}
          <div className="bg-surface-container-lowest p-5 sm:p-6 rounded-2xl shadow-sm flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary-container text-[22px]">
                    volunteer_activism
                  </span>
                  <h3 className="text-base font-extrabold text-on-surface">Tip your delivery hero</h3>
                </div>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Thank your delivery partner for bringing your meal rain or shine. 100% of this tip goes straight to them.
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-primary-fixed/50 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-on-primary-fixed text-[24px]">
                  sports_motorsports
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2.5 pt-1">
              {[
                { amount: 20, label: 'Chai' },
                { amount: 30, label: 'Snack' },
                { amount: 50, label: 'Meal', popular: true },
              ].map((preset) => {
                const active = !customTipOpen && tipAmount === preset.amount;
                return (
                  <button
                    key={preset.amount}
                    type="button"
                    onClick={() => {
                      setCustomTipOpen(false);
                      setTipAmount(active ? 0 : preset.amount);
                    }}
                    className={`relative py-2.5 px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                      active
                        ? 'bg-primary-container text-on-primary shadow-md shadow-primary-container/20'
                        : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
                    }`}
                  >
                    {preset.popular && (
                      <span className="absolute -top-2.5 bg-secondary text-on-secondary text-[9px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                        Most Popular
                      </span>
                    )}
                    <span className="text-sm font-bold tabular-nums">₹{preset.amount}</span>
                    <span className={`text-[11px] ${active ? 'opacity-90' : 'text-on-surface-variant'}`}>
                      {preset.label}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setCustomTipOpen((v) => !v)}
                className={`py-2.5 px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                  customTipOpen
                    ? 'bg-primary-container text-on-primary shadow-md'
                    : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
                }`}
              >
                <span className="text-sm font-bold">Custom</span>
                <span className={`text-[11px] ${customTipOpen ? 'opacity-90' : 'text-on-surface-variant'}`}>
                  Any ₹
                </span>
              </button>
            </div>

            {customTipOpen && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={customTipInput}
                  onChange={(e) => {
                    setCustomTipInput(e.target.value);
                    const n = Number(e.target.value);
                    setTipAmount(Number.isFinite(n) && n >= 0 ? Math.min(n, 500) : 0);
                  }}
                  placeholder="Enter custom tip (₹)"
                  className="flex-1 h-10 px-3.5 rounded-xl bg-surface-container-low text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
                <button
                  type="button"
                  onClick={() => {
                    setTipAmount(0);
                    setCustomTipInput('');
                    setCustomTipOpen(false);
                  }}
                  className="px-3.5 h-10 rounded-xl bg-surface-container text-xs font-bold text-on-surface cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Order Summary & Detailed Bill (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-4 lg:sticky lg:top-24">
          <div className="bg-surface-container-lowest rounded-2xl shadow-lg p-5 sm:p-6 flex flex-col gap-5">
            {/* Restaurant Info */}
            <div className="flex items-center gap-3.5 pb-4 border-b border-outline-variant/30">
              <img
                src={restaurant.imageUrl}
                alt={restaurant.name}
                className="w-14 h-14 rounded-xl object-cover shrink-0 shadow-sm"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-on-surface truncate">
                    {restaurant.name}
                  </h3>
                  <span className="flex items-center gap-0.5 bg-secondary text-on-secondary px-1.5 py-0.5 rounded text-[11px] font-bold shrink-0 tabular-nums">
                    {restaurant.rating.toFixed(1)}
                    <span className="material-symbols-outlined material-symbols-filled text-[12px]">
                      star
                    </span>
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant truncate">
                  {restaurant.area} • {restaurant.cuisines}
                </p>
                <div className="flex items-center gap-1 mt-1 text-primary-container text-xs font-bold">
                  <span className="material-symbols-outlined text-[16px]">electric_moped</span>
                  <span>Delivery in {restaurant.deliveryMins} mins</span>
                </div>
              </div>
            </div>

            {/* Itemized List */}
            <div className="flex flex-col gap-3.5">
              {items.map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 mt-0.5 ${
                        item.isVeg ? 'border-secondary' : 'border-tertiary'
                      }`}
                    >
                      {item.isVeg ? (
                        <span className="w-2 h-2 rounded-full bg-secondary" />
                      ) : (
                        <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-tertiary" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-on-surface font-bold truncate">{item.name}</p>
                      <p className="text-xs text-on-surface-variant tabular-nums">
                        {formatINR(item.price, true)}
                      </p>
                      {item.customization && (
                        <span className="text-[11px] text-secondary font-medium block truncate">
                          {item.customization}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-surface-container-low px-2 py-1 rounded-lg shrink-0">
                    <button
                      type="button"
                      onClick={() => decrementItem(item.key)}
                      className="w-5 h-5 flex items-center justify-center text-primary-container font-bold hover:bg-surface-container-lowest rounded cursor-pointer"
                    >
                      −
                    </button>
                    <span className="text-xs font-extrabold text-on-surface tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => incrementItem(item.key)}
                      className="w-5 h-5 flex items-center justify-center text-primary-container font-bold hover:bg-surface-container-lowest rounded cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Kitchen Note */}
            <div className="flex items-center gap-2 bg-surface-container-low px-3.5 py-2.5 rounded-xl">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                edit_note
              </span>
              <input
                type="text"
                value={cookingNote}
                onChange={(e) => setCookingNote(e.target.value)}
                placeholder="Write cooking instructions (e.g. less spicy, extra salan)..."
                className="bg-transparent text-on-surface text-xs w-full outline-none placeholder:text-on-surface-variant/60"
              />
            </div>

            {/* Cutlery Opt-Out */}
            <label className="flex items-start gap-2.5 bg-surface-container-low/70 p-3 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={noCutlery}
                onChange={(e) => setNoCutlery(e.target.checked)}
                className="accent-secondary mt-0.5 w-4 h-4 rounded cursor-pointer"
              />
              <div>
                <span className="text-xs font-bold text-on-surface block">
                  Don&apos;t send cutlery or tissues
                </span>
                <p className="text-[11px] text-on-surface-variant">
                  Thank you for helping reduce single-use waste across Bengaluru!
                </p>
              </div>
            </label>

            {/* Coupon Module */}
            {appliedCoupon && totals.discountAmount > 0 ? (
              <div className="bg-gradient-to-r from-secondary-container/35 to-surface-container p-3.5 rounded-xl flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-secondary text-on-secondary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[18px]">verified</span>
                  </div>
                  <div>
                    <span className="text-xs font-extrabold text-on-secondary-container block">
                      {appliedCoupon.code} APPLIED
                    </span>
                    <p className="text-[11px] text-on-secondary-fixed-variant">
                      You saved {formatINR(totals.discountAmount)} on this order
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    applyCoupon(null);
                    onNotify('Coupon removed.', 'info');
                  }}
                  className="text-[11px] font-extrabold text-tertiary hover:underline uppercase cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCouponModalOpen(true)}
                className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-on-surface">
                  <span className="material-symbols-outlined text-primary-container text-[20px]">
                    local_offer
                  </span>
                  Apply Coupon &amp; Save up to ₹150
                </span>
                <span className="material-symbols-outlined text-on-surface-variant text-[18px]">
                  chevron_right
                </span>
              </button>
            )}

            {/* Bill Breakdown */}
            <div className="flex flex-col gap-2 pt-1 text-xs">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-on-surface-variant">
                Bill Details
              </span>
              <div className="flex justify-between text-on-surface-variant">
                <span>Item Total</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatINR(totals.itemSubtotal, true)}
                </span>
              </div>
              <div className="flex justify-between text-on-surface-variant">
                <span>Delivery Partner Fee</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {totals.deliveryFee === 0 ? (
                    <span className="text-secondary font-bold">FREE</span>
                  ) : (
                    formatINR(totals.deliveryFee, true)
                  )}
                </span>
              </div>
              <div className="flex justify-between text-on-surface-variant">
                <span>Restaurant Packaging</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatINR(totals.packagingFee, true)}
                </span>
              </div>
              <div className="flex justify-between text-on-surface-variant">
                <span>Platform Fee</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatINR(totals.platformFee, true)}
                </span>
              </div>
              <div className="flex justify-between text-on-surface-variant">
                <span>Govt Taxes &amp; GST (5%)</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatINR(totals.gstAmount, true)}
                </span>
              </div>
              {totals.tipAmount > 0 && (
                <div className="flex justify-between text-primary font-semibold">
                  <span>Delivery Partner Tip</span>
                  <span className="tabular-nums">{formatINR(totals.tipAmount, true)}</span>
                </div>
              )}
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-secondary font-semibold">
                  <span>Coupon Discount ({appliedCoupon?.code})</span>
                  <span className="tabular-nums">- {formatINR(totals.discountAmount, true)}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 mt-1 border-t border-outline-variant/30 text-base font-extrabold text-on-surface">
                <span>TO PAY</span>
                <span className="text-xl tabular-nums">{formatINR(totals.totalAmount, true)}</span>
              </div>
            </div>

            {/* Checkout CTA */}
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={placingOrder}
                onClick={handlePlaceOrder}
                className="w-full h-14 bg-primary-container hover:bg-on-primary-container text-on-primary rounded-xl font-extrabold tracking-wide uppercase flex items-center justify-between px-5 shadow-lg shadow-primary-container/30 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                <div className="flex flex-col text-left">
                  <span className="text-[10px] opacity-85 font-semibold">FINAL STEP</span>
                  <span className="text-sm tabular-nums">{formatINR(totals.totalAmount, true)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-sm">
                  <span>{placingOrder ? 'CONFIRMING...' : 'PROCEED TO PAY'}</span>
                  <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                </div>
              </button>
              <div className="flex items-center justify-center gap-1.5 text-on-surface-variant text-[11px] font-semibold">
                <span className="material-symbols-outlined text-[16px] text-secondary">
                  verified_user
                </span>
                <span>Guaranteed On-Time or ₹50 CraveCash cashback</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-4 rounded-2xl flex items-center gap-3 shadow-sm">
            <div className="w-10 h-10 rounded-full bg-secondary/10 flex items-center justify-center text-secondary shrink-0">
              <span className="material-symbols-outlined text-[20px]">sanitizer</span>
            </div>
            <div>
              <p className="text-xs font-bold text-on-surface">Contactless Delivery Enabled</p>
              <p className="text-[11px] text-on-surface-variant">
                Every order includes a unique 4-digit handover PIN and real-time route map.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Add New Doorstep Address Modal (Google Maps Places API New) */}
      {addAddrModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-on-surface">Add New Doorstep Address</h3>
                <p className="text-xs text-on-surface-variant">
                  Powered by live Google Maps Places Autocomplete
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddAddrModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1.5">
                  Search Street, Apartment or Landmark
                </label>
                <PlaceAutocompleteInput onSelect={(place) => setPickedPlace(place)} />
                {pickedPlace && (
                  <p className="text-xs text-secondary font-semibold mt-1.5 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[15px]">check_circle</span>
                    Pinned: {pickedPlace.addressLine}
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface block mb-1.5">
                  Flat / Floor / Landmark (Optional)
                </label>
                <input
                  type="text"
                  value={newAddrLandmark}
                  onChange={(e) => setNewAddrLandmark(e.target.value)}
                  placeholder="e.g. Flat 604, Tower A, Near Main Park Gate"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface block mb-1.5">Save As</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Home', 'Work', 'Other'] as const).map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setNewAddrLabel(lbl)}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        newAddrLabel === lbl
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddAddrModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingAddress || !pickedPlace}
                onClick={handleSaveNewAddress}
                className="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-extrabold disabled:opacity-50 cursor-pointer"
              >
                {savingAddress ? 'Saving...' : 'Save Address'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Coupons Modal */}
      {couponModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-on-surface">Available Coupons</h3>
              <button
                type="button"
                onClick={() => setCouponModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {coupons.map((c) => {
                const eligible =
                  (!c.restaurantSlug || c.restaurantSlug === restaurant.slug) &&
                  totals.itemSubtotal >= c.minOrder;
                return (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant text-[10px] font-extrabold tracking-wider uppercase">
                        {c.code}
                      </span>
                      <p className="text-sm font-bold text-on-surface mt-1">{c.title}</p>
                      <p className="text-xs text-on-surface-variant">{c.subtitle}</p>
                      {c.minOrder > 0 && (
                        <p className="text-[11px] text-on-surface-variant mt-0.5">
                          Min. order ₹{c.minOrder}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!eligible}
                      onClick={() => {
                        const res = applyCoupon(c);
                        onNotify(res.message, res.ok ? 'success' : 'error');
                        if (res.ok) setCouponModalOpen(false);
                      }}
                      className="shrink-0 px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
