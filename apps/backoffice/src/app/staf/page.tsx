'use client';

// Halaman Kelola Staf & Akses PIN (3 Peran) Backoffice Diko
// Owner menambahkan Kepala Toko & Kasir, mengelola PIN unik, menonaktifkan staf tanpa menghapus riwayat,
// serta membagikan Kode Pairing untuk mengaktifkan tablet kasir (D1).

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  UserPlus,
  KeyRound,
  Tablet,
  Copy,
  RefreshCw,
  CheckCircle2,
  Eye,
  EyeOff,
  Edit2,
  Power,
  AlertCircle,
  Store,
} from 'lucide-react';
import type { PeranPengguna } from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import {
  backofficeStaffService,
  type StaffMember,
  type MerchantProfile,
} from '../../services/staffService';

const ROLE_PERMISSIONS_PREVIEW: Record<PeranPengguna, { title: string; allow: string[]; lock: string }> = {
  kasir: {
    title: 'Hak Akses Peran Kasir:',
    allow: [
      'Kasir POS, Buka/Tutup Shift & Cetak Struk',
      'Riwayat Transaksi & Cek / Restock Barang Masuk',
    ],
    lock: 'Terkunci: Edit Menu, Stok Opname, Laporan Omzet & Void',
  },
  manager: {
    title: 'Hak Akses Peran Kepala Toko:',
    allow: [
      'Semua fitur Kasir POS, Shift & Transaksi',
      'Kelola Menu/Varian, Master Gudang & Stok Opname',
    ],
    lock: 'Terkunci: Laporan Omzet/Audit Shift, Kelola Staf & Void PIN',
  },
  owner: {
    title: 'Hak Akses Peran Owner (Pemilik):',
    allow: [
      'Akses penuh Kasir, Menu, Gudang & Laporan Audit Shift',
      'Otorisasi Void Transaksi & Kelola Akun Staf/PIN',
    ],
    lock: 'Tidak ada batasan — kendali penuh atas toko.',
  },
};

export default function StafPage() {
  const [merchant, setMerchant] = useState<MerchantProfile | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [showPins, setShowPins] = useState(false);

  // Form tambah / edit staf
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formPeran, setFormPeran] = useState<PeranPengguna>('kasir');
  const [formPin, setFormPin] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');

  const loadData = () => {
    setMerchant(backofficeStaffService.getMerchant());
    setStaffList(backofficeStaffService.getStaffList());
  };

  useEffect(() => {
    loadData();
    void backofficeStaffService.fetchFromSupabaseAsync().then((res) => {
      if (res.connected) {
        setMerchant(res.merchant);
        setStaffList(res.staff);
      }
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const counts = useMemo(() => {
    const active = staffList.filter((s) => s.aktif);
    return {
      totalActive: active.length,
      owner: active.filter((s) => s.peran === 'owner').length,
      manager: active.filter((s) => s.peran === 'manager').length,
      kasir: active.filter((s) => s.peran === 'kasir').length,
    };
  }, [staffList]);

  const pinDuplicateCheck = useMemo(() => {
    if (formPin.length !== 4) return null;
    const dup = staffList.find((s) => s.aktif && s.id !== editingId && s.pin === formPin);
    return dup ? `Dipakai ${dup.nama}` : 'PIN Unik OK';
  }, [formPin, staffList, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setFormNama('');
    setFormPeran('kasir');
    setFormPin('');
    setFormEmail('');
    setFormError('');
  };

  const handleStartEdit = (stf: StaffMember) => {
    setEditingId(stf.id);
    setFormNama(stf.nama);
    setFormPeran(stf.peran);
    setFormPin(stf.pin);
    setFormEmail(stf.email || '');
    setFormError('');
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (editingId) {
      const res = backofficeStaffService.updateStaff(editingId, {
        nama: formNama,
        peran: formPeran,
        pin: formPin,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      loadData();
      resetForm();
      const cloud = await backofficeStaffService.syncStaffToSupabaseAsync(res.staff);
      showToast(
        cloud.error
          ? `Tersimpan lokal, gagal sync ke Supabase: ${cloud.error}`
          : `Profil ${res.staff.nama} diperbarui & tersinkron ke perangkat kasir.`
      );
      return;
    }

    const res = backofficeStaffService.addStaff({
      nama: formNama,
      peran: formPeran,
      pin: formPin,
      email: formEmail,
    });

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    loadData();
    resetForm();
    const cloud = await backofficeStaffService.syncStaffToSupabaseAsync(res.staff);
    showToast(
      cloud.error
        ? `Staf tersimpan lokal, gagal sync ke Supabase: ${cloud.error}`
        : `Staf baru ${res.staff.nama} (${backofficeStaffService.getRoleLabel(res.staff.peran)}) ditambahkan & tersinkron ke Supabase.`
    );
  };

  const handleToggleActive = async (stf: StaffMember) => {
    const res = backofficeStaffService.updateStaff(stf.id, { aktif: !stf.aktif });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    loadData();
    const cloud = await backofficeStaffService.syncStaffToSupabaseAsync(res.staff);
    if (cloud.error) {
      showToast(`Status lokal berubah, gagal sync: ${cloud.error}`);
      return;
    }
    showToast(
      res.staff.aktif
        ? `${res.staff.nama} diaktifkan kembali pada layar PIN kasir.`
        : `${res.staff.nama} dinonaktifkan (riwayat transaksi & shift tetap aman).`
    );
  };

  const handleCopyPairingCode = async () => {
    if (!merchant) return;
    try {
      await navigator.clipboard.writeText(merchant.kode_pairing);
      showToast(`Kode pairing ${merchant.kode_pairing} berhasil disalin.`);
    } catch {
      showToast(`Kode pairing perangkat: ${merchant.kode_pairing}`);
    }
  };

  const handleRegenerateCode = async () => {
    const updated = backofficeStaffService.regeneratePairingCode();
    setMerchant(updated);
    const cloud = await backofficeStaffService.syncPairingCodeToSupabaseAsync(updated.kode_pairing);
    showToast(
      cloud.error
        ? `Kode baru ${updated.kode_pairing} tersimpan lokal, gagal sync: ${cloud.error}`
        : `Kode pairing baru diterbitkan & tersinkron: ${updated.kode_pairing}`
    );
  };

  const permPreview = ROLE_PERMISSIONS_PREVIEW[formPeran];
  const editingTarget = editingId ? staffList.find((s) => s.id === editingId) : null;

  return (
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header" style={{ justifyContent: 'space-between' }}>
          <h1 className="bo-header-title">Staf &amp; Akses PIN (3 Peran)</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link
              href="/daftar"
              className="bo-btn bo-btn-secondary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Store size={14} />
              <span>Simulasi Daftar Toko Baru</span>
            </Link>
            <button
              type="button"
              className="bo-btn bo-btn-primary"
              onClick={resetForm}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <UserPlus size={15} />
              <span>Tambah Staf Baru</span>
            </button>
          </div>
        </header>

        <div className="bo-content">
          {toast && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--color-enamel-50)',
                border: '1px solid var(--color-enamel-100)',
                color: 'var(--color-enamel-900)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={16} color="var(--color-enamel-600)" />
              <span>{toast}</span>
            </div>
          )}

          {/* 3 KPI Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 16,
              marginBottom: 20,
            }}
          >
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Users size={14} color="var(--color-enamel-600)" />
                <span>Total Staf Aktif</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {counts.totalActive} Staf
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                {counts.owner} Owner • {counts.manager} Kepala Toko • {counts.kasir} Kasir
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tablet size={14} color="var(--color-enamel-600)" />
                <span>Perangkat Kasir Terhubung</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                1 Tablet ({merchant?.kode_perangkat || 'D1'})
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                {merchant?.nama_toko || 'Diko Coffee & Eatery'} • Sync PIN 1 arah aktif
              </div>
            </div>

            <div className="bo-stat-card" style={{ borderColor: 'var(--color-enamel-100)' }}>
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <KeyRound size={14} color="var(--color-enamel-600)" />
                <span>Kode Pairing Perangkat Baru</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    letterSpacing: 2,
                    color: 'var(--color-enamel-600)',
                  }}
                >
                  {merchant?.kode_pairing || 'DKO-8492'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyPairingCode}
                  className="bo-btn bo-btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                >
                  <Copy size={12} />
                  <span>Salin</span>
                </button>
                <button
                  type="button"
                  onClick={handleRegenerateCode}
                  className="bo-btn bo-btn-secondary"
                  title="Buat kode pairing baru"
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                >
                  <RefreshCw size={12} />
                </button>
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                Masukkan di layar aktivasi tablet kasir
              </div>
            </div>
          </div>

          {/* Split Area: Tabel Staf Kiri + Form Tambah/Edit Kanan */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.65fr) minmax(300px, 1fr)',
              gap: 18,
              alignItems: 'start',
            }}
          >
            {/* Daftar Staf */}
            <div className="bo-table-wrapper">
              <div
                style={{
                  padding: '12px 16px',
                  borderBottom: '1px solid var(--color-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-enamel-900)' }}>
                  Daftar Akun &amp; PIN Kasir
                </span>
                <button
                  type="button"
                  className="bo-btn bo-btn-secondary"
                  onClick={() => setShowPins((prev) => !prev)}
                  style={{ padding: '5px 10px', fontSize: 12 }}
                >
                  {showPins ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{showPins ? 'Sembunyikan PIN' : 'Tampilkan PIN'}</span>
                </button>
              </div>

              <table className="bo-table">
                <thead>
                  <tr>
                    <th>Staf &amp; Akses</th>
                    <th>Peran</th>
                    <th>PIN Kasir</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((stf) => {
                    const roleStyle =
                      stf.peran === 'owner'
                        ? { bg: 'var(--color-enamel-900)', color: '#FFFFFF', label: 'OWNER' }
                        : stf.peran === 'manager'
                        ? { bg: 'var(--color-enamel-600)', color: '#FFFFFF', label: 'KEPALA TOKO' }
                        : { bg: 'var(--color-latar-2)', color: 'var(--color-enamel-900)', label: 'KASIR' };

                    const scopeText =
                      stf.peran === 'owner'
                        ? stf.email || 'Akses Penuh & Otorisasi Void'
                        : stf.peran === 'manager'
                        ? 'Menu, Gudang, Opname & Kasir'
                        : 'Kasir POS, Shift & Restock Masuk';

                    return (
                      <tr key={stf.id} style={{ opacity: stf.aktif ? 1 : 0.55 }}>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                            {stf.nama}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)' }}>
                            {scopeText}
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 10.5,
                              fontWeight: 700,
                              background: roleStyle.bg,
                              color: roleStyle.color,
                            }}
                          >
                            {roleStyle.label}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                          {showPins ? stf.pin : '••••'}
                          {stf.peran === 'owner' && (
                            <span
                              style={{
                                marginLeft: 6,
                                fontSize: 10.5,
                                fontWeight: 600,
                                color: 'var(--color-muted-foreground)',
                              }}
                            >
                              (Void)
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`bo-badge ${
                              stf.aktif ? 'bo-badge--success' : 'bo-badge--neutral'
                            }`}
                          >
                            {stf.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="bo-btn bo-btn-secondary"
                            onClick={() => handleStartEdit(stf)}
                            style={{ padding: '4px 9px', fontSize: 11.5, marginRight: 6 }}
                          >
                            <Edit2 size={12} />
                            <span>Edit</span>
                          </button>
                          {!stf.isPrimaryOwner && (
                            <button
                              type="button"
                              className="bo-btn bo-btn-secondary"
                              onClick={() => handleToggleActive(stf)}
                              style={{
                                padding: '4px 9px',
                                fontSize: 11.5,
                                color: stf.aktif
                                  ? 'var(--color-status-gagal)'
                                  : 'var(--color-enamel-600)',
                              }}
                            >
                              <Power size={12} />
                              <span>{stf.aktif ? 'Nonaktif' : 'Aktifkan'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div
                style={{
                  padding: '12px 16px',
                  background: 'var(--color-latar)',
                  borderTop: '1px solid var(--color-border)',
                  fontSize: 11.5,
                  color: 'var(--color-muted-foreground)',
                }}
              >
                Catatan: Staf yang dinonaktifkan otomatis hilang dari layar PIN Kasir saat sinkronisasi,
                namun riwayat transaksi &amp; audit shift lamanya tetap tersimpan utuh.
              </div>
            </div>

            {/* Form Tambah / Edit Staf */}
            <form
              onSubmit={handleSaveStaff}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--color-enamel-400)',
                borderRadius: 12,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '14px 16px',
                  background: 'var(--color-enamel-50)',
                  borderBottom: '1px solid var(--color-enamel-100)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-enamel-900)' }}>
                  {editingId ? `Edit Staf: ${editingTarget?.nama || ''}` : 'Tambah Staf & PIN Baru'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                  Staf langsung muncul di layar PIN tablet kasir tanpa perlu akun email.
                </div>
              </div>

              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {formError && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(184, 80, 75, 0.1)',
                      color: 'var(--color-status-gagal)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <AlertCircle size={14} />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
                  <label className="bo-form-label" htmlFor="stf-name">
                    Nama Panggilan Staf
                  </label>
                  <input
                    id="stf-name"
                    type="text"
                    className="bo-form-input"
                    placeholder="Contoh: Sari Wulandari"
                    value={formNama}
                    onChange={(e) => setFormNama(e.target.value)}
                    required
                  />
                </div>

                <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
                  <label className="bo-form-label">Pilih Peran (3 Level Akses)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {(['kasir', 'manager', 'owner'] as PeranPengguna[]).map((role) => {
                      const active = formPeran === role;
                      const disabled = Boolean(editingTarget?.isPrimaryOwner && role !== 'owner');
                      return (
                        <button
                          key={role}
                          type="button"
                          disabled={disabled}
                          onClick={() => setFormPeran(role)}
                          style={{
                            height: 36,
                            borderRadius: 8,
                            border: active
                              ? '1.5px solid var(--color-enamel-900)'
                              : '1px solid var(--color-border)',
                            background: active ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                            color: active ? '#FFFFFF' : 'var(--color-enamel-900)',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: disabled ? 'not-allowed' : 'pointer',
                            opacity: disabled ? 0.5 : 1,
                          }}
                        >
                          {role === 'kasir' ? 'Kasir' : role === 'manager' ? 'Kepala Toko' : 'Owner'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preview Hak Akses */}
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--color-latar)',
                    border: '1px solid var(--color-border)',
                    fontSize: 11.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    {permPreview.title}
                  </div>
                  {permPreview.allow.map((line) => (
                    <div key={line} style={{ color: 'var(--color-enamel-600)' }}>
                      • {line}
                    </div>
                  ))}
                  <div style={{ color: 'var(--color-muted-foreground)' }}>• {permPreview.lock}</div>
                </div>

                <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <label className="bo-form-label" htmlFor="stf-pin">
                      PIN Kasir (4 Digit Unik)
                    </label>
                    {pinDuplicateCheck && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color:
                            pinDuplicateCheck === 'PIN Unik OK'
                              ? '#059669'
                              : 'var(--color-status-gagal)',
                        }}
                      >
                        {pinDuplicateCheck}
                      </span>
                    )}
                  </div>
                  <input
                    id="stf-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="bo-form-input"
                    placeholder="Contoh: 4321"
                    value={formPin}
                    onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, letterSpacing: 4 }}
                    required
                  />
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  {editingId && (
                    <button
                      type="button"
                      className="bo-btn bo-btn-secondary"
                      onClick={resetForm}
                      style={{ flex: 0.6, justifyContent: 'center' }}
                    >
                      Batal
                    </button>
                  )}
                  <button
                    type="submit"
                    className="bo-btn bo-btn-primary"
                    style={{ flex: 1, height: 42, justifyContent: 'center' }}
                  >
                    {editingId
                      ? 'Simpan Perubahan'
                      : `Simpan & Sync ke Tablet ${merchant?.kode_perangkat || 'D1'}`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
