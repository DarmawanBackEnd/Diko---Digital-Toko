// Utilitas generator kode SKU otomatis berdasarkan Kategori & Nama Menu

function extractWords(text: string): string[] {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Menghasilkan kode SKU unik berformat {KAT}-{PRD}-{NN}, contoh: MIN-KSA-01.
 * Mengambil 3 huruf awal kategori, 3 huruf singkatan nama menu, serta nomor urut bebas bentrok.
 */
export function generateAutoSku(
  productName: string,
  categoryName?: string | null,
  existingSkus: ReadonlyArray<string | null | undefined> = []
): string {
  const catJoined = extractWords(categoryName || '').join('');
  const catCode = catJoined ? catJoined.slice(0, 3).padEnd(3, 'X') : 'MNU';

  const words = extractWords(productName);
  const firstWord = words[0] ?? '';
  const secondWord = words[1] ?? '';

  let prodCode = 'PRD';
  if (words.length === 1 && firstWord) {
    prodCode = firstWord.slice(0, 3).padEnd(3, 'X');
  } else if (words.length === 2 && firstWord && secondWord) {
    prodCode =
      firstWord.length === 1
        ? (firstWord + secondWord.slice(0, 2)).padEnd(3, 'X')
        : firstWord.slice(0, 2) + secondWord.slice(0, 1);
  } else if (words.length >= 3) {
    prodCode = words
      .slice(0, 3)
      .map((w) => w.charAt(0))
      .join('');
  }

  const used = new Set(
    existingSkus
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim().toUpperCase())
  );

  let counter = 1;
  while (counter < 1000) {
    const candidate = `${catCode}-${prodCode}-${String(counter).padStart(2, '0')}`;
    if (!used.has(candidate)) {
      return candidate;
    }
    counter += 1;
  }

  return `${catCode}-${prodCode}-${Date.now().toString().slice(-3)}`;
}
