import type { Cart } from '../../entities/cart.entity';

export interface CartItemDto {
  id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  line_total: number;
  product: {
    id: number;
    title: string;
    price: number;
    images: string[];
    category: string;
    stock_quantity: number;
  };
}

export interface CartDto {
  id: number;
  items: CartItemDto[];
  promo_code: { code: string; discount_percentage: number } | null;
  summary: {
    total_quantity: number;
    subtotal: number;
    discount_percentage: number;
    discount_amount: number;
    total: number;
  };
}

// Money is summed in integer cents to avoid floating point drift (0.1 + 0.2 !== 0.3).
const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

export function toCartDto(cart: Cart): CartDto {
  // Items whose product was soft-deleted are not loaded (product is undefined).
  const items = (cart.items ?? []).filter((item) => item.product);

  let subtotalCents = 0;
  let totalQuantity = 0;
  const itemDtos = items.map((item) => {
    const lineTotalCents = toCents(item.product.price) * item.quantity;
    subtotalCents += lineTotalCents;
    totalQuantity += item.quantity;
    return {
      id: item.id,
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: item.product.price,
      line_total: fromCents(lineTotalCents),
      product: {
        id: item.product.id,
        title: item.product.title,
        price: item.product.price,
        images: item.product.images,
        category: item.product.category,
        stock_quantity: item.product.stockQuantity,
      },
    };
  });

  // A promo code deactivated after it was applied no longer gives a discount.
  const promo = cart.promoCode?.isActive ? cart.promoCode : null;
  const discountPercentage = promo?.discountPercentage ?? 0;
  const discountCents = Math.round((subtotalCents * discountPercentage) / 100);

  return {
    id: cart.id,
    items: itemDtos,
    promo_code: promo ? { code: promo.code, discount_percentage: promo.discountPercentage } : null,
    summary: {
      total_quantity: totalQuantity,
      subtotal: fromCents(subtotalCents),
      discount_percentage: discountPercentage,
      discount_amount: fromCents(discountCents),
      total: fromCents(subtotalCents - discountCents),
    },
  };
}
