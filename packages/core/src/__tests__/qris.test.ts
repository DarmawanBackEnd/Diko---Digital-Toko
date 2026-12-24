import { describe, it, expect } from 'vitest';
import {
  computeCrc16Ccitt,
  parseQrisTlv,
  validateQrisPayload,
  buildDynamicQris,
  buildSampleStaticQris,
} from '../utils/qris';

describe('EMVCo QRIS Utilities', () => {
  it('menghitung CRC-16/CCITT-FALSE sesuai test vector standar (123456789 -> 29B1)', () => {
    expect(computeCrc16Ccitt('123456789')).toBe('29B1');
  });

  it('membangun contoh QRIS statis yang valid secara struktur dan CRC-16', () => {
    const sample = buildSampleStaticQris('Kopi Insan', 'Bandung');
    const result = validateQrisPayload(sample);

    expect(result.valid).toBe(true);
    expect(result.isStatic).toBe(true);
    expect(result.merchantName).toBe('KOPI INSAN');
    expect(result.merchantCity).toBe('BANDUNG');
    expect(result.currency).toBe('360');
    expect(result.existingAmount).toBeUndefined();
  });

  it('mengonversi QRIS statis ke QRIS dinamis dengan Tag 01=12, Tag 54=nominal, dan CRC valid', () => {
    const sample = buildSampleStaticQris('Kopi Insan', 'Jakarta');
    const dyn = buildDynamicQris(sample, 15000);

    expect(dyn.amount).toBe(15000);
    expect(dyn.merchantName).toBe('KOPI INSAN');
    expect(dyn.crc).toMatch(/^[0-9A-F]{4}$/);

    const tags = parseQrisTlv(dyn.payload);
    expect(tags).not.toBeNull();
    const tag01 = tags?.find((t) => t.tag === '01');
    const tag54 = tags?.find((t) => t.tag === '54');
    expect(tag01?.value).toBe('12');
    expect(tag54?.value).toBe('15000');

    const validation = validateQrisPayload(dyn.payload);
    expect(validation.valid).toBe(true);
    expect(validation.isStatic).toBe(false);
    expect(validation.existingAmount).toBe(15000);
  });

  it('mengganti Tag 54 lama tanpa duplikasi saat payload sudah memiliki nominal', () => {
    const sample = buildSampleStaticQris('Warung Nusantara', 'Surabaya');
    const first = buildDynamicQris(sample, 12000);
    const second = buildDynamicQris(first.payload, 45500);

    const tags = parseQrisTlv(second.payload);
    const amountTags = tags?.filter((t) => t.tag === '54') ?? [];
    expect(amountTags).toHaveLength(1);
    expect(amountTags[0]?.value).toBe('45500');

    const validation = validateQrisPayload(second.payload);
    expect(validation.valid).toBe(true);
    expect(validation.existingAmount).toBe(45500);
  });

  it('menolak payload kosong, format rusak, atau CRC yang tidak cocok', () => {
    expect(validateQrisPayload('').valid).toBe(false);
    expect(validateQrisPayload('bukan-qris').valid).toBe(false);

    const sample = buildSampleStaticQris('Toko Uji');
    const wrongCrc = sample.slice(0, -1) + (sample.endsWith('0') ? '1' : '0');
    const badRes = validateQrisPayload(wrongCrc);
    expect(badRes.valid).toBe(false);
    expect(badRes.error).toContain('CRC-16');
  });

  it('melempar error jika nominal <= 0 atau bukan angka valid', () => {
    const sample = buildSampleStaticQris('Toko Uji');
    expect(() => buildDynamicQris(sample, 0)).toThrow();
    expect(() => buildDynamicQris(sample, -5000)).toThrow();
    expect(() => buildDynamicQris(sample, Number.NaN)).toThrow();
  });
});
