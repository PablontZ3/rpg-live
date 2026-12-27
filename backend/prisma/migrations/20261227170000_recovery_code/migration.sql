-- Código para recuperar la contraseña sin correo: solo se guarda cifrado
ALTER TABLE "users" ADD COLUMN     "recoveryCodeHash" TEXT;
