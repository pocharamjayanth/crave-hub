import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { CartItem, Coupon, MenuItem, Restaurant } from '../types/index.ts';

interface CartTotals {
  itemCount: number;
  itemSubtotal: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gstAmount: number;
  tipAmount: number;
  discountAmount: number;
  totalAmount: number;
}

interface CartContextValue {
  restaurant: Restaurant | null;
  items: CartItem[];
  appliedCoupon: Coupon | null;
  tipAmount: number;
  cookingNote: string;
  noCutlery: boolean;
  totals: CartTotals;
  addItem: (restaurant: Restaurant, dish: MenuItem, customization?: string) => void;
  incrementItem: (key: string) => void;
  decrementItem: (key: string) => void;
  getDishQuantity: (menuItemId: number) => number;
  applyCoupon: (coupon: Coupon | null) => { ok: boolean; message: string };
  setTipAmount: (amount: number) => void;
  setCookingNote: (note: string) => void;
  setNoCutlery: (val: boolean) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [tipAmount, setTipAmount] = useState<number>(50);
  const [cookingNote, setCookingNote] = useState<string>('');
  const [noCutlery, setNoCutlery] = useState<boolean>(true);

  const addItem = useCallback((targetRestaurant: Restaurant, dish: MenuItem, customization = '') => {
    setRestaurant((prevRest) => {
      if (prevRest && prevRest.id !== targetRestaurant.id) {
        setItems([]);
        setAppliedCoupon(null);
      }
      return targetRestaurant;
    });

    const key = `${dish.id}::${customization.trim()}`;
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key,
          menuItemId: dish.id,
          name: dish.name,
          price: dish.price,
          quantity: 1,
          isVeg: dish.isVeg,
          customization: customization.trim(),
          imageUrl: dish.imageUrl,
        },
      ];
    });
  }, []);

  const incrementItem = useCallback((key: string) => {
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, quantity: item.quantity + 1 } : item))
    );
  }, []);

  const decrementItem = useCallback((key: string) => {
    setItems((prev) => {
      const updated = prev
        .map((item) => (item.key === key ? { ...item, quantity: item.quantity - 1 } : item))
        .filter((item) => item.quantity > 0);
      if (updated.length === 0) {
        setRestaurant(null);
        setAppliedCoupon(null);
      }
      return updated;
    });
  }, []);

  const getDishQuantity = useCallback(
    (menuItemId: number) =>
      items.filter((i) => i.menuItemId === menuItemId).reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const itemSubtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items]
  );

  const applyCoupon = useCallback(
    (coupon: Coupon | null): { ok: boolean; message: string } => {
      if (!coupon) {
        setAppliedCoupon(null);
        return { ok: true, message: 'Coupon removed.' };
      }
      if (coupon.restaurantSlug && restaurant && coupon.restaurantSlug !== restaurant.slug) {
        return { ok: false, message: `${coupon.code} is valid only for its partner restaurant.` };
      }
      if (itemSubtotal > 0 && itemSubtotal < coupon.minOrder) {
        return {
          ok: false,
          message: `Add ₹${coupon.minOrder - itemSubtotal} more to unlock ${coupon.code}.`,
        };
      }
      setAppliedCoupon(coupon);
      return { ok: true, message: `Coupon ${coupon.code} applied!` };
    },
    [itemSubtotal, restaurant]
  );

  const totals = useMemo<CartTotals>(() => {
    const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
    if (itemCount === 0) {
      return {
        itemCount: 0,
        itemSubtotal: 0,
        deliveryFee: 0,
        packagingFee: 0,
        platformFee: 0,
        gstAmount: 0,
        tipAmount: 0,
        discountAmount: 0,
        totalAmount: 0,
      };
    }

    const deliveryFee = itemSubtotal >= 800 ? 0 : 35;
    const packagingFee = 20;
    const platformFee = 5;
    const gstAmount = Number((itemSubtotal * 0.05).toFixed(2));

    let discountAmount = 0;
    if (appliedCoupon && itemSubtotal >= appliedCoupon.minOrder) {
      if (appliedCoupon.discountType === 'percent') {
        discountAmount = Math.min(
          Math.round((itemSubtotal * appliedCoupon.discountValue) / 100),
          appliedCoupon.maxDiscount
        );
      } else {
        discountAmount = Math.min(appliedCoupon.discountValue, appliedCoupon.maxDiscount);
      }
    }

    const effectiveTip = Math.max(0, tipAmount);
    const totalAmount = Math.max(
      0,
      Number((itemSubtotal + deliveryFee + packagingFee + platformFee + gstAmount + effectiveTip - discountAmount).toFixed(2))
    );

    return {
      itemCount,
      itemSubtotal,
      deliveryFee,
      packagingFee,
      platformFee,
      gstAmount,
      tipAmount: effectiveTip,
      discountAmount,
      totalAmount,
    };
  }, [items, itemSubtotal, appliedCoupon, tipAmount]);

  const clearCart = useCallback(() => {
    setItems([]);
    setRestaurant(null);
    setAppliedCoupon(null);
    setCookingNote('');
  }, []);

  return (
    <CartContext.Provider
      value={{
        restaurant,
        items,
        appliedCoupon,
        tipAmount,
        cookingNote,
        noCutlery,
        totals,
        addItem,
        incrementItem,
        decrementItem,
        getDishQuantity,
        applyCoupon,
        setTipAmount,
        setCookingNote,
        setNoCutlery,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
