import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default('Foodie'),
  phone: text('phone').notNull().default('+91 98765 43210'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const restaurants = pgTable('restaurants', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  cuisines: text('cuisines').notNull(),
  area: text('area').notNull(),
  city: text('city').notNull().default('Bengaluru'),
  distanceKm: doublePrecision('distance_km').notNull(),
  deliveryMins: integer('delivery_mins').notNull(),
  deliveryTimeLabel: text('delivery_time_label').notNull(),
  rating: doublePrecision('rating').notNull(),
  ratingCountLabel: text('rating_count_label').notNull(),
  costForTwo: integer('cost_for_two').notNull(),
  offerBadge: text('offer_badge').notNull(),
  offerTone: text('offer_tone').notNull().default('primary'),
  isPureVeg: boolean('is_pure_veg').notNull().default(false),
  isBestseller: boolean('is_bestseller').notNull().default(false),
  isChain: boolean('is_chain').notNull().default(false),
  isLegendary: boolean('is_legendary').notNull().default(false),
  fssaiCertified: boolean('fssai_certified').notNull().default(true),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  imageUrl: text('image_url').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  price: integer('price').notNull(),
  rating: doublePrecision('rating').notNull(),
  ratingCountLabel: text('rating_count_label').notNull(),
  isVeg: boolean('is_veg').notNull().default(false),
  isBestseller: boolean('is_bestseller').notNull().default(false),
  isSpicy: boolean('is_spicy').notNull().default(false),
  badge: text('badge'),
  customizable: boolean('customizable').notNull().default(true),
  imageUrl: text('image_url').notNull(),
});

export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull(),
  discountType: text('discount_type').notNull(),
  discountValue: integer('discount_value').notNull(),
  maxDiscount: integer('max_discount').notNull(),
  minOrder: integer('min_order').notNull().default(0),
  restaurantSlug: text('restaurant_slug'),
  badgeTone: text('badge_tone').notNull().default('primary'),
});

export const addresses = pgTable('addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  addressLine: text('address_line').notNull(),
  landmark: text('landmark').notNull().default(''),
  deliveryMins: integer('delivery_mins').notNull().default(24),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  placeId: text('place_id'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    restaurantId: integer('restaurant_id')
      .references(() => restaurants.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookmarks_user_restaurant_idx').on(table.userId, table.restaurantId)]
);

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  restaurantId: integer('restaurant_id')
    .references(() => restaurants.id)
    .notNull(),
  addressId: integer('address_id').references(() => addresses.id, { onDelete: 'set null' }),
  deliveryLabel: text('delivery_label').notNull().default('Home'),
  deliveryAddressSnapshot: text('delivery_address_snapshot').notNull(),
  deliveryLat: doublePrecision('delivery_lat').notNull(),
  deliveryLng: doublePrecision('delivery_lng').notNull(),
  deliveryInstructions: text('delivery_instructions').notNull().default('Leave at door'),
  cookingNote: text('cooking_note').notNull().default(''),
  noCutlery: boolean('no_cutlery').notNull().default(true),
  paymentMethod: text('payment_method').notNull(),
  paymentDetail: text('payment_detail').notNull().default(''),
  couponCode: text('coupon_code'),
  itemSubtotal: doublePrecision('item_subtotal').notNull(),
  deliveryFee: doublePrecision('delivery_fee').notNull(),
  packagingFee: doublePrecision('packaging_fee').notNull(),
  platformFee: doublePrecision('platform_fee').notNull(),
  gstAmount: doublePrecision('gst_amount').notNull(),
  tipAmount: doublePrecision('tip_amount').notNull(),
  discountAmount: doublePrecision('discount_amount').notNull(),
  totalAmount: doublePrecision('total_amount').notNull(),
  status: text('status').notNull().default('on_the_way'),
  deliveryPin: text('delivery_pin').notNull(),
  riderName: text('rider_name').notNull().default('Ramesh Kumar'),
  riderRating: doublePrecision('rider_rating').notNull().default(4.9),
  riderTrips: text('rider_trips').notNull().default('1,240+ completed trips'),
  riderVehicle: text('rider_vehicle').notNull().default('Green electric scooter • No-contact handover ready'),
  etaMinutes: integer('eta_minutes').notNull().default(14),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  price: doublePrecision('price').notNull(),
  quantity: integer('quantity').notNull(),
  isVeg: boolean('is_veg').notNull().default(false),
  customization: text('customization').notNull().default(''),
});

export const usersRelations = relations(users, ({ many }) => ({
  addresses: many(addresses),
  bookmarks: many(bookmarks),
  orders: many(orders),
}));

export const restaurantsRelations = relations(restaurants, ({ many }) => ({
  menuItems: many(menuItems),
  bookmarks: many(bookmarks),
  orders: many(orders),
}));

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [menuItems.restaurantId],
    references: [restaurants.id],
  }),
}));

export const addressesRelations = relations(addresses, ({ one }) => ({
  user: one(users, {
    fields: [addresses.userId],
    references: [users.id],
  }),
}));

export const bookmarksRelations = relations(bookmarks, ({ one }) => ({
  user: one(users, {
    fields: [bookmarks.userId],
    references: [users.id],
  }),
  restaurant: one(restaurants, {
    fields: [bookmarks.restaurantId],
    references: [restaurants.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  restaurant: one(restaurants, {
    fields: [orders.restaurantId],
    references: [restaurants.id],
  }),
  address: one(addresses, {
    fields: [orders.addressId],
    references: [addresses.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));
