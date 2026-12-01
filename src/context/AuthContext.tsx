import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type { OrderRecord, SavedAddress, UserProfile } from '../types/index.ts';

interface DeliveryLocation {
  label: string;
  addressLine: string;
  lat: number;
  lng: number;
  addressId?: number | null;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  addresses: SavedAddress[];
  bookmarkedIds: number[];
  orders: OrderRecord[];
  activeLocation: DeliveryLocation;
  setActiveLocation: (loc: DeliveryLocation) => void;
  authLoading: boolean;
  signingIn: boolean;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  refreshUserData: () => Promise<void>;
  toggleBookmark: (restaurantId: number) => Promise<boolean | null>;
  addAddress: (payload: {
    label: string;
    addressLine: string;
    landmark?: string;
    lat: number;
    lng: number;
    placeId?: string;
    isDefault?: boolean;
  }) => Promise<SavedAddress | null>;
  removeAddress: (addressId: number) => Promise<void>;
  setOrders: React.Dispatch<React.SetStateAction<OrderRecord[]>>;
}

const DEFAULT_LOCATION: DeliveryLocation = {
  label: 'Koramangala 5th Block',
  addressLine: 'Flat 402, Prestige Acropolis, 80ft Road, 3rd Block, Koramangala, Bengaluru, Karnataka 560034',
  lat: 12.9345,
  lng: 77.6101,
  addressId: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [bookmarkedIds, setBookmarkedIds] = useState<number[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeLocation, setActiveLocation] = useState<DeliveryLocation>(DEFAULT_LOCATION);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  // Store Firebase ID token strictly in memory (never localStorage)
  const idTokenRef = useRef<string | null>(null);

  const getFreshToken = useCallback(async (userOverride?: User | null): Promise<string | null> => {
    const activeUser = userOverride ?? auth.currentUser;
    if (!activeUser) {
      idTokenRef.current = null;
      return null;
    }
    const token = await activeUser.getIdToken();
    idTokenRef.current = token;
    return token;
  }, []);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const token = await getFreshToken();
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(input, { ...init, headers });
    },
    [getFreshToken]
  );

  const syncUserFromServer = useCallback(
    async (user: User) => {
      try {
        const token = await getFreshToken(user);
        if (!token) return;
        const res = await fetch('/api/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        setProfile(data.user ?? null);
        const addrList: SavedAddress[] = Array.isArray(data.addresses) ? data.addresses : [];
        setAddresses(addrList);
        setBookmarkedIds(Array.isArray(data.bookmarkedIds) ? data.bookmarkedIds : []);
        setOrders(Array.isArray(data.orders) ? data.orders : []);

        if (addrList.length > 0) {
          const defaultAddr = addrList.find((a) => a.isDefault) || addrList[0];
          setActiveLocation({
            label: defaultAddr.label,
            addressLine: defaultAddr.addressLine,
            lat: defaultAddr.lat,
            lng: defaultAddr.lng,
            addressId: defaultAddr.id,
          });
        }
      } catch (err) {
        console.error('Failed to sync authenticated user profile:', err);
      }
    },
    [getFreshToken]
  );

  const refreshUserData = useCallback(async () => {
    if (auth.currentUser) {
      await syncUserFromServer(auth.currentUser);
    }
  }, [syncUserFromServer]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await syncUserFromServer(user);
      } else {
        idTokenRef.current = null;
        setProfile(null);
        setAddresses([]);
        setBookmarkedIds([]);
        setOrders([]);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [syncUserFromServer]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      if (result.user) {
        await syncUserFromServer(result.user);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Google sign-in failed:', err);
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [syncUserFromServer]);

  const logout = useCallback(async () => {
    await signOut(auth);
    idTokenRef.current = null;
    setProfile(null);
    setAddresses([]);
    setBookmarkedIds([]);
    setOrders([]);
  }, []);

  const toggleBookmark = useCallback(
    async (restaurantId: number): Promise<boolean | null> => {
      if (!auth.currentUser) {
        return null;
      }
      const res = await authFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({ restaurantId }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (Array.isArray(data.bookmarkedIds)) {
        setBookmarkedIds(data.bookmarkedIds);
      }
      return Boolean(data.bookmarked);
    },
    [authFetch]
  );

  const addAddress = useCallback(
    async (payload: {
      label: string;
      addressLine: string;
      landmark?: string;
      lat: number;
      lng: number;
      placeId?: string;
      isDefault?: boolean;
    }): Promise<SavedAddress | null> => {
      if (!auth.currentUser) {
        const localAddr: SavedAddress = {
          id: Date.now(),
          userId: 0,
          label: payload.label,
          addressLine: payload.addressLine,
          landmark: payload.landmark ?? '',
          deliveryMins: 24,
          lat: payload.lat,
          lng: payload.lng,
          placeId: payload.placeId ?? null,
          isDefault: true,
        };
        setActiveLocation({
          label: localAddr.label,
          addressLine: localAddr.addressLine,
          lat: localAddr.lat,
          lng: localAddr.lng,
          addressId: null,
        });
        return localAddr;
      }

      const res = await authFetch('/api/addresses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const created: SavedAddress = data.address;
      setAddresses((prev) => [created, ...prev.map((a) => (payload.isDefault ? { ...a, isDefault: false } : a))]);
      setActiveLocation({
        label: created.label,
        addressLine: created.addressLine,
        lat: created.lat,
        lng: created.lng,
        addressId: created.id,
      });
      return created;
    },
    [authFetch]
  );

  const removeAddress = useCallback(
    async (addressId: number) => {
      if (!auth.currentUser) return;
      const res = await authFetch(`/api/addresses/${addressId}`, { method: 'DELETE' });
      if (res.ok) {
        setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      }
    },
    [authFetch]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        addresses,
        bookmarkedIds,
        orders,
        activeLocation,
        setActiveLocation,
        authLoading,
        signingIn,
        signInWithGoogle,
        logout,
        authFetch,
        refreshUserData,
        toggleBookmark,
        addAddress,
        removeAddress,
        setOrders,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
