import Link from 'next/link';

export const metadata = { title: 'Página no encontrada · RPG Live' };

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="panel p-8 max-w-md text-center space-y-4">
        <h1 className="text-2xl text-gold-500">Aquí no hay nada</h1>
        <p className="text-parchment-300">Esta dirección no existe. Si te la han pasado, comprueba que esté entera.</p>
        <Link href="/lobby" className="btn-primary inline-block">Ir al lobby</Link>
      </div>
    </main>
  );
}
