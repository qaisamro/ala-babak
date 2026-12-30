export type OrderStatus =
  | "new" | "confirmed" | "packed" | "out_for_delivery"
  | "delivered" | "failed" | "returned" | "cancelled";

export type Locale = "ar" | "en";
export type WhatsAppTemplateType =
  | "confirmation" | "out_for_delivery" | "delivered" | "failed";

export interface Zone {
  id: string;
  en?: string;
  ar?: string;
  /** Fee in minor units, or null when unpriced. */
  fee: number | null;
  etaDays: [number, number] | null;
  enabled: boolean;
}

export interface OrderItemInput {
  sku?: string;
  name?: string;
  qty: number;
  /** Unit price in minor units. */
  unitPrice: number;
}

export interface OrderItem extends Required<OrderItemInput> {
  lineTotal: number;
}

export interface AuditEntry {
  from: OrderStatus | null;
  to: OrderStatus;
  at: string;
  actor: string;
  note: string;
  reasonCode: string | null;
}

export interface Courier {
  id: string;
  name: string;
  phone: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  customer: { name: string; phone: string; address: string };
  items: OrderItem[];
  zoneId: string;
  zoneLabel: { en: string; ar: string };
  currency: string;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  freeShipping: boolean;
  courier: Courier | null;
  failureReason: string | null;
  attempts: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  audit: AuditEntry[];
}

export interface CreateOrderInput {
  id: string | number;
  customer: { name: string; phone: string; address?: string };
  items: OrderItemInput[];
  zoneId: string;
  currency?: string;
  discount?: number;
  deliveryFee?: number;
  freeShippingThreshold?: number | null;
  zones?: Record<string, Zone>;
  notes?: string;
  createdAt?: string | Date;
}

export interface DeliveryQuote {
  zoneId: string;
  fee: number | null;
  etaDays: [number, number] | null;
  freeShipping: boolean;
  available: boolean;
}

export interface RunSheet {
  courierId: string | null;
  orderCount: number;
  orderIds: string[];
  byStatus: Record<string, number>;
  byZone: Record<string, number>;
  expectedCash: number;
  collectedCash: number;
  currency: string;
}

export interface Reconciliation {
  deliveredCount: number;
  orderIds: string[];
  expectedCash: number;
  collectedCash: number;
  fees: number;
  merchantPayout: number;
  discrepancy: number;
  status: "balanced" | "short" | "over";
  currency: string;
}

export const ORDER_STATUSES: readonly OrderStatus[];
export const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>>;
export const FAILED_REASONS: Readonly<
  Record<string, Readonly<{ code: string; en: string; ar: string; retryable: boolean }>>
>;
export const DEFAULT_ZONES: Readonly<Record<string, Readonly<Zone>>>;
export const DEFAULT_FREE_SHIPPING_THRESHOLD: number;
export const WHATSAPP_TEMPLATE_TYPES: readonly WhatsAppTemplateType[];

export function createZoneRegistry(
  overrides?: Record<string, Partial<Zone>>,
): Readonly<Record<string, Zone>>;

export function quoteDelivery(
  zoneId: string,
  subtotal?: number,
  options?: { zones?: Record<string, Zone>; freeShippingThreshold?: number | null },
): DeliveryQuote;

export function computeTotals(
  items: OrderItemInput[],
  options?: {
    zoneId?: string;
    discount?: number;
    deliveryFee?: number;
    freeShippingThreshold?: number | null;
    zones?: Record<string, Zone>;
  },
): { subtotal: number; discount: number; deliveryFee: number; total: number; freeShipping: boolean };

export function createOrder(input: CreateOrderInput): Order;
export function canTransition(order: Order, next: OrderStatus): boolean;
export function transitionOrder(
  order: Order,
  next: OrderStatus,
  options?: { actor?: string; note?: string; at?: string | Date; reasonCode?: string },
): Order;
export function assignCourier(
  order: Order,
  courier: { id: string | number; name?: string; phone?: string },
): Order;
export function createRunSheet(orders: Order[], courierId?: string | number): RunSheet;
export function reconcileCash(options: {
  orders: Order[];
  collectedCash: number;
  courierId?: string | number;
  merchantFeeRate?: number;
  merchantFeeFlat?: number;
}): Reconciliation;
export function normalizePhone(phone: string, defaultCountryCode?: string): string;
export function buildWhatsAppLink(
  phone: string,
  message?: string,
  options?: { defaultCountryCode?: string },
): string;
export function formatMoney(minorUnits: number, currency?: string, locale?: Locale): string;
export function whatsappTemplate(order: Order, type: WhatsAppTemplateType, locale?: Locale): string;
export function whatsappMessageFor(
  order: Order,
  type: WhatsAppTemplateType,
  locale?: Locale,
  options?: { defaultCountryCode?: string },
): { message: string; link: string };
export function failureReasonLabel(code: string, locale?: Locale): string;
