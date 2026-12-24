-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "colorName" TEXT,
ADD COLUMN     "variantGroupId" TEXT;

-- CreateIndex
CREATE INDEX "Product_variantGroupId_idx" ON "Product"("variantGroupId");
