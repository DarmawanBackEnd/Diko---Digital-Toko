// Helper filter rentang tanggal untuk Transaksi & Laporan Backoffice Diko

export type DatePeriodPreset = 'today' | 'yesterday' | '7d' | 'month' | 'all' | 'custom';

export const DATE_PERIOD_OPTIONS: Array<{ value: DatePeriodPreset; label: string }> = [
  { value: 'today', label: 'Hari Ini' },
  { value: 'yesterday', label: 'Kemarin' },
  { value: '7d', label: '7 Hari' },
  { value: 'month', label: 'Bulan Ini' },
  { value: 'all', label: 'Semua' },
  { value: 'custom', label: 'Custom' },
];

export function isIsoInDatePeriod(
  iso: string,
  preset: DatePeriodPreset,
  customStart: string,
  customEnd: string
): boolean {
  if (preset === 'all') return true;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return false;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'today') {
    return target >= startOfToday && target <= endOfToday;
  }

  if (preset === 'yesterday') {
    const startYest = new Date(startOfToday);
    startYest.setDate(startYest.getDate() - 1);
    const endYest = new Date(endOfToday);
    endYest.setDate(endYest.getDate() - 1);
    return target >= startYest && target <= endYest;
  }

  if (preset === '7d') {
    const start7d = new Date(startOfToday);
    start7d.setDate(start7d.getDate() - 6);
    return target >= start7d && target <= endOfToday;
  }

  if (preset === 'month') {
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return target >= startMonth && target <= endOfToday;
  }

  // custom
  if (customStart) {
    const [sy, sm, sd] = customStart.split('-').map(Number);
    if (sy && sm && sd) {
      const startDate = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
      if (target < startDate) return false;
    }
  }
  if (customEnd) {
    const [ey, em, ed] = customEnd.split('-').map(Number);
    if (ey && em && ed) {
      const endDate = new Date(ey, em - 1, ed, 23, 59, 59, 999);
      if (target > endDate) return false;
    }
  }
  return true;
}
