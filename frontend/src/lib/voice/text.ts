/** Un trozo más largo hace esperar a la voz descargable, y a los 14 segundos Chrome corta la suya */
const MAX_PIECE = 180;

/** Lo que se lee: sin adornos que una voz deletrearía */
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, 'enlace')
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[«»“”"*_#`~|<>[\]{}\\]/g, ' ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/…/g, '...')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ([,.;:!?])/g, '$1')
    .trim();
}

/** Frase a frase, para empezar a leer cuanto antes; las cortas van juntas y las muy largas se parten por una coma o un espacio */
export function pieces(text: string): string[] {
  const sentences = speakable(text).split(/\n+/).flatMap((line) => line.match(/.+?(?:[.!?]+(?=\s|$)|$)/g) ?? []).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
  const result: string[] = [];
  for (let sentence of sentences) {
    while (sentence.length > MAX_PIECE) {
      const head = sentence.slice(0, MAX_PIECE);
      const cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': ')) + 1 || head.lastIndexOf(' ') || MAX_PIECE;
      result.push(sentence.slice(0, cut).trim());
      sentence = sentence.slice(cut).trim();
    }
    const last = result[result.length - 1];
    if (last && last.length + sentence.length < MAX_PIECE / 3) result[result.length - 1] = `${last} ${sentence}`;
    else result.push(sentence);
  }
  return result;
}
