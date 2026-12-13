import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1797179884049 implements MigrationInterface {
    name = 'InitialSchema1797179884049'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Trigram indexes make ILIKE '%term%' catalog search index-assisted.
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);
        await queryRunner.query(`CREATE TABLE "products" ("id" SERIAL NOT NULL, "title" character varying(200) NOT NULL, "description" text NOT NULL, "price" numeric(10,2) NOT NULL, "rating" real NOT NULL DEFAULT '0', "images" text array NOT NULL DEFAULT '{}', "stock_quantity" integer NOT NULL DEFAULT '0', "category" character varying(100) NOT NULL, "discount" smallint NOT NULL DEFAULT '0', "specifications" jsonb NOT NULL DEFAULT '{}', "related_product_ids" integer array NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_products_discount_range" CHECK ("discount" >= 0 AND "discount" <= 100), CONSTRAINT "CHK_products_stock_non_negative" CHECK ("stock_quantity" >= 0), CONSTRAINT "CHK_products_rating_range" CHECK ("rating" >= 0 AND "rating" <= 5), CONSTRAINT "CHK_products_price_positive" CHECK ("price" > 0), CONSTRAINT "PK_products" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_products_price" ON "products"  ("price") `);
        await queryRunner.query(`CREATE INDEX "IDX_products_rating" ON "products"  ("rating") `);
        await queryRunner.query(`CREATE INDEX "IDX_products_category" ON "products"  ("category") `);
        await queryRunner.query(`CREATE INDEX "IDX_products_created_at" ON "products"  ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_products_title_trgm" ON "products" USING GIN ("title" gin_trgm_ops)`);
        await queryRunner.query(`CREATE INDEX "IDX_products_description_trgm" ON "products" USING GIN ("description" gin_trgm_ops)`);
        await queryRunner.query(`CREATE TABLE "cart_items" ("id" SERIAL NOT NULL, "cart_id" integer NOT NULL, "product_id" integer NOT NULL, "quantity" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_cart_items_cart_product" UNIQUE ("cart_id", "product_id"), CONSTRAINT "CHK_cart_items_quantity_positive" CHECK ("quantity" > 0), CONSTRAINT "PK_cart_items" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_cart_items_product_id" ON "cart_items"  ("product_id") `);
        await queryRunner.query(`CREATE TABLE "promo_codes" ("id" SERIAL NOT NULL, "code" character varying(50) NOT NULL, "discount_percentage" smallint NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_promo_codes_discount_range" CHECK ("discount_percentage" > 0 AND "discount_percentage" <= 100), CONSTRAINT "PK_promo_codes" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_promo_codes_code" ON "promo_codes"  ("code") `);
        await queryRunner.query(`CREATE TYPE "public"."user_role" AS ENUM('customer', 'admin')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "email" character varying(255) NOT NULL, "password_hash" character varying(255) NOT NULL, "role" "public"."user_role" NOT NULL DEFAULT 'customer', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_users" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_users_email" ON "users"  ("email") `);
        await queryRunner.query(`CREATE TABLE "carts" ("id" SERIAL NOT NULL, "user_id" uuid NOT NULL, "promo_code_id" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_2ec1c94a977b940d85a4f498ae" UNIQUE ("user_id"), CONSTRAINT "PK_carts" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "cart_items" ADD CONSTRAINT "FK_cart_items_cart_id" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "cart_items" ADD CONSTRAINT "FK_cart_items_product_id" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "carts" ADD CONSTRAINT "FK_carts_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "carts" ADD CONSTRAINT "FK_carts_promo_code_id" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "carts" DROP CONSTRAINT "FK_carts_promo_code_id"`);
        await queryRunner.query(`ALTER TABLE "carts" DROP CONSTRAINT "FK_carts_user_id"`);
        await queryRunner.query(`ALTER TABLE "cart_items" DROP CONSTRAINT "FK_cart_items_product_id"`);
        await queryRunner.query(`ALTER TABLE "cart_items" DROP CONSTRAINT "FK_cart_items_cart_id"`);
        await queryRunner.query(`DROP TABLE "carts"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_users_email"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."user_role"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_promo_codes_code"`);
        await queryRunner.query(`DROP TABLE "promo_codes"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cart_items_product_id"`);
        await queryRunner.query(`DROP TABLE "cart_items"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_description_trgm"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_title_trgm"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_category"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_rating"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_products_price"`);
        await queryRunner.query(`DROP TABLE "products"`);
    }

}
