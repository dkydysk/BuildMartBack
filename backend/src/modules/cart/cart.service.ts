import type { EntityManager } from 'typeorm';
import { AppDataSource } from '../../database/data-source';
import { Cart } from '../../entities/cart.entity';
import { CartItem } from '../../entities/cart-item.entity';
import { Product } from '../../entities/product.entity';
import { PromoCode } from '../../entities/promo-code.entity';
import { HttpError } from '../../utils/http-error';
import { type CartDto, toCartDto } from './cart.mapper';
import { type AddCartItemInput, MAX_LINE_QUANTITY } from './cart.schemas';

/** Every user has exactly one cart; it is created lazily and race-free. */
async function getOrCreateCartId(manager: EntityManager, userId: string): Promise<number> {
  const carts = manager.getRepository(Cart);
  const existing = await carts.findOne({ where: { userId }, select: { id: true } });
  if (existing) return existing.id;

  await manager.createQueryBuilder().insert().into(Cart).values({ userId }).orIgnore().execute();
  return (await carts.findOneOrFail({ where: { userId }, select: { id: true } })).id;
}

async function loadCart(manager: EntityManager, cartId: number): Promise<CartDto> {
  const cart = await manager.getRepository(Cart).findOneOrFail({
    where: { id: cartId },
    relations: { items: { product: true }, promoCode: true },
    order: { items: { id: 'ASC' } },
  });
  return toCartDto(cart);
}

function assertInStock(product: Product, requested: number): void {
  if (requested > product.stockQuantity) {
    throw HttpError.conflict(
      `Not enough stock for "${product.title}": requested ${requested}, available ${product.stockQuantity}`,
    );
  }
}

export async function getCart(userId: string): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => loadCart(manager, await getOrCreateCartId(manager, userId)));
}

/** Adds a product to the cart, or increases its quantity if it is already there. */
export async function addItem(userId: string, input: AddCartItemInput): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const cartId = await getOrCreateCartId(manager, userId);

    // FOR SHARE: the product cannot be deleted or have its stock changed until we commit.
    const product = await manager
      .getRepository(Product)
      .findOne({ where: { id: input.product_id }, lock: { mode: 'pessimistic_read' } });
    if (!product) throw HttpError.notFound('Product not found');

    const [row] = (await manager.query(
      `INSERT INTO "cart_items" ("cart_id", "product_id", "quantity") VALUES ($1, $2, $3)
       ON CONFLICT ON CONSTRAINT "UQ_cart_items_cart_product"
       DO UPDATE SET "quantity" = "cart_items"."quantity" + EXCLUDED."quantity", "updated_at" = now()
       RETURNING "quantity"`,
      [cartId, product.id, input.quantity],
    )) as { quantity: number }[];

    // Throwing rolls the upsert back.
    if (row.quantity > MAX_LINE_QUANTITY) {
      throw HttpError.conflict(`A cart line can hold at most ${MAX_LINE_QUANTITY} units`);
    }
    assertInStock(product, row.quantity);
    return loadCart(manager, cartId);
  });
}

export async function updateItemQuantity(userId: string, itemId: number, quantity: number): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const cartId = await getOrCreateCartId(manager, userId);
    const item = await manager.getRepository(CartItem).findOne({
      where: { id: itemId, cartId },
      relations: { product: true },
    });
    // Items of other users' carts are reported as missing, not forbidden.
    if (!item?.product) throw HttpError.notFound('Cart item not found');

    assertInStock(item.product, quantity);
    await manager.getRepository(CartItem).update({ id: item.id }, { quantity });
    return loadCart(manager, cartId);
  });
}

export async function removeItem(userId: string, itemId: number): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const cartId = await getOrCreateCartId(manager, userId);
    const result = await manager.getRepository(CartItem).delete({ id: itemId, cartId });
    if (!result.affected) throw HttpError.notFound('Cart item not found');
    return loadCart(manager, cartId);
  });
}

export async function clearCart(userId: string): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const cartId = await getOrCreateCartId(manager, userId);
    await manager.getRepository(CartItem).delete({ cartId });
    await manager.getRepository(Cart).update({ id: cartId }, { promoCodeId: null });
    return loadCart(manager, cartId);
  });
}

/** Validates the promo code and attaches it to the cart; totals are recalculated with the discount. */
export async function applyPromoCode(userId: string, code: string): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const promo = await manager.getRepository(PromoCode).findOneBy({ code });
    if (!promo || !promo.isActive) {
      throw HttpError.badRequest('Promo code is invalid or no longer active', [
        { path: 'code', message: 'Unknown or inactive promo code' },
      ]);
    }

    const cartId = await getOrCreateCartId(manager, userId);
    await manager.getRepository(Cart).update({ id: cartId }, { promoCodeId: promo.id });
    return loadCart(manager, cartId);
  });
}

export async function removePromoCode(userId: string): Promise<CartDto> {
  return AppDataSource.transaction(async (manager) => {
    const cartId = await getOrCreateCartId(manager, userId);
    await manager.getRepository(Cart).update({ id: cartId }, { promoCodeId: null });
    return loadCart(manager, cartId);
  });
}
