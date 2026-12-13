import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'promo_codes' })
@Check('CHK_promo_codes_discount_range', '"discount_percentage" > 0 AND "discount_percentage" <= 100')
export class PromoCode {
  @PrimaryGeneratedColumn({ type: 'integer', primaryKeyConstraintName: 'PK_promo_codes' })
  id: number;

  /** Stored upper-case, e.g. SAVE10. */
  @Index('UQ_promo_codes_code', { unique: true })
  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ name: 'discount_percentage', type: 'smallint' })
  discountPercentage: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
