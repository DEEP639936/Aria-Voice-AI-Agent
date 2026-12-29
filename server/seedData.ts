export type OrderStatus =
  | 'Processing'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type PaymentMethod = 'Prepaid' | 'COD';

export interface AuraOrder {
  order_id: string;
  customer_name: string;
  phone_last4: string;
  item: string;
  value_inr: number;
  payment_method: PaymentMethod;
  status: OrderStatus;
  notes: string;
  days_since_delivery?: number;
  cancelled_at?: string;
  updated_at: string;
}

// Exact mock orders from PDF Section 5 (Aura Skincare).
export function createSeedOrders(nowIso = new Date().toISOString()): AuraOrder[] {
  return [
    {
      order_id: 'ORD-101',
      customer_name: 'Priya Sharma',
      phone_last4: '4321',
      item: 'Vitamin C Serum (30ml)',
      value_inr: 699,
      payment_method: 'Prepaid',
      status: 'Out for Delivery',
      notes: 'BlueDart BD-982103. Expected by 6 PM today.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-102',
      customer_name: 'Rahul Verma',
      phone_last4: '8890',
      item: 'Hydrating Sunscreen SPF 50',
      value_inr: 499,
      payment_method: 'Prepaid',
      status: 'Delivered',
      notes: 'Delhivery DL-441029. Delivered 14 days ago.',
      days_since_delivery: 14,
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-103',
      customer_name: 'Ananya Patel',
      phone_last4: '1177',
      item: 'Green Tea Face Wash + Toner',
      value_inr: 850,
      payment_method: 'COD',
      status: 'Processing',
      notes: 'Ordered 3 hours ago.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-104',
      customer_name: 'Karan Mehta',
      phone_last4: '5602',
      item: 'Night Repair Cream',
      value_inr: 1250,
      payment_method: 'Prepaid',
      status: 'Delivered',
      notes: 'BlueDart BD-982377. Delivered 3 days ago.',
      days_since_delivery: 3,
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-105',
      customer_name: 'Sneha Iyer',
      phone_last4: '7345',
      item: 'Skincare Gift Box',
      value_inr: 2799,
      payment_method: 'Prepaid',
      status: 'Shipped',
      notes: 'Delhivery DL-441506. Expected in 2 days.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-106',
      customer_name: 'Imran Khan',
      phone_last4: '2468',
      item: 'Rose Toner (glass bottle)',
      value_inr: 450,
      payment_method: 'COD',
      status: 'Delivered',
      notes: 'BlueDart BD-982410. Delivered yesterday.',
      days_since_delivery: 1,
      updated_at: nowIso,
    },
    // Additional realistic demo orders covering extra policy boundaries
    {
      order_id: 'ORD-107',
      customer_name: 'Meera Nair',
      phone_last4: '3156',
      item: 'Niacinamide Serum 10% (30ml)',
      value_inr: 599,
      payment_method: 'Prepaid',
      status: 'Processing',
      notes: 'Ordered 1 hour ago. Packed at warehouse.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-108',
      customer_name: 'Rohan Joshi',
      phone_last4: '6042',
      item: 'Salicylic Acid Cleanser + Gel Moisturizer',
      value_inr: 1149,
      payment_method: 'COD',
      status: 'Shipped',
      notes: 'Delhivery DL-442810. Expected tomorrow.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-109',
      customer_name: 'Divya Reddy',
      phone_last4: '9284',
      item: 'Peptide Eye Cream (15ml)',
      value_inr: 899,
      payment_method: 'Prepaid',
      status: 'Delivered',
      notes: 'BlueDart BD-983120. Delivered 7 days ago.',
      days_since_delivery: 7,
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-110',
      customer_name: 'Vikram Singh',
      phone_last4: '1590',
      item: 'Gentle Oat Face Wash (100ml)',
      value_inr: 399,
      payment_method: 'COD',
      status: 'Delivered',
      notes: 'Delhivery DL-443005. Delivered 9 days ago. ₹50 shipping applied.',
      days_since_delivery: 9,
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-111',
      customer_name: 'Kavya Rao',
      phone_last4: '4873',
      item: 'Barrier Repair Ceramide Cream (50g)',
      value_inr: 1499,
      payment_method: 'Prepaid',
      status: 'Out for Delivery',
      notes: 'BlueDart BD-983499. Expected by 7 PM today.',
      updated_at: nowIso,
    },
    {
      order_id: 'ORD-112',
      customer_name: 'Arjun Kapoor',
      phone_last4: '7721',
      item: 'Daily Glow Routine Kit (3-piece)',
      value_inr: 2299,
      payment_method: 'COD',
      status: 'Delivered',
      notes: 'BlueDart BD-983812. Delivered 2 days ago.',
      days_since_delivery: 2,
      updated_at: nowIso,
    },
  ];
}
