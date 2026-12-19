import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * jsonb re-orders object keys (shorter keys first), so technical specifications were shown
 * in a different order than entered. json stores the document as written.
 */
export class KeepSpecificationOrder1797650000000 implements MigrationInterface {
    name = 'KeepSpecificationOrder1797650000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" TYPE json USING "specifications"::json`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" SET DEFAULT '{}'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" TYPE jsonb USING "specifications"::jsonb`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "specifications" SET DEFAULT '{}'`);
    }
}
