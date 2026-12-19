import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type ValueTransformer,
} from 'typeorm';

// node-postgres returns NUMERIC as a string to avoid precision loss; prices fit in a double.
const numericTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | null) => (value === null || value === undefined ? value : Number(value)),
};

@Entity({ name: 'products' })
@Check('CHK_products_price_positive', '"price" > 0')
@Check('CHK_products_rating_range', '"rating" >= 0 AND "rating" <= 5')
@Check('CHK_products_stock_non_negative', '"stock_quantity" >= 0')
@Check('CHK_products_discount_range', '"discount" >= 0 AND "discount" <= 100')
// Trigram GIN indexes for ILIKE '%term%' search are created in the migration (pg_trgm).
@Index('IDX_products_title_trgm', { synchronize: false })
@Index('IDX_products_description_trgm', { synchronize: false })
export class Product {
  @PrimaryGeneratedColumn({ type: 'integer', primaryKeyConstraintName: 'PK_products' })
  id: number;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Index('IDX_products_price')
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: numericTransformer })
  price: number;

  @Index('IDX_products_rating')
  @Column({ type: 'real', default: 0 })
  rating: number;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  images: string[];

  @Column({ name: 'stock_quantity', type: 'integer', default: 0 })
  stockQuantity: number;

  @Index('IDX_products_category')
  @Column({ type: 'varchar', length: 100 })
  category: string;

  /** Percentage shown on the "Deals" page of the storefront. */
  @Column({ type: 'smallint', default: 0 })
  discount: number;

  // json (not jsonb) keeps the keys in the order the admin entered them.
  @Column({ type: 'json', default: () => "'{}'" })
  specifications: Record<string, string>;

  @Column({ name: 'related_product_ids', type: 'integer', array: true, default: () => "'{}'" })
  relatedProductIds: number[];

  @Index('IDX_products_created_at')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
