import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  addresses,
  bookmarks,
  coupons,
  menuItems,
  orderItems,
  orders,
  restaurants,
  users,
} from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, name?: string) {
  try {
    const safeName = name && name.trim().length > 0 ? name.trim() : email.split('@')[0] || 'Foodie';
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        name: safeName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          name: safeName,
        },
      })
      .returning();

    const user = result[0];

    // Seed starter Bengaluru addresses on first sign-in so checkout is immediately ready
    const existingAddresses = await db
      .select({ id: addresses.id })
      .from(addresses)
      .where(eq(addresses.userId, user.id));

    if (existingAddresses.length === 0) {
      await db.insert(addresses).values([
        {
          userId: user.id,
          label: 'Home',
          addressLine: 'Flat 402, Prestige Acropolis, 80ft Road, 3rd Block, Koramangala, Bengaluru, Karnataka 560034',
          landmark: 'Near Forum Mall Koramangala',
          deliveryMins: 24,
          lat: 12.9345,
          lng: 77.6101,
          isDefault: true,
        },
        {
          userId: user.id,
          label: 'Work',
          addressLine: '5th Floor, Tower B, Embassy TechVillage, Outer Ring Road, Bellandur, Bengaluru, Karnataka 560103',
          landmark: 'Devarabisanahalli Main Gate',
          deliveryMins: 42,
          lat: 12.9279,
          lng: 77.6869,
          isDefault: false,
        },
      ]);
    }

    return user;
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function listRestaurants() {
  try {
    return await db
      .select()
      .from(restaurants)
      .orderBy(desc(restaurants.rating), asc(restaurants.deliveryMins));
  } catch (error) {
    console.error('Database error in listRestaurants:', error);
    throw new Error('Unable to load restaurants right now.', { cause: error });
  }
}

export async function getRestaurantBySlug(slug: string) {
  try {
    const found = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.slug, slug))
      .limit(1);

    if (found.length === 0) {
      return null;
    }

    const restaurant = found[0];
    const items = await db
      .select()
      .from(menuItems)
      .where(eq(menuItems.restaurantId, restaurant.id))
      .orderBy(desc(menuItems.isBestseller), asc(menuItems.id));

    const allCoupons = await db.select().from(coupons);
    const applicableCoupons = allCoupons.filter(
      (c) => !c.restaurantSlug || c.restaurantSlug === restaurant.slug
    );

    return {
      restaurant,
      menuItems: items,
      coupons: applicableCoupons,
    };
  } catch (error) {
    console.error('Database error in getRestaurantBySlug:', error);
    throw new Error('Unable to load restaurant menu.', { cause: error });
  }
}

export async function listCoupons() {
  try {
    return await db.select().from(coupons).orderBy(asc(coupons.id));
  } catch (error) {
    console.error('Database error in listCoupons:', error);
    throw new Error('Unable to load available offers.', { cause: error });
  }
}

export async function listUserAddresses(userId: number) {
  try {
    return await db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
  } catch (error) {
    console.error('Database error in listUserAddresses:', error);
    throw new Error('Unable to load saved addresses.', { cause: error });
  }
}

export async function createUserAddress(input: {
  userId: number;
  label: string;
  addressLine: string;
  landmark?: string;
  deliveryMins?: number;
  lat: number;
  lng: number;
  placeId?: string;
  isDefault?: boolean;
}) {
  try {
    if (input.isDefault) {
      await db
        .update(addresses)
        .set({ isDefault: false })
        .where(eq(addresses.userId, input.userId));
    }

    const result = await db
      .insert(addresses)
      .values({
        userId: input.userId,
        label: input.label,
        addressLine: input.addressLine,
        landmark: input.landmark ?? '',
        deliveryMins: input.deliveryMins ?? 26,
        lat: input.lat,
        lng: input.lng,
        placeId: input.placeId ?? null,
        isDefault: Boolean(input.isDefault),
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database error in createUserAddress:', error);
    throw new Error('Unable to save delivery address.', { cause: error });
  }
}

export async function deleteUserAddress(userId: number, addressId: number) {
  try {
    const deleted = await db
      .delete(addresses)
      .where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)))
      .returning();
    return deleted[0] ?? null;
  } catch (error) {
    console.error('Database error in deleteUserAddress:', error);
    throw new Error('Unable to remove delivery address.', { cause: error });
  }
}

export async function listUserBookmarkIds(userId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ restaurantId: bookmarks.restaurantId })
      .from(bookmarks)
      .where(eq(bookmarks.userId, userId));
    return rows.map((r) => r.restaurantId);
  } catch (error) {
    console.error('Database error in listUserBookmarkIds:', error);
    throw new Error('Unable to load bookmarked restaurants.', { cause: error });
  }
}

export async function toggleUserBookmark(userId: number, restaurantId: number): Promise<boolean> {
  try {
    const existing = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.restaurantId, restaurantId)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
      return false;
    }

    await db.insert(bookmarks).values({ userId, restaurantId }).onConflictDoNothing();
    return true;
  } catch (error) {
    console.error('Database error in toggleUserBookmark:', error);
    throw new Error('Unable to update restaurant bookmark.', { cause: error });
  }
}

export interface CreateOrderInput {
  userId: number;
  restaurantId: number;
  addressId?: number | null;
  deliveryLabel: string;
  deliveryAddressSnapshot: string;
  deliveryLat: number;
  deliveryLng: number;
  deliveryInstructions: string;
  cookingNote: string;
  noCutlery: boolean;
  paymentMethod: string;
  paymentDetail: string;
  couponCode?: string | null;
  itemSubtotal: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gstAmount: number;
  tipAmount: number;
  discountAmount: number;
  totalAmount: number;
  etaMinutes?: number;
  items: Array<{
    menuItemId?: number | null;
    name: string;
    price: number;
    quantity: number;
    isVeg: boolean;
    customization?: string;
  }>;
}

export async function createOrder(input: CreateOrderInput) {
  try {
    const randomNum = Math.floor(10000 + Math.random() * 89999);
    const orderCode = `#CH-${randomNum}`;
    const deliveryPin = String(Math.floor(1000 + Math.random() * 9000));

    const insertedOrders = await db
      .insert(orders)
      .values({
        orderCode,
        userId: input.userId,
        restaurantId: input.restaurantId,
        addressId: input.addressId ?? null,
        deliveryLabel: input.deliveryLabel,
        deliveryAddressSnapshot: input.deliveryAddressSnapshot,
        deliveryLat: input.deliveryLat,
        deliveryLng: input.deliveryLng,
        deliveryInstructions: input.deliveryInstructions,
        cookingNote: input.cookingNote,
        noCutlery: input.noCutlery,
        paymentMethod: input.paymentMethod,
        paymentDetail: input.paymentDetail,
        couponCode: input.couponCode ?? null,
        itemSubtotal: input.itemSubtotal,
        deliveryFee: input.deliveryFee,
        packagingFee: input.packagingFee,
        platformFee: input.platformFee,
        gstAmount: input.gstAmount,
        tipAmount: input.tipAmount,
        discountAmount: input.discountAmount,
        totalAmount: input.totalAmount,
        status: 'on_the_way',
        deliveryPin,
        riderName: 'Ramesh Kumar',
        riderRating: 4.9,
        riderTrips: '1,240+ completed trips',
        riderVehicle: 'Green electric scooter • No-contact handover ready',
        etaMinutes: input.etaMinutes ?? 16,
      })
      .returning();

    const createdOrder = insertedOrders[0];

    if (input.items.length > 0) {
      await db.insert(orderItems).values(
        input.items.map((item) => ({
          orderId: createdOrder.id,
          menuItemId: item.menuItemId ?? null,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          isVeg: item.isVeg,
          customization: item.customization ?? '',
        }))
      );
    }

    return await getOrderByIdForUser(createdOrder.id, input.userId);
  } catch (error) {
    console.error('Database error in createOrder:', error);
    throw new Error('Unable to place order. Please try again.', { cause: error });
  }
}

export async function listOrdersForUser(userId: number) {
  try {
    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt));

    if (userOrders.length === 0) return [];

    const orderIds = userOrders.map((o) => o.id);
    const restaurantIds = Array.from(new Set(userOrders.map((o) => o.restaurantId)));

    const [itemsList, restaurantList] = await Promise.all([
      db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
      db.select().from(restaurants).where(inArray(restaurants.id, restaurantIds)),
    ]);

    const restById: Record<number, (typeof restaurantList)[number]> = {};
    for (const r of restaurantList) restById[r.id] = r;

    const itemsByOrder: Record<number, typeof itemsList> = {};
    for (const item of itemsList) {
      if (!itemsByOrder[item.orderId]) itemsByOrder[item.orderId] = [];
      itemsByOrder[item.orderId].push(item);
    }

    return userOrders.map((o) => ({
      ...o,
      restaurant: restById[o.restaurantId] ?? null,
      items: itemsByOrder[o.id] ?? [],
    }));
  } catch (error) {
    console.error('Database error in listOrdersForUser:', error);
    throw new Error('Unable to load your orders.', { cause: error });
  }
}

export async function getOrderByIdForUser(orderId: number, userId: number) {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .limit(1);

    if (rows.length === 0) return null;
    const order = rows[0];

    const [itemsList, restRows] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId)).limit(1),
    ]);

    return {
      ...order,
      restaurant: restRows[0] ?? null,
      items: itemsList,
    };
  } catch (error) {
    console.error('Database error in getOrderByIdForUser:', error);
    throw new Error('Unable to load order details.', { cause: error });
  }
}

export async function updateOrderStatusForUser(
  orderId: number,
  userId: number,
  status: string,
  etaMinutes?: number
) {
  try {
    const allowed = ['confirmed', 'prepared', 'on_the_way', 'delivered'];
    if (!allowed.includes(status)) {
      throw new Error('Invalid order status.');
    }

    const updated = await db
      .update(orders)
      .set({
        status,
        ...(typeof etaMinutes === 'number' ? { etaMinutes } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .returning();

    if (updated.length === 0) return null;
    return await getOrderByIdForUser(orderId, userId);
  } catch (error) {
    console.error('Database error in updateOrderStatusForUser:', error);
    throw new Error('Unable to update order status.', { cause: error });
  }
}
