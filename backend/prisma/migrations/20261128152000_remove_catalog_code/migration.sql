-- DropForeignKey
ALTER TABLE `Catalog` DROP FOREIGN KEY `Catalog_projectId_fkey`;

-- DropIndex
DROP INDEX `Catalog_projectId_code_key` ON `Catalog`;

-- AlterTable
ALTER TABLE `Catalog` DROP COLUMN `code`;

-- CreateIndex
CREATE UNIQUE INDEX `Catalog_projectId_name_type_key` ON `Catalog`(`projectId`, `name`, `type`);

-- AddForeignKey
ALTER TABLE `Catalog` ADD CONSTRAINT `Catalog_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
