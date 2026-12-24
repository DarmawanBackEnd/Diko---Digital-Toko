// Halaman Kelola Staf & Akses PIN (3 Peran) — Khusus Owner di Aplikasi Kasir Diko
// Memungkinkan Owner menambah Kepala Toko & Kasir, mengatur PIN unik, menonaktifkan staf,
// dan menyalin Kode Pairing perangkat untuk tablet kasir tambahan.

import { useState, useEffect, useMemo } from 'react';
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
} from 'lucide-react';
import type { PeranPengguna } from '@kasir-pintar/core';
import { AdminNavbar } from '../components/AdminNavbar';
import {
  kasirStaffService,
  type LocalStaffMember,
  type LocalMerchantDevice,
} from '../services/staffService';

const ROLE_SCOPE: Record<PeranPengguna, { title: string; allow: string[]; lock: string }> = {
  kasir: {
    title: 'Hak Akses Peran Kasir:',
    allow: [
      'Kasir POS, Buka/Tutup Shift & Cetak Struk',
      'Riwayat Transaksi & Cek / Catat Stok Masuk',
    ],
    lock: 'Terkunci: Kelola Menu, Opname, Laporan & Void',
  },
  manager: {
    title: 'Hak Akses Peran Kepala Toko:',
    allow: [
      'Semua fitur Kasir POS, Shift & Transaksi',
      'Kelola Menu/Harga, Master Gudang & Stok Opname',
    ],
    lock: 'Terkunci: Laporan Omzet/Audit, Kelola Staf & Void PIN',
  },
  owner: {
    title: 'Hak Akses Peran Owner (Pemilik):',
    allow: [
      'Akses penuh Kasir, Menu, Gudang & Laporan Audit Shift',
      'Otorisasi Void Transaksi & Kelola Staf/PIN',
    ],
    lock: 'Tidak ada batasan — kendali penuh atas toko.',
  },
};

export function StaffPage() {
  const [device, setDevice] = useState<LocalMerchantDevice>(() =>
    kasirStaffService.getDeviceProfile()
  );
  const [staffList, setStaffList] = useState<LocalStaffMember[]>(() =>
    kasirStaffService.getStaffList()
  );
  const [showPins, setShowPins] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formPeran, setFormPeran] = useState<PeranPengguna>('kasir');
  const [formPin, setFormPin] = useState('');
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');

  const loadData = () => {
    setDevice(kasirStaffService.getDeviceProfile());
    setStaffList(kasirStaffService.getStaffList());
  };

  useEffect(() => {
    loadData();
    void kasirStaffService.syncFromSupabaseAsync().then((res) => {
      if (res.synced) loadData();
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

  const pinStatus = useMemo(() => {
    if (formPin.length !== 4) return null;
    const dup = staffList.find((s) => s.aktif && s.id !== editingId && s.pin === formPin);
    return dup ? `Dipakai ${dup.nama}` : 'PIN Unik OK';
  }, [formPin, staffList, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setFormNama('');
    setFormPeran('kasir');
    setFormPin('');
    setFormError('');
  };

  const handleEdit = (stf: LocalStaffMember) => {
    setEditingId(stf.id);
    setFormNama(stf.nama);
    setFormPeran(stf.peran);
    setFormPin(stf.pin);
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (editingId) {
      const res = kasirStaffService.updateStaff(editingId, {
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
      showToast(`Profil ${res.staff.nama} diperbarui — langsung aktif di layar Login PIN.`);
      return;
    }

    const res = kasirStaffService.addStaff({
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
    showToast(
      `Staf baru ${res.staff.nama} (${kasirStaffService.getRoleLabel(res.staff.peran)}) siap login dengan PIN ${res.staff.pin}.`
    );
  };

  const handleToggleActive = (stf: LocalStaffMember) => {
    const res = kasirStaffService.updateStaff(stf.id, { aktif: !stf.aktif });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    loadData();
    showToast(
      res.staff.aktif
        ? `${res.staff.nama} diaktifkan kembali.`
        : `${res.staff.nama} dinonaktifkan (riwayat audit tetap tersimpan).`
    );
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(device.kodePairing);
      showToast(`Kode pairing ${device.kodePairing} disalin.`);
    } catch {
      showToast(`Kode pairing: ${device.kodePairing}`);
    }
  };

  const handleRegenerate = () => {
    const updated = kasirStaffService.regeneratePairingCode();
    setDevice(updated);
    showToast(`Kode pairing baru dibuat: ${updated.kodePairing}`);
  };

  const permPreview = ROLE_SCOPE[formPeran];
  const editingTarget = editingId ? staffList.find((s) => s.id === editingId) : null;

  return (
    <div className="bo-page-container">
      <AdminNavbar title="Staf & Akses PIN (3 Peran)" />

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            background: 'var(--color-enamel-900)',
            color: '#FFFFFF',
            padding: '12px 18px',
            borderRadius: 10,
            boxShadow: '0 8px 24px rgba(22, 52, 58, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 2100,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={17} color="#4ADE80" />
          <span>{toast}</span>
        </div>
      )}

      <main style={{ flex: 1, padding: '24px 32px', maxWidth: 1200, width: '100%', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.5rem',
                fontWeight: 700,
                color: 'var(--color-enamel-900)',
              }}
            >
              Kelola Staf &amp; Akses PIN (3 Peran)
            </h1>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-teks-2)', marginTop: 4 }}>
              Tambahkan Kepala Toko &amp; Kasir — profil langsung muncul di layar Login PIN perangkat ini
            </p>
          </div>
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

        {/* 3 KPI Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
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
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              {counts.owner} Owner • {counts.manager} Kepala Toko • {counts.kasir} Kasir
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Tablet size={14} color="var(--color-enamel-600)" />
              <span>Perangkat Kasir Aktif</span>
            </div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {device.namaPerangkat} ({device.kodePerangkat})
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              {device.namaToko} • Offline-First siap pakai
            </div>
          </div>

          <div className="bo-stat-card" style={{ borderColor: 'var(--color-enamel-100)' }}>
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <KeyRound size={14} color="var(--color-enamel-600)" />
              <span>Kode Pairing Perangkat</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '1.3rem',
                  fontWeight: 800,
                  letterSpacing: 2,
                  color: 'var(--color-enamel-600)',
                }}
              >
                {device.kodePairing}
              </span>
              <button
                type="button"
                className="bo-btn bo-btn-secondary"
                onClick={handleCopyCode}
                style={{ padding: '4px 10px', fontSize: 11.5 }}
              >
                <Copy size={12} />
                <span>Salin</span>
              </button>
              <button
                type="button"
                className="bo-btn bo-btn-secondary"
                onClick={handleRegenerate}
                title="Buat kode pairing baru"
                style={{ padding: '4px 8px' }}
              >
                <RefreshCw size={12} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              Gunakan untuk menghubungkan tablet kasir lain
            </div>
          </div>
        </div>

        {/* Split Table + Form */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 18,
            alignItems: 'start',
          }}
        >
          {/* Daftar Staf */}
          <div className="bo-table-wrapper" style={{ gridColumn: 'span 1' }}>
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--color-garis)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-enamel-900)' }}>
                Daftar Staf &amp; PIN Toko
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

            <div style={{ overflowX: 'auto' }}>
              <table className="bo-table">
                <thead>
                  <tr>
                    <th>Staf</th>
                    <th>Peran</th>
                    <th>PIN</th>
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
                    return (
                      <tr key={stf.id} style={{ opacity: stf.aktif ? 1 : 0.55 }}>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                            {stf.nama}
                          </div>
                          {stf.email && (
                            <div style={{ fontSize: 11, color: 'var(--color-teks-2)' }}>{stf.email}</div>
                          )}
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 9px',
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
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 999,
                              background: stf.aktif ? 'rgba(5,150,105,0.1)' : 'var(--color-latar-2)',
                              color: stf.aktif ? '#059669' : 'var(--color-teks-2)',
                            }}
                          >
                            {stf.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="bo-btn bo-btn-secondary"
                            onClick={() => handleEdit(stf)}
                            style={{ padding: '4px 8px', fontSize: 11.5, marginRight: 6 }}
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
                                padding: '4px 8px',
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
            </div>
          </div>

          {/* Form Tambah / Edit Staf */}
          <form
            onSubmit={handleSubmit}
            style={{
              background: 'var(--color-kertas)',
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
              <div style={{ fontSize: 11.5, color: 'var(--color-teks-2)', marginTop: 2 }}>
                Cukup isi nama, peran &amp; PIN 4 digit — tanpa perlu membuat email.
              </div>
            </div>

            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {formError && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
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

              <div>
                <label className="form-label" htmlFor="ksr-stf-name">
                  Nama Panggilan Staf
                </label>
                <input
                  id="ksr-stf-name"
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Sari"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="form-label">Pilih Peran (3 Level Akses)</label>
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
                          minHeight: 38,
                          borderRadius: 8,
                          border: active
                            ? '1.5px solid var(--color-enamel-900)'
                            : '1px solid var(--color-garis)',
                          background: active ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                          color: active ? '#FFFFFF' : 'var(--color-enamel-900)',
                          fontSize: 12,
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

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--color-latar)',
                  border: '1px solid var(--color-garis)',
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
                <div style={{ color: 'var(--color-teks-2)' }}>• {permPreview.lock}</div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 4,
                  }}
                >
                  <label className="form-label" htmlFor="ksr-stf-pin" style={{ marginBottom: 0 }}>
                    PIN Kasir (4 Digit Unik)
                  </label>
                  {pinStatus && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          pinStatus === 'PIN Unik OK' ? '#059669' : 'var(--color-status-gagal)',
                      }}
                    >
                      {pinStatus}
                    </span>
                  )}
                </div>
                <input
                  id="ksr-stf-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className="form-input"
                  placeholder="4321"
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
                  style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                >
                  {editingId
                    ? 'Simpan Perubahan'
                    : `Simpan & Aktifkan di ${device.kodePerangkat}`}
                </button>
              </div>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
