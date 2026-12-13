import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { CartItem } from './cart-item.entity';
import { PromoCode } from './promo-code.entity';
import { User } from './user.entity';

@Entity({ name: 'carts' })
export class Cart {
  @PrimaryGeneratedColumn({ type: 'integer', primaryKeyConstraintName: 'PK_carts' })
  id: number;

  // One cart per user: the one-to-one join column below gets a UNIQUE constraint.
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_carts_user_id' })
  user: Relation<User>;

  @Column({ name: 'promo_code_id', type: 'integer', nullable: true })
  promoCodeId: number | null;

  @ManyToOne(() => PromoCode, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'promo_code_id', foreignKeyConstraintName: 'FK_carts_promo_code_id' })
  promoCode: Relation<PromoCode> | null;

  @OneToMany(() => CartItem, (item) => item.cart)
  items: Relation<CartItem[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
