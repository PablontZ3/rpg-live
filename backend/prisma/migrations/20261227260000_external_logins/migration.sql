-- Entrar con Google, Discord...: esas cuentas pueden no tener contraseña ni correo
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "passwordHash" DROP NOT NULL;

CREATE TABLE "external_logins" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_logins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "external_logins_provider_providerId_key" ON "external_logins"("provider", "providerId");
CREATE UNIQUE INDEX "external_logins_userId_provider_key" ON "external_logins"("userId", "provider");

ALTER TABLE "external_logins" ADD CONSTRAINT "external_logins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
