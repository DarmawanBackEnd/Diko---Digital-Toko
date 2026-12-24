// Halaman login kasir Diko (Digital Toko) — Input PIN Dinamis + Onboarding Toko Baru (Otomatis Owner) + Pairing Perangkat
// Mendukung sentuhan tablet (numpad visual) dan keyboard laptop/komputer
// Menggunakan icon murni dari lucide-react (Bebas Emoticon)

import { useState, useCallback, useEffect } from 'react';
import {
  User,
  Lock,
  Delete,
  Store,
  Tablet,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  ArrowLeft,
  Coffee,
  ShoppingBag,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import {
  kasirStaffService,
  type LocalStaffMember,
  type LocalMerchantDevice,
} from '../services/staffService';

type LoginMode = 'pin' | 'register' | 'pairing';

export function LoginPage() {
  const [mode, setMode] = useState<LoginMode>('pin');
  const [device, setDevice] = useState<LocalMerchantDevice>(() =>
    kasirStaffService.getDeviceProfile()
  );
  const [staffList, setStaffList] = useState<LocalStaffMember[]>(() =>
    kasirStaffService.getActiveStaff()
  );

  // State Login PIN
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedUser, setSelectedUser] = useState<string>(() => {
    const active = kasirStaffService.getActiveStaff();
    return active[0]?.id || '';
  });

  // State Daftar Toko Baru (Otomatis Owner)
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regToko, setRegToko] = useState('');
  const [regJenis, setRegJenis] = useState<'fnb' | 'retail'>('fnb');
  const [regPin, setRegPin] = useState('');

  // State Pairing Perangkat
  const [pairCode, setPairCode] = useState(() => kasirStaffService.getDeviceProfile().kodePairing);
  const [pairDeviceName, setPairDeviceName] = useState('Kasir Depan');
  const [isPairing, setIsPairing] = useState(false);
  const [isSyncingStaff, setIsSyncingStaff] = useState(false);

  const login = useAuthStore((state) => state.login);

  const reloadLocalDirectory = useCallback(() => {
    const dev = kasirStaffService.getDeviceProfile();
    const active = kasirStaffService.getActiveStaff();
    setDevice(dev);
    setStaffList(active);
    setSelectedUser((prev) => (active.some((u) => u.id === prev) ? prev : active[0]?.id || ''));
  }, []);

  const syncStaffFromCloud = useCallback(async (showFeedback = false) => {
    setIsSyncingStaff(true);
    try {
      const res = await kasirStaffService.syncFromSupabaseAsync();
      reloadLocalDirectory();
      if (showFeedback) {
        setNotice(
          res.synced
            ? `Daftar staf diperbarui (${res.staffCount} staf aktif)`
            : 'Perangkat sedang offline — menampilkan data staf lokal.'
        );
      }
    } finally {
      setIsSyncingStaff(false);
    }
  }, [reloadLocalDirectory]);

  useEffect(() => {
    reloadLocalDirectory();
    const runPull = () => {
      void kasirStaffService.syncFromSupabaseAsync().then((res) => {
        if (res.synced) {
          reloadLocalDirectory();
        }
      });
    };
    runPull();

    window.addEventListener('focus', runPull);
    window.addEventListener('online', runPull);
    const unsubscribeRealtime = kasirStaffService.subscribeStaffRealtime(() => {
      runPull();
    });

    return () => {
      window.removeEventListener('focus', runPull);
      window.removeEventListener('online', runPull);
      unsubscribeRealtime();
    };
  }, [reloadLocalDirectory, device.merchantId]);

  const handleNumpadPress = useCallback(
    (digit: string) => {
      setError('');
      if (digit === 'clear') {
        setPin('');
        return;
      }
      if (digit === 'backspace') {
        setPin((prev) => prev.slice(0, -1));
        return;
      }
      if (pin.length >= 4) return;
      setPin((prev) => prev + digit);
    },
    [pin.length]
  );

  const handleLogin = useCallback(() => {
    if (!selectedUser) {
      setError('Pilih pengguna terlebih dahulu');
      return;
    }
    const user = staffList.find((u) => u.id === selectedUser);
    if (!user) return;

    if (pin === user.pin) {
      login({ id: user.id, nama: user.nama, peran: user.peran }, device.merchantId);
    } else {
      setError(
        `PIN salah untuk ${user.nama} (${kasirStaffService.getRoleLabel(user.peran)}) — PIN: ${user.pin}`
      );
      setPin('');
    }
  }, [selectedUser, pin, login, staffList, device.merchantId]);

  // Support input keyboard fisik saat mode PIN aktif
  useEffect(() => {
    if (mode !== 'pin') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleNumpadPress(e.key);
      } else if (e.key === 'Backspace') {
        handleNumpadPress('backspace');
      } else if (e.key === 'Escape' || e.key === 'c' || e.key === 'C') {
        handleNumpadPress('clear');
      } else if (e.key === 'Enter') {
        if (pin.length === 4) {
          handleLogin();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, handleNumpadPress, handleLogin, pin.length]);

  // Auto-submit saat 4 digit terisi
  useEffect(() => {
    if (mode === 'pin' && pin.length === 4) {
      handleLogin();
    }
  }, [mode, pin, handleLogin]);

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = kasirStaffService.registerNewStoreAsOwner({
      namaPemilik: regNama,
      email: regEmail,
      namaToko: regToko,
      jenisUsaha: regJenis,
      pinOwner: regPin,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // Langsung masuk sebagai Owner toko baru!
    login({ id: res.owner.id, nama: res.owner.nama, peran: 'owner' }, res.device.merchantId);
  };

  const handlePairingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsPairing(true);
    try {
      const res = await kasirStaffService.pairDeviceFromSupabaseAsync({
        kodePairing: pairCode,
        namaPerangkat: pairDeviceName,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      reloadLocalDirectory();
      setNotice(
        `Perangkat "${res.device.namaPerangkat}" (${res.device.kodePerangkat}) terhubung ke "${res.device.namaToko}" • ${res.staffCount} staf & ${res.productCount} menu siap offline.`
      );
      setMode('pin');
    } finally {
      setIsPairing(false);
    }
  };

  const handleResetDemo = () => {
    kasirStaffService.resetToDemoStore();
    reloadLocalDirectory();
    setPin('');
    setError('');
    setNotice('Kembali ke toko demo Diko Coffee & Eatery (3 peran).');
    setMode('pin');
  };

  // === TAMPILAN 2: DAFTAR TOKO BARU (OTOMATIS OWNER) ===
  if (mode === 'register') {
    return (
      <div className="login-page">
        <div className="login-card" style={{ maxWidth: 460, alignItems: 'stretch', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('pin');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'var(--color-latar)',
                border: '1px solid var(--color-garis)',
                borderRadius: 8,
                padding: '6px 10px',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--color-enamel-900)',
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={14} />
              <span>Kembali</span>
            </button>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--color-enamel-600)',
                background: 'var(--color-enamel-50)',
                padding: '4px 10px',
                borderRadius: 999,
                border: '1px solid var(--color-enamel-100)',
              }}
            >
              Otomatis Jadi Owner
            </span>
          </div>

          <div>
            <h1 className="login-title" style={{ fontSize: 20, fontWeight: 800, textAlign: 'left' }}>
              Daftar Toko Baru
            </h1>
            <p className="login-subtitle" style={{ textAlign: 'left', marginTop: 2 }}>
              Pendaftar pertama otomatis menjadi Owner, lalu Anda dapat menambahkan Kepala Toko &amp; Kasir di menu Staf.
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 10,
              background: 'var(--color-enamel-50)',
              border: '1px solid var(--color-enamel-100)',
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--color-enamel-900)',
            }}
          >
            <ShieldCheck size={15} color="var(--color-enamel-600)" />
            <span>Peran Default: OWNER • Kode Perangkat Awal: D1</span>
          </div>

          {error && (
            <div
              style={{
                color: 'var(--color-destructive)',
                fontSize: 12,
                fontWeight: 700,
                background: 'rgba(184, 80, 75, 0.08)',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid rgba(184, 80, 75, 0.25)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleRegisterSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div>
              <label className="form-label" htmlFor="reg-owner">Nama Pemilik (Owner)</label>
              <input
                id="reg-owner"
                type="text"
                className="form-input"
                placeholder="Contoh: Budi Santoso"
                value={regNama}
                onChange={(e) => setRegNama(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="form-label" htmlFor="reg-email">Email / No. WhatsApp</label>
              <input
                id="reg-email"
                type="text"
                className="form-input"
                placeholder="budi@dikokopi.id"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="form-label" htmlFor="reg-toko">Nama Toko / Outlet</label>
              <input
                id="reg-toko"
                type="text"
                className="form-input"
                placeholder="Contoh: Kedai Kopi Nusantara"
                value={regToko}
                onChange={(e) => setRegToko(e.target.value)}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => setRegJenis('fnb')}
                style={{
                  minHeight: 40,
                  borderRadius: 8,
                  border: regJenis === 'fnb' ? '1.5px solid var(--color-primary)' : '1px solid var(--color-garis)',
                  background: regJenis === 'fnb' ? 'var(--color-primary)' : '#FFFFFF',
                  color: regJenis === 'fnb' ? '#FFFFFF' : 'var(--color-teks-2)',
                  fontWeight: 700,
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <Coffee size={14} />
                <span>F&amp;B / Kopi</span>
              </button>
              <button
                type="button"
                onClick={() => setRegJenis('retail')}
                style={{
                  minHeight: 40,
                  borderRadius: 8,
                  border: regJenis === 'retail' ? '1.5px solid var(--color-primary)' : '1px solid var(--color-garis)',
                  background: regJenis === 'retail' ? 'var(--color-primary)' : '#FFFFFF',
                  color: regJenis === 'retail' ? '#FFFFFF' : 'var(--color-teks-2)',
                  fontWeight: 700,
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <ShoppingBag size={14} />
                <span>Retail / Toko</span>
              </button>
            </div>

            <div>
              <label className="form-label" htmlFor="reg-pin">Buat PIN Owner (4 Digit)</label>
              <input
                id="reg-pin"
                type="text"
                inputMode="numeric"
                maxLength={4}
                className="form-input"
                placeholder="5678"
                value={regPin}
                onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                style={{ fontFamily: 'var(--font-mono)', fontSize: 16, fontWeight: 800, letterSpacing: 6 }}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{
                minHeight: 46,
                width: '100%',
                background: 'var(--color-enamel-600)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                marginTop: 4,
              }}
            >
              <Store size={16} />
              <span>Buat Toko &amp; Masuk sebagai Owner</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // === TAMPILAN 3: PAIRING PERANGKAT KASIR (D1) ===
  if (mode === 'pairing') {
    return (
      <div className="login-page">
        <div className="login-card" style={{ maxWidth: 460, alignItems: 'stretch', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('pin');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'var(--color-latar)',
                border: '1px solid var(--color-garis)',
                borderRadius: 8,
                padding: '6px 10px',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--color-enamel-900)',
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={14} />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                background: 'transparent',
                border: 'none',
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--color-teks-2)',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={13} />
              <span>Reset Toko Demo</span>
            </button>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                background: 'var(--color-primary)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 10px',
              }}
            >
              <Tablet size={24} />
            </div>
            <h1 className="login-title" style={{ fontSize: 20, fontWeight: 800 }}>
              Hubungkan Perangkat Kasir
            </h1>
            <p className="login-subtitle" style={{ marginTop: 2 }}>
              Aktivasi online sekali — setelah itu kasir berjalan 100% Offline-First.
            </p>
          </div>

          {error && (
            <div
              style={{
                color: 'var(--color-destructive)',
                fontSize: 12,
                fontWeight: 700,
                background: 'rgba(184, 80, 75, 0.08)',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid rgba(184, 80, 75, 0.25)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handlePairingSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="form-label" htmlFor="pair-code">
                Kode Pairing dari Backoffice → Staf &amp; Akses PIN
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="pair-code"
                  type="text"
                  className="form-input"
                  placeholder="DKO-8492"
                  value={pairCode}
                  onChange={(e) => setPairCode(e.target.value.toUpperCase())}
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 17,
                    fontWeight: 800,
                    letterSpacing: 3,
                    textAlign: 'center',
                  }}
                  required
                />
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="pair-dev">Nama Perangkat Kasir</label>
              <input
                id="pair-dev"
                type="text"
                className="form-input"
                placeholder="Kasir Depan"
                value={pairDeviceName}
                onChange={(e) => setPairDeviceName(e.target.value)}
                required
              />
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--color-enamel-50)',
                border: '1px solid var(--color-enamel-100)',
                fontSize: 11.5,
                color: 'var(--color-enamel-900)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ fontWeight: 700 }}>Master Data yang Disinkronkan:</div>
              <div style={{ color: 'var(--color-enamel-600)' }}>• Katalog Menu, Varian &amp; Ledger Stok</div>
              <div style={{ color: 'var(--color-enamel-600)' }}>• Profil Staf Aktif &amp; Hash PIN (3 Peran)</div>
              <div style={{ color: 'var(--color-enamel-600)' }}>• Counter Struk Independen ({device.kodePerangkat}-000001)</div>
            </div>

            <button
              type="submit"
              disabled={isPairing}
              className="btn btn-primary"
              style={{
                minHeight: 46,
                width: '100%',
                background: 'var(--color-enamel-600)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: isPairing ? 0.7 : 1,
              }}
            >
              <CheckCircle2 size={16} />
              <span>{isPairing ? 'Menghubungkan & Mengunduh Data...' : 'Hubungkan & Unduh Data Toko'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // === TAMPILAN 1 (DEFAULT): LOGIN PIN KASIR OFFLINE-FIRST ===
  return (
    <div className="login-page">
      <div className="login-card">
        {/* Logo Diko */}
        <div className="login-logo" style={{ background: 'var(--color-primary)', width: 60, height: 60, fontSize: 30 }}>
          D
        </div>
        <div>
          <h1 className="login-title" style={{ fontSize: 'var(--text-xl)', fontWeight: 800 }}>
            {device.namaToko}
          </h1>
          <p className="login-subtitle" style={{ marginTop: 2 }}>
            Diko POS • {device.namaPerangkat} ({device.kodePerangkat})
          </p>
        </div>

        {notice && (
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 8,
              background: 'var(--color-enamel-50)',
              border: '1px solid var(--color-enamel-100)',
              color: 'var(--color-enamel-900)',
              fontSize: 11.5,
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={14} color="var(--color-enamel-600)" />
            <span>{notice}</span>
          </div>
        )}

        {/* Pilih user dinamis dari direktori staf aktif */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <label className="form-label" style={{ fontSize: 12, color: 'var(--color-teks-2)', fontWeight: 600, marginBottom: 0 }}>
              Pilih Pengguna ({staffList.length} Staf Aktif):
            </label>
            <button
              type="button"
              onClick={() => void syncStaffFromCloud(true)}
              disabled={isSyncingStaff}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 6,
                border: '1px solid var(--color-garis)',
                background: 'var(--color-latar)',
                color: 'var(--color-enamel-600)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                opacity: isSyncingStaff ? 0.6 : 1,
              }}
              title="Tarik daftar staf & PIN terbaru dari Backoffice"
            >
              <RefreshCw size={11} />
              <span>{isSyncingStaff ? 'Menarik...' : 'Segarkan'}</span>
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, staffList.length))}, 1fr)`,
              gap: 8,
            }}
          >
            {staffList.map((user) => {
              const isSelected = selectedUser === user.id;
              return (
                <button
                  key={user.id}
                  type="button"
                  className={`btn ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setSelectedUser(user.id);
                    setPin('');
                    setError('');
                  }}
                  style={{
                    minHeight: 52,
                    padding: '6px 8px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    borderRadius: 12,
                    background: isSelected ? 'var(--color-primary)' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : 'var(--color-teks)',
                    border: isSelected ? '1.5px solid var(--color-primary)' : '1.5px solid var(--color-garis)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    cursor: 'pointer',
                    boxShadow: isSelected ? '0 2px 8px rgba(22, 52, 58, 0.2)' : 'none',
                    transition: 'all 0.15s ease-out',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <User size={13} strokeWidth={2.2} />
                    <span>{user.nama.split(' ')[0]}</span>
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      opacity: isSelected ? 0.85 : 0.65,
                    }}
                  >
                    {kasirStaffService.getRoleLabel(user.peran)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* PIN display (4 Slot Indikator) */}
        <div className="pin-display">
          {[0, 1, 2, 3].map((i) => {
            const isFilled = pin.length > i;
            return (
              <div
                key={i}
                className={`pin-slot ${isFilled ? 'filled' : ''}`}
                aria-label={`Digit PIN ${i + 1}`}
              >
                {isFilled && <div className="pin-dot" />}
              </div>
            );
          })}
        </div>

        {/* Error message */}
        {error && (
          <div
            style={{
              color: 'var(--color-destructive)',
              fontSize: 12.5,
              fontWeight: 700,
              background: 'rgba(184, 80, 75, 0.08)',
              padding: '6px 14px',
              borderRadius: 8,
              border: '1px solid rgba(184, 80, 75, 0.2)',
              marginTop: -6,
            }}
          >
            {error}
          </div>
        )}

        {/* Numpad Tablet Touchscreen */}
        <div className="numpad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'backspace'].map((key) => (
            <button
              key={key}
              type="button"
              className={`numpad-btn ${key === 'clear' ? 'numpad-btn--danger' : key === 'backspace' ? 'numpad-btn--action' : ''}`}
              onClick={() => handleNumpadPress(key)}
              aria-label={key === 'clear' ? 'Hapus semua' : key === 'backspace' ? 'Hapus digit terakhir' : `Angka ${key}`}
            >
              {key === 'clear' ? (
                'C'
              ) : key === 'backspace' ? (
                <Delete size={22} strokeWidth={2.2} />
              ) : (
                key
              )}
            </button>
          ))}
        </div>

        {/* Petunjuk PIN Aktif */}
        <div
          style={{
            fontSize: 11.5,
            color: 'var(--color-teks-2)',
            textAlign: 'center',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--color-latar)',
            padding: '6px 14px',
            borderRadius: 20,
            border: '1px solid var(--color-garis)',
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}
        >
          <Lock size={13} />
          <span>
            PIN:{' '}
            {staffList
              .slice(0, 3)
              .map((u) => `${u.pin} ${u.nama.split(' ')[0]}`)
              .join(' • ')}
          </span>
        </div>

        {/* Aksi Onboarding & Pairing Perangkat */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            paddingTop: 4,
            borderTop: '1px solid var(--color-garis)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setMode('register');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              background: 'transparent',
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--color-enamel-600)',
              cursor: 'pointer',
              padding: '4px 6px',
            }}
          >
            <Store size={13} />
            <span>Daftar Toko Baru</span>
          </button>
          <span style={{ color: 'var(--color-garis)' }}>|</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
              setMode('pairing');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              background: 'transparent',
              border: 'none',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--color-teks-2)',
              cursor: 'pointer',
              padding: '4px 6px',
            }}
          >
            <KeyRound size={13} />
            <span>Pairing Perangkat</span>
          </button>
        </div>
      </div>
    </div>
  );
}
