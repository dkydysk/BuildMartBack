import { In, type EntityManager } from 'typeorm';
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

async function assertRelatedProductsExist(manager: EntityManager, ids: number[], selfId?: number): Promise<number[]> {
  const unique = [...new Set(ids)];
  if (selfId !== undefined && unique.includes(selfId)) {
    throw HttpError.badRequest('A product cannot be related to itself', [
      { path: 'related_product_ids', message: 'Must not contain the product itself' },
    ]);
  }
  if (unique.length === 0) return unique;

  // FOR SHARE: a related product cannot be deleted until this transaction commits.
  const found = await manager.getRepository(Product).find({
    select: { id: true },
    where: { id: In(unique) },
    lock: { mode: 'pessimistic_read' },
  });
  if (found.length !== unique.length) {
    throw HttpError.badRequest('Some related products do not exist', [
      { path: 'related_product_ids', message: 'Must reference existing products' },
    ]);
  }
  return unique;
}

export async function createProduct(input: CreateProductInput): Promise<ProductDto> {
  const created = await AppDataSource.transaction(async (manager) => {
    const relatedProductIds = await assertRelatedProductsExist(manager, input.related_product_ids);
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
    const repository = manager.getRepository(Product);
    const product = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!product) throw HttpError.notFound('Product not found');

    if (input.title !== undefined) product.title = input.title;
    if (input.description !== undefined) product.description = input.description;
    if (input.price !== undefined) product.price = input.price;
    if (input.rating !== undefined) product.rating = input.rating;
    if (input.images !== undefined) product.images = input.images;
    if (input.stock_quantity !== undefined) product.stockQuantity = input.stock_quantity;
    if (input.category !== undefined) product.category = input.category;
    if (input.discount !== undefined) product.discount = input.discount;
    if (input.specifications !== undefined) product.specifications = input.specifications;
    if (input.related_product_ids !== undefined) {
      product.relatedProductIds = await assertRelatedProductsExist(manager, input.related_product_ids, id);
    }

    return toProductDto(await repository.save(product));
  });
  await invalidateCatalogCache();
  return updated;
}

/**
 * Soft delete: the row is kept for history (deleted_at is set) and disappears from the catalog.
 * References are cleaned up in the same transaction: the product is removed from every cart
 * and from other products' related lists. Cached catalog pages are dropped afterwards.
 */
export async function deleteProduct(id: number): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const repository = manager.getRepository(Product);
    const product = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!product) throw HttpError.notFound('Product not found');

    await manager.getRepository(CartItem).delete({ productId: id });
    await manager.query(
      'UPDATE "products" SET "related_product_ids" = array_remove("related_product_ids", $1) WHERE $1 = ANY("related_product_ids")',
      [id],
    );
    await repository.softDelete(id);
  });
  await invalidateCatalogCache();
}
