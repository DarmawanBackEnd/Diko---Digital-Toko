// Unit tests untuk generator SKU otomatis Diko

import { describe, it, expect } from 'vitest';
import { generateAutoSku } from '../utils/sku';

describe('generateAutoSku', () => {
  it('membuat SKU 1 kata dengan prefix kategori', () => {
    expect(generateAutoSku('Espresso', 'Kopi')).toBe('KOP-ESP-01');
  });

  it('membuat SKU 2 kata dengan singkatan rapi', () => {
    expect(generateAutoSku('Kopi Insan', 'Minuman')).toBe('MIN-KOI-01');
    expect(generateAutoSku('Es Teh', 'Minuman')).toBe('MIN-EST-01');
  });

  it('membuat SKU 3+ kata dari inisial 3 kata pertama', () => {
    expect(generateAutoSku('Kopi Susu Aren', 'Minuman')).toBe('MIN-KSA-01');
    expect(generateAutoSku('Nasi Goreng Diko Spesial', 'Makanan')).toBe('MAK-NGD-01');
  });

  it('menaikkan counter jika SKU sudah digunakan (case-insensitive)', () => {
    const existing = ['min-ksa-01', 'MIN-KSA-02'];
    expect(generateAutoSku('Kopi Susu Aren', 'Minuman', existing)).toBe('MIN-KSA-03');
  });

  it('menggunakan fallback MNU dan PRD jika kategori atau nama kosong', () => {
    expect(generateAutoSku('', '')).toBe('MNU-PRD-01');
    expect(generateAutoSku('Americano', null)).toBe('MNU-AME-01');
  });
});
