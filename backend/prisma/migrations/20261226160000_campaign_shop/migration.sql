-- Tienda que el máster tiene abierta para el grupo (id de content/shops.json; null = ninguna)
ALTER TABLE "campaigns" ADD COLUMN     "openShopId" TEXT;
