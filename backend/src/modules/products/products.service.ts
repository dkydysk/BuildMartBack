import { AppDataSource } from '../../database/data-source';
import { Product } from '../../entities/product.entity';
import { HttpError } from '../../utils/http-error';
import { type ProductDto, toProductDto } from './products.mapper';
import type { ListProductsQuery } from './products.schemas';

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
