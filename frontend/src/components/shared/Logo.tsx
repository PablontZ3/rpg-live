/** Las caras del dado: [color, trazo]. La primera es la silueta; la última, la central, es el botón de play */
const FACES = [
  ['#0f0e0c', 'M63 32L47.5 5.15L16.5 5.15L1 32L16.5 58.85L47.5 58.85Z'],
  ['#e0bb4a', 'M49.75 30.7L24.25 15.98L46.91 6.17Z'],
  ['#c9a227', 'M22 17.28L22 46.72L2.17 32Z'],
  ['#7d6418', 'M24.25 48.02L49.75 33.3L46.91 57.83Z'],
  ['#c9a227', 'M51.22 31.3L61.79 31.3L48.58 8.43Z'],
  ['#8f731b', 'M51.22 32.7L61.79 32.7L48.58 55.57Z'],
  ['#f3ead2', 'M22.99 15L17.71 5.85L44.12 5.85Z'],
  ['#e4d4ab', 'M21.78 15.7L16.5 6.55L3.3 29.42Z'],
  ['#a3831f', 'M21.78 48.3L16.5 57.45L3.3 34.58Z'],
  ['#5f4b10', 'M22.99 49L17.71 58.15L44.12 58.15Z'],
  ['#e0574a', 'M48 32L24 18.14L24 45.86Z'],
];

/**
 * El logo: un dado de 20 cuya cara central es un botón de play. Va siempre junto al
 * nombre, así que los lectores de pantalla se lo saltan. La pestaña del navegador usa
 * `app/icon.svg`, el mismo dado con menos caras para que se distinga en pequeño.
 */
export function Logo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`shrink-0 ${className}`}>
      {FACES.map(([color, path]) => <path key={path} fill={color} d={path} />)}
    </svg>
  );
}
