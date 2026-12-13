import type { Product } from '../../entities/product.entity';

export interface ProductDto {
  id: number;
  title: string;
  description: string;
  price: number;
  rating: number;
  images: string[];
  stock_quantity: number;
  category: string;
  discount: number;
  specifications: Record<string, string>;
  related_product_ids: number[];
  created_at: string;
  updated_at: string;
}

export function toProductDto(product: Product): ProductDto {
  return {
    id: product.id,
    title: product.title,
    description: product.description,
    price: product.price,
    rating: product.rating,
    images: product.images,
    stock_quantity: product.stockQuantity,
    category: product.category,
    discount: product.discount,
    specifications: product.specifications,
    related_product_ids: product.relatedProductIds,
    created_at: product.createdAt.toISOString(),
    updated_at: product.updatedAt.toISOString(),
  };
}
