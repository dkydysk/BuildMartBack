import type { EntityManager } from 'typeorm';
import { invalidateCatalogCache } from '../../cache/catalog-cache';
import { AppDataSource } from '../../database/data-source';
import { CartItem } from '../../entities/cart-item.entity';
import { Product } from '../../entities/product.entity';
import { HttpError } from '../../utils/http-error';
import { type ProductDto, toProductDto } from './products.mapper';
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from './products.schemas';

export interface PaginatedProducts {
  items: ProductDto[];
  meta: {
    total_items: number;
    total_pages: number;
    current_page: number;
    limit: number;
  };
}

export interface CategoryDto {
  name: string;
  product_count: number;
  image: string | null;
}

const SORT_COLUMNS: Record<ListProductsQuery['sort_by'], string> = {
  price: 'p.price',
  // Case-insensitive alphabetical order regardless of the database collation.
  title: 'LOWER(p.title)',
  rating: 'p.rating',
  created_at: 'p.createdAt',
};

/** Escapes LIKE wildcards so user input is matched literally. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const productRepository = () => AppDataSource.getRepository(Product);

/**
 * Catalog listing. Filtering, sorting and pagination are all executed by PostgreSQL;
 * only the requested page is ever loaded into memory.
 */
export async function listProducts(query: ListProductsQuery): Promise<PaginatedProducts> {
  const qb = productRepository().createQueryBuilder('p');

  if (query.search) {
    qb.andWhere('(p.title ILIKE :pattern OR p.description ILIKE :pattern)', {
      pattern: `%${escapeLikePattern(query.search)}%`,
    });
  }
  if (query.min_price !== undefined) qb.andWhere('p.price >= :minPrice', { minPrice: query.min_price });
  if (query.max_price !== undefined) qb.andWhere('p.price <= :maxPrice', { maxPrice: query.max_price });
  if (query.min_rating !== undefined) qb.andWhere('p.rating >= :minRating', { minRating: query.min_rating });
  if (query.category) qb.andWhere('p.category = :category', { category: query.category });
  if (query.has_discount !== undefined) qb.andWhere(query.has_discount ? 'p.discount > 0' : 'p.discount = 0');

  const direction = query.order === 'asc' ? 'ASC' : 'DESC';
  qb.orderBy(SORT_COLUMNS[query.sort_by], direction)
    // Deterministic order for equal values keeps pages stable.
    .addOrderBy('p.id', direction)
    .offset((query.page - 1) * query.limit)
    .limit(query.limit);

  const [products, total] = await qb.getManyAndCount();

  return {
    items: products.map(toProductDto),
    meta: {
      total_items: total,
      total_pages: Math.ceil(total / query.limit),
      current_page: query.page,
      limit: query.limit,
    },
  };
}

export async function getProduct(id: number): Promise<ProductDto> {
  const product = await productRepository().findOneBy({ id });
  if (!product) throw HttpError.notFound('Product not found');
  return toProductDto(product);
}

export async function listCategories(): Promise<CategoryDto[]> {
  const rows = await productRepository()
    .createQueryBuilder('p')
    .select('p.category', 'name')
    .addSelect('COUNT(*)::int', 'product_count')
    .addSelect('(ARRAY_AGG(p.images[1] ORDER BY p.id))[1]', 'image')
    .groupBy('p.category')
    .orderBy('p.category', 'ASC')
    .getRawMany<CategoryDto>();

  return rows.map((row) => ({ name: row.name, product_count: Number(row.product_count), image: row.image ?? null }));
}

/**
 * Row-locks the given (non-deleted) products in ascending id order and returns the ids that
 * exist. Every catalog write locks the rows it touches up front through this helper, so
 * concurrent writers always queue in the same order and cannot deadlock each other.
 */
async function lockProducts(manager: EntityManager, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const rows = (await manager.query(
    'SELECT "id" FROM "products" WHERE "id" = ANY($1::int[]) AND "deleted_at" IS NULL ORDER BY "id" FOR NO KEY UPDATE',
    [ids],
  )) as { id: number }[];
  return new Set(rows.map((row) => row.id));
}

function normalizeRelatedIds(ids: number[], selfId?: number): number[] {
  const unique = [...new Set(ids)];
  if (selfId !== undefined && unique.includes(selfId)) {
    throw HttpError.badRequest('A product cannot be related to itself', [
      { path: 'related_product_ids', message: 'Must not contain the product itself' },
    ]);
  }
  return unique;
}

function assertAllLocked(relatedIds: number[], locked: Set<number>): void {
  if (relatedIds.some((relatedId) => !locked.has(relatedId))) {
    throw HttpError.badRequest('Some related products do not exist', [
      { path: 'related_product_ids', message: 'Must reference existing products' },
    ]);
  }
}

export async function createProduct(input: CreateProductInput): Promise<ProductDto> {
  const created = await AppDataSource.transaction(async (manager) => {
    // Related products stay locked until commit: they cannot be deleted in the meantime.
    const relatedProductIds = normalizeRelatedIds(input.related_product_ids);
    assertAllLocked(relatedProductIds, await lockProducts(manager, relatedProductIds));
    const repository = manager.getRepository(Product);
    const product = await repository.save(
      repository.create({
        title: input.title,
        description: input.description,
        price: input.price,
        rating: input.rating,
        images: input.images,
        stockQuantity: input.stock_quantity,
        category: input.category,
        discount: input.discount,
        specifications: input.specifications,
        relatedProductIds,
      }),
    );
    return toProductDto(product);
  });
  await invalidateCatalogCache();
  return created;
}

export async function updateProduct(id: number, input: UpdateProductInput): Promise<ProductDto> {
  const updated = await AppDataSource.transaction(async (manager) => {
    const relatedIds =
      input.related_product_ids !== undefined ? normalizeRelatedIds(input.related_product_ids, id) : [];
    const locked = await lockProducts(manager, [id, ...relatedIds]);
    if (!locked.has(id)) throw HttpError.notFound('Product not found');
    assertAllLocked(relatedIds, locked);

    const repository = manager.getRepository(Product);
    const product = await repository.findOneByOrFail({ id });

    if (input.title !== undefined) product.title = input.title;
    if (input.description !== undefined) product.description = input.description;
    if (input.price !== undefined) product.price = input.price;
    if (input.rating !== undefined) product.rating = input.rating;
    if (input.images !== undefined) product.images = input.images;
    if (input.stock_quantity !== undefined) product.stockQuantity = input.stock_quantity;
    if (input.category !== undefined) product.category = input.category;
    if (input.discount !== undefined) product.discount = input.discount;
    if (input.specifications !== undefined) product.specifications = input.specifications;
    if (input.related_product_ids !== undefined) product.relatedProductIds = relatedIds;

    const saved = await repository.save(product);
    if (input.specifications === undefined) return toProductDto(saved);

    // save() compares json columns ignoring key order, so a re-ordered list would be
    // skipped; write it explicitly to keep the order the admin chose.
    await repository.update(id, { specifications: input.specifications });
    return toProductDto(await repository.findOneByOrFail({ id }));
  });
  await invalidateCatalogCache();
  return updated;
}

/** Raised inside a delete transaction when a new reference appeared before the locks were taken. */
class ReferencesChangedError extends Error {}

const DELETE_ATTEMPTS = 3;

async function findReferencingIds(manager: EntityManager, id: number): Promise<number[]> {
  const rows = (await manager.query(
    'SELECT "id" FROM "products" WHERE $1 = ANY("related_product_ids") AND "deleted_at" IS NULL',
    [id],
  )) as { id: number }[];
  return rows.map((row) => row.id);
}

async function deleteProductInTransaction(manager: EntityManager, id: number): Promise<void> {
  // Lock the product together with every product that lists it as related (ascending ids).
  const locked = await lockProducts(manager, [id, ...(await findReferencingIds(manager, id))]);
  if (!locked.has(id)) throw HttpError.notFound('Product not found');

  // While the product is locked nobody can add a reference to it, so this list is final.
  // A reference committed between the first query and the lock cannot be locked now without
  // breaking the lock order: start over instead.
  const referencing = await findReferencingIds(manager, id);
  if (referencing.some((referencingId) => !locked.has(referencingId))) throw new ReferencesChangedError();

  await manager.getRepository(CartItem).delete({ productId: id });
  if (referencing.length > 0) {
    await manager.query(
      'UPDATE "products" SET "related_product_ids" = array_remove("related_product_ids", $1) WHERE "id" = ANY($2::int[])',
      [id, referencing],
    );
  }
  await manager.getRepository(Product).softDelete(id);
}

/**
 * Soft delete: the row is kept for history (deleted_at is set) and disappears from the catalog.
 * References are cleaned up in the same transaction: the product is removed from every cart
 * and from other products' related lists. Cached catalog pages are dropped afterwards.
 */
export async function deleteProduct(id: number): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await AppDataSource.transaction((manager) => deleteProductInTransaction(manager, id));
      break;
    } catch (error) {
      if (!(error instanceof ReferencesChangedError)) throw error;
      if (attempt >= DELETE_ATTEMPTS) {
        throw HttpError.conflict('The product was modified concurrently, please retry');
      }
    }
  }
  await invalidateCatalogCache();
}
