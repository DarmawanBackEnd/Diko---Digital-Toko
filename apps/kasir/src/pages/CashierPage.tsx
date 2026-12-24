// Halaman utama kasir Diko (Digital Toko) — Responsif Mobile, Tablet & Laptop
// Menggunakan icon murni dari lucide-react (Bebas Emoticon/Emoji)

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Coffee,
  CupSoda,
  UtensilsCrossed,
  Cookie,
  Search,
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Clock,
  User,
  Users,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  Package,
  Receipt,
  BarChart3,
  WifiOff,
  PauseCircle,
  PlayCircle,
  Pencil,
  Lock,
  RefreshCw,
  Printer,
} from 'lucide-react';
import { formatRupiah, type ItemKeranjang } from '@kasir-pintar/core';
import { useAuthStore, getRolePermissions } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';
import { useShiftStore } from '../stores/shiftStore';
import { PaymentModal } from '../components/PaymentModal';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { VariantModal, type ProductItem } from '../components/VariantModal';
import { ShiftModal } from '../components/ShiftModal';
import { OutboxDrawer } from '../components/OutboxDrawer';
import { catalogService } from '../services/catalogService';
import { transactionService } from '../services/transactionService';
import { warehouseService } from '../services/warehouseService';
import { kasirStaffService } from '../services/staffService';

export function CashierPage() {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentTime, setCurrentTime] = useState('');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);

  // Dynamic Categories & Products dari catalogService
  const [categoriesList, setCategoriesList] = useState(() => {
    return [
      { id: 'all', nama: 'Semua Menu' },
      ...catalogService.getCategories().map((c) => ({ id: c.id, nama: c.nama })),
    ];
  });

  const [productsList, setProductsList] = useState<ProductItem[]>(() => {
    return catalogService.getProducts().map((p) => ({
      id: p.id,
      kategori_id: p.kategori_id || '',
      nama: p.nama,
      sku: p.sku,
      harga: p.harga,
      lacak_stok: p.lacak_stok,
      variants: p.variants,
    }));
  });

  const [stockMap, setStockMap] = useState<Record<string, number>>(() =>
    warehouseService.getStokMap()
  );

  // Reload katalog & peta stok live saat halaman kasir aktif / difokuskan
  const refreshCatalog = useCallback(() => {
    setCategoriesList([
      { id: 'all', nama: 'Semua Menu' },
      ...catalogService.getCategories().map((c) => ({ id: c.id, nama: c.nama })),
    ]);
    setProductsList(
      catalogService.getProducts().map((p) => ({
        id: p.id,
        kategori_id: p.kategori_id || '',
        nama: p.nama,
        sku: p.sku,
        harga: p.harga,
        lacak_stok: p.lacak_stok,
        variants: p.variants,
      }))
    );
    setStockMap(warehouseService.getStokMap());
  }, []);

  useEffect(() => {
    refreshCatalog();
    window.addEventListener('focus', refreshCatalog);
    return () => window.removeEventListener('focus', refreshCatalog);
  }, [refreshCatalog]);

  // Modals state
  const [showPayment, setShowPayment] = useState(false);
  const [showShift, setShowShift] = useState(false);
  const [showOutbox, setShowOutbox] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [editingCartItem, setEditingCartItem] = useState<ItemKeranjang | null>(null);
  const [itemNoteDraft, setItemNoteDraft] = useState('');
  const [itemDiskonDraft, setItemDiskonDraft] = useState('0');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [selectedProductForVariant, setSelectedProductForVariant] = useState<ProductItem | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const showQuickToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const perms = getRolePermissions(currentUser?.peran);

  const isShiftOpen = useShiftStore((state) => state.isShiftOpen);
  const syncStatus = useShiftStore((state) => state.syncStatus);
  const pendingOutboxCount = useShiftStore((state) => state.pendingOutboxCount);
  const isOfflineMode = useShiftStore((state) => state.isOfflineMode);
  const refreshSyncStatus = useShiftStore((state) => state.refreshSyncStatus);

  // Deteksi perubahan jaringan nyata & auto-flush outbox + tarik katalog & stok 1-arah (non-blocking)
  useEffect(() => {
    refreshSyncStatus();

    const flushPendingOutbox = () => {
      if (!transactionService.isOfflineMode() && transactionService.getPendingOutbox().length > 0) {
        void transactionService.flushOutboxAsync().then(() => {
          refreshSyncStatus();
        });
      }
    };

    const syncMasterData = (force = false) => {
      if (transactionService.isOfflineMode()) return;
      void catalogService.syncFromSupabaseAsync(undefined, force).then((r) => {
        if (r.synced) refreshCatalog();
      });
      void warehouseService.syncFromSupabaseAsync(undefined, force).then((r) => {
        if (r.synced) setStockMap(warehouseService.getStokMap());
      });
      void kasirStaffService.syncFromSupabaseAsync({ includeQrisImage: false, force });
    };

    // Sinkronisasi awal saat membuka layar kasir
    flushPendingOutbox();
    syncMasterData(false);

    // Hemat bandwidth >95%: Outbox dicek tiap 20s (0 request bila tidak ada antrean),
    // master data cukup 5 menit sekali / saat tab aktif / saat kembali online.
    const outboxInterval = setInterval(flushPendingOutbox, 20_000);
    const masterInterval = setInterval(() => syncMasterData(false), 300_000);

    const handleOnline = () => {
      flushPendingOutbox();
      syncMasterData(true);
      refreshSyncStatus();
    };
    const handleOffline = () => {
      refreshSyncStatus();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        flushPendingOutbox();
        syncMasterData(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsubscribeStock = warehouseService.subscribeStockRealtime(() => {
      void warehouseService.syncFromSupabaseAsync(undefined, true).then((r) => {
        if (r.synced) setStockMap(warehouseService.getStokMap());
      });
    });

    return () => {
      clearInterval(outboxInterval);
      clearInterval(masterInterval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeStock();
    };
  }, [refreshSyncStatus, refreshCatalog]);

  const items = useCartStore((state) => state.items);
  const diskonTransaksi = useCartStore((state) => state.diskonTransaksi);
  const heldOrders = useCartStore((state) => state.heldOrders);
  const addItem = useCartStore((state) => state.addItem);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQty = useCartStore((state) => state.updateQty);
  const updateItemDiskon = useCartStore((state) => state.updateItemDiskon);
  const updateItemNote = useCartStore((state) => state.updateItemNote);
  const holdCurrentOrder = useCartStore((state) => state.holdCurrentOrder);
  const resumeHeldOrder = useCartStore((state) => state.resumeHeldOrder);
  const deleteHeldOrder = useCartStore((state) => state.deleteHeldOrder);
  const clearCart = useCartStore((state) => state.clearCart);
  const getSubtotal = useCartStore((state) => state.getSubtotal);
  const getTotal = useCartStore((state) => state.getTotal);
  const getItemCount = useCartStore((state) => state.getItemCount);

  // Update jam digital
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Keyboard Shortcuts untuk Laptop / Komputer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

      if (e.key === '/' || e.key === 'F2') {
        if (!isInput) {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      } else if (e.key === 'Escape') {
        if (searchQuery) {
          setSearchQuery('');
        }
      } else if (
        e.code === 'Space' &&
        !isInput &&
        items.length > 0 &&
        !showPayment &&
        !showShift &&
        !showOutbox &&
        !showHeldModal &&
        !editingCartItem &&
        !selectedProductForVariant &&
        !receiptData
      ) {
        e.preventDefault();
        if (!isShiftOpen) {
          setShowShift(true);
        } else {
          setShowPayment(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    searchQuery,
    items.length,
    isShiftOpen,
    showPayment,
    showShift,
    showOutbox,
    showHeldModal,
    editingCartItem,
    selectedProductForVariant,
    receiptData,
  ]);

  // Tutup menu profil saat klik di luar atau tekan Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowProfileMenu(false);
      }
    };

    if (showProfileMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showProfileMenu]);

  // Filter produk (mendukung nama produk dan SKU / barcode)
  const filteredProducts = useMemo(() => {
    let list = productsList;
    if (activeCategory !== 'all') {
      list = list.filter((p) => p.kategori_id === activeCategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.nama.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }
    return list;
  }, [productsList, activeCategory, searchQuery]);

  // Dapatkan icon kategori untuk produk
  const getProductCategoryIcon = useCallback((catId: string) => {
    switch (catId) {
      case 'cat-1':
        return <Coffee size={14} />;
      case 'cat-2':
        return <CupSoda size={14} />;
      case 'cat-3':
        return <UtensilsCrossed size={14} />;
      case 'cat-4':
        return <Cookie size={14} />;
      default:
        return <LayoutGrid size={14} />;
    }
  }, []);

  // Handle klik produk
  const handleProductClick = useCallback(
    (product: ProductItem) => {
      if (product.variants && product.variants.length > 0) {
        setSelectedProductForVariant(product);
      } else {
        addItem({
          produk_id: product.id,
          varian_id: null,
          nama_produk: product.nama,
          harga_satuan: product.harga,
        });
      }
    },
    [addItem]
  );

  const handlePaymentSuccess = (receipt: ReceiptData) => {
    setShowPayment(false);
    setIsMobileCartOpen(false);
    setStockMap(warehouseService.getStokMap());
    setReceiptData(receipt);
  };

  const handleOpenEditCartItem = (item: ItemKeranjang) => {
    setEditingCartItem(item);
    setItemNoteDraft(item.catatan || '');
    setItemDiskonDraft(String(item.diskon || 0));
  };

  const handleSaveEditCartItem = () => {
    if (!editingCartItem) return;
    const diskonVal = Math.max(0, parseInt(itemDiskonDraft, 10) || 0);
    updateItemNote(editingCartItem.produk_id, editingCartItem.varian_id, itemNoteDraft);
    updateItemDiskon(editingCartItem.produk_id, editingCartItem.varian_id, diskonVal);
    setEditingCartItem(null);
    showQuickToast('Catatan & diskon item diperbarui');
  };

  const handleHoldOrder = () => {
    const held = holdCurrentOrder();
    if (held) {
      showQuickToast(`Pesanan "${held.label}" ditahan sementara`);
    }
  };

  const handleNewTransaction = () => {
    setReceiptData(null);
    clearCart();
  };

  const handleOpenOutbox = () => {
    refreshSyncStatus();
    setShowOutbox(true);
  };

  const handleSyncCatalogNow = async () => {
    const [res] = await Promise.all([
      catalogService.syncFromSupabaseAsync(undefined, true),
      kasirStaffService.syncFromSupabaseAsync({ includeQrisImage: true, force: true }),
    ]);
    if (res.synced) {
      refreshCatalog();
      showQuickToast(`Katalog & pengaturan toko diperbarui: ${res.productCount} menu siap offline`);
    } else {
      showQuickToast('Perangkat sedang offline — tidak dapat menarik menu');
    }
  };

  const subtotal = getSubtotal();
  const total = getTotal();
  const itemCount = getItemCount();

  return (
    <>
      <div className="app-shell">
        {/* Sidebar Navigasi Desktop / Tablet Landscape */}
        <aside className="sidebar" aria-label="Navigasi Diko">
          <div className="sidebar-logo" title="Diko — Digital Toko">
            D
          </div>

          <button
            type="button"
            className="sidebar-btn active"
            title="Kasir POS"
            aria-label="Halaman kasir"
            aria-current="page"
          >
            <LayoutGrid size={22} />
          </button>

          <button
            type="button"
            className="sidebar-btn"
            title="Riwayat Transaksi & Struk"
            onClick={() => navigate('/transaksi')}
            aria-label="Riwayat Transaksi"
          >
            <Receipt size={22} />
          </button>

          <button
            type="button"
            className="sidebar-btn"
            title="Kelola Shift Kasir"
            onClick={() => setShowShift(true)}
            aria-label="Shift Kasir"
          >
            <Clock size={22} />
          </button>

          <button
            type="button"
            className="sidebar-btn"
            title={perms.canAdjustStockAndWarehouse ? 'Gudang & Stok Ledger' : 'Stok Masuk & Cek Stok'}
            onClick={() => navigate('/warehouse')}
            aria-label="Gudang & Stok"
          >
            <Package size={22} />
          </button>

          {perms.canManageMenu && (
            <button
              type="button"
              className="sidebar-btn"
              title="Kelola Menu & Produk"
              onClick={() => navigate('/produk')}
              aria-label="Kelola Menu"
            >
              <UtensilsCrossed size={22} />
            </button>
          )}

          {perms.canViewReports && (
            <button
              type="button"
              className="sidebar-btn"
              title="Laporan Penjualan & Audit Shift"
              onClick={() => navigate('/laporan')}
              aria-label="Laporan Penjualan"
            >
              <BarChart3 size={22} />
            </button>
          )}

          {perms.canManageStaff && (
            <button
              type="button"
              className="sidebar-btn"
              title="Kelola Staf & Akses PIN (3 Peran)"
              onClick={() => navigate('/staf')}
              aria-label="Kelola Staf & PIN"
            >
              <Users size={22} />
            </button>
          )}

          <button
            type="button"
            className="sidebar-btn"
            title="Pengaturan & Simulator Printer 58mm"
            onClick={() => navigate('/printer')}
            aria-label="Printer 58mm"
          >
            <Printer size={22} />
          </button>
        </aside>

        {/* Area Konten Utama */}
        <div className="main-content">
          {/* Header Bar Diko */}
          <header className="header-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
              <span className="header-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 800, color: 'var(--color-primary)' }}>Diko</span>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted-foreground)', fontWeight: 500 }}>
                  POS
                </span>
              </span>
            </div>

            <div className="header-spacer" />

            {/* Jam Digital */}
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-muted-foreground)',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Clock size={13} />
              <span>{currentTime}</span>
            </div>

            {/* Tombol Status Shift */}
            <button
              type="button"
              onClick={() => setShowShift(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid var(--color-border)',
                background: isShiftOpen ? 'rgba(5, 150, 105, 0.08)' : 'rgba(220, 38, 38, 0.08)',
                color: isShiftOpen ? 'var(--color-success)' : 'var(--color-destructive)',
                fontSize: 'var(--text-xs)',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />
              <span>{isShiftOpen ? 'Shift Aktif' : 'Shift Tutup'}</span>
            </button>

            {/* Indikator Status Sync Outbox */}
            <button
              type="button"
              onClick={handleOpenOutbox}
              title="Buka Inspektor Outbox & Mode Offline-First"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid var(--color-border)',
                background:
                  syncStatus === 'ok'
                    ? 'var(--color-latar)'
                    : syncStatus === 'pending'
                    ? 'rgba(160, 106, 27, 0.1)'
                    : 'rgba(184, 80, 75, 0.12)',
                color:
                  syncStatus === 'ok'
                    ? 'var(--color-teks-2)'
                    : syncStatus === 'pending'
                    ? 'var(--color-status-menunggu)'
                    : 'var(--color-status-gagal)',
                fontSize: 'var(--text-xs)',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isOfflineMode ? (
                <WifiOff size={13} />
              ) : syncStatus === 'ok' ? (
                <CheckCircle2 size={13} />
              ) : (
                <AlertTriangle size={13} />
              )}
              <span>
                {syncStatus === 'error'
                  ? `Gagal Sync (${pendingOutboxCount})`
                  : isOfflineMode
                  ? pendingOutboxCount > 0
                    ? `Offline • ${pendingOutboxCount} Pending`
                    : 'Mode Offline'
                  : pendingOutboxCount > 0
                  ? `${pendingOutboxCount} Menunggu Sync`
                  : 'Tersimpan'}
              </span>
            </button>

            {/* Profil Akun Kasir & Menu Dropdown Logout */}
            <div className="profile-menu-container" ref={profileMenuRef}>
              <button
                type="button"
                className={`profile-btn ${showProfileMenu ? 'active' : ''}`}
                onClick={() => setShowProfileMenu((prev) => !prev)}
                aria-label="Menu Akun Kasir"
                aria-expanded={showProfileMenu}
                aria-haspopup="true"
              >
                <div className="profile-avatar">
                  {currentUser?.nama ? currentUser.nama.charAt(0).toUpperCase() : <User size={13} />}
                </div>
                <span className="profile-name">{currentUser?.nama || 'Kasir'}</span>
                <ChevronDown size={14} className="profile-chevron" />
              </button>

              {showProfileMenu && (
                <div className="profile-dropdown" role="menu" aria-label="Menu Akun Kasir">
                  <div className="profile-dropdown-header">
                    <div className="profile-dropdown-user">{currentUser?.nama || 'Kasir'}</div>
                    <div className="profile-dropdown-role">
                      <span>{perms.roleLabel}</span>
                      <span>•</span>
                      <span style={{ color: isShiftOpen ? 'var(--color-success)' : 'var(--color-destructive)', fontWeight: 600 }}>
                        {isShiftOpen ? 'Shift Aktif' : 'Shift Tutup'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowShift(true);
                    }}
                  >
                    <Clock size={16} />
                    <span>Kelola Shift Kasir</span>
                  </button>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      navigate('/transaksi');
                    }}
                  >
                    <Receipt size={16} />
                    <span>Riwayat Transaksi</span>
                  </button>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      navigate('/warehouse');
                    }}
                  >
                    <Package size={16} />
                    <span>{perms.canAdjustStockAndWarehouse ? 'Gudang & Stok Ledger' : 'Catat Stok Masuk'}</span>
                  </button>

                  {perms.canManageMenu && (
                    <button
                      type="button"
                      className="profile-dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setShowProfileMenu(false);
                        navigate('/produk');
                      }}
                    >
                      <UtensilsCrossed size={16} />
                      <span>Kelola Menu & Produk</span>
                    </button>
                  )}

                  {perms.canViewReports && (
                    <button
                      type="button"
                      className="profile-dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setShowProfileMenu(false);
                        navigate('/laporan');
                      }}
                    >
                      <BarChart3 size={16} />
                      <span>Laporan &amp; Audit Shift</span>
                    </button>
                  )}

                  {perms.canManageStaff && (
                    <button
                      type="button"
                      className="profile-dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setShowProfileMenu(false);
                        navigate('/staf');
                      }}
                    >
                      <Users size={16} />
                      <span>Kelola Staf &amp; Akses PIN</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      navigate('/printer');
                    }}
                  >
                    <Printer size={16} />
                    <span>Pengaturan Printer 58mm</span>
                  </button>

                  <div style={{ height: 1, background: 'var(--color-border)', margin: '4px 0' }} />

                  <button
                    type="button"
                    className="profile-dropdown-item profile-dropdown-item--danger"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      logout();
                    }}
                  >
                    <LogOut size={16} />
                    <span>Keluar / Logout</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Dua Kolom POS: Katalog Kiri + Keranjang Kanan */}
          <div className="cashier-layout">
            {/* Sisi Kiri: Pencarian, Kategori, Grid Produk */}
            <main className="catalog-panel">
              {/* Search bar & filter kategori */}
              <div className="catalog-search" style={{ padding: '8px 14px' }}>
                <div className="search-input-wrapper">
                  <span className="search-icon" aria-hidden="true" style={{ display: 'flex', alignItems: 'center' }}>
                    <Search size={16} />
                  </span>
                  <input
                    ref={searchInputRef}
                    type="text"
                    className="search-input"
                    placeholder="Cari produk atau scan/ketik SKU lalu Enter..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        const q = searchQuery.trim().toLowerCase();
                        const exactSku = productsList.find(
                          (p) => p.sku && p.sku.trim().toLowerCase() === q
                        );
                        const match =
                          exactSku || (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
                        if (match) {
                          e.preventDefault();
                          e.stopPropagation();
                          handleProductClick(match);
                          setSearchQuery('');
                          if (!match.variants || match.variants.length === 0) {
                            showQuickToast(`Masuk keranjang: ${match.nama}`);
                          }
                        }
                      }
                    }}
                    aria-label="Cari produk atau scan SKU"
                    style={{ height: 40, borderRadius: 'var(--radius-lg)' }}
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      className="search-clear"
                      onClick={() => setSearchQuery('')}
                      aria-label="Hapus pencarian"
                    >
                      <X size={14} />
                    </button>
                  ) : (
                    <span className="kbd-hint" style={{ position: 'absolute', right: 10 }}>
                      /
                    </span>
                  )}
                </div>
              </div>

              {/* Kategori Pills dengan Lucide Icons Dinamis */}
              <div className="category-tabs" role="tablist" aria-label="Kategori produk">
                {categoriesList.map((cat) => {
                  let IconComp = LayoutGrid;
                  const n = cat.nama.toLowerCase();
                  if (n.includes('kopi') || n.includes('coffee')) IconComp = Coffee;
                  else if (n.includes('non') || n.includes('minum') || n.includes('tea') || n.includes('soda')) IconComp = CupSoda;
                  else if (n.includes('makan') || n.includes('food') || n.includes('nasi') || n.includes('mie')) IconComp = UtensilsCrossed;
                  else if (n.includes('snack') || n.includes('roti') || n.includes('kue') || n.includes('camilan')) IconComp = Cookie;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={activeCategory === cat.id}
                      className={`category-tab ${activeCategory === cat.id ? 'active' : ''}`}
                      onClick={() => setActiveCategory(cat.id)}
                    >
                      <IconComp size={15} />
                      <span>{cat.nama}</span>
                    </button>
                  );
                })}
              </div>

              {/* Grid Produk — presisi 2 kolom di mobile, 3-5 kolom di tablet/laptop */}
              <div className="catalog-grid-wrapper">
                {productsList.length === 0 ? (
                  <div className="catalog-empty" style={{ textAlign: 'center', padding: 'var(--space-3xl) 16px' }}>
                    <p style={{ fontWeight: 700, fontSize: 'var(--text-lg)', color: 'var(--color-enamel-900)' }}>
                      Belum Ada Menu di Perangkat Ini
                    </p>
                    <p style={{ color: 'var(--color-muted-foreground)', marginTop: 6, fontSize: 'var(--text-sm)', maxWidth: 420, marginInline: 'auto' }}>
                      Tambahkan menu produk di Backoffice → Manajemen Menu, lalu klik tombol di bawah untuk mengunduhnya ke kasir.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleSyncCatalogNow}
                      style={{
                        marginTop: 14,
                        minHeight: 44,
                        padding: '0 18px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        background: 'var(--color-enamel-600)',
                      }}
                    >
                      <RefreshCw size={15} />
                      <span>Sinkronisasi Menu dari Backoffice</span>
                    </button>
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="catalog-empty" style={{ textAlign: 'center', padding: 'var(--space-3xl) 0' }}>
                    <p style={{ fontWeight: 600, fontSize: 'var(--text-lg)' }}>Produk tidak ditemukan</p>
                    <p style={{ color: 'var(--color-muted-foreground)', marginTop: 4, fontSize: 'var(--text-sm)' }}>
                      Coba gunakan kata kunci pencarian yang berbeda
                    </p>
                  </div>
                ) : (
                  <div className="catalog-grid">
                    {filteredProducts.map((product) => {
                      const hasVariants = product.variants && product.variants.length > 0;
                      const trackedStock = product.lacak_stok ? stockMap[product.id] : undefined;
                      return (
                        <button
                          key={product.id}
                          type="button"
                          className="product-card"
                          onClick={() => handleProductClick(product)}
                          aria-label={`${product.nama}, ${formatRupiah(product.harga)}`}
                        >
                          <div className="product-card-top">
                            <div className="product-cat-icon">
                              {getProductCategoryIcon(product.kategori_id)}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              {trackedStock !== undefined && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    fontFamily: 'var(--font-mono)',
                                    padding: '2px 6px',
                                    borderRadius: 999,
                                    background:
                                      trackedStock < 0
                                        ? 'rgba(184, 80, 75, 0.12)'
                                        : trackedStock <= 10
                                        ? 'rgba(160, 106, 27, 0.12)'
                                        : 'var(--color-latar-2)',
                                    color:
                                      trackedStock < 0
                                        ? 'var(--color-status-gagal)'
                                        : trackedStock <= 10
                                        ? 'var(--color-status-menunggu)'
                                        : 'var(--color-teks-2)',
                                  }}
                                  title="Stok ledger live (tetap dapat dijual walau minus)"
                                >
                                  Stok {trackedStock}
                                </span>
                              )}
                              {hasVariants && (
                                <span className="product-variant-badge">
                                  Varian
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="product-card-name">{product.nama}</span>
                          <div className="product-card-price">
                            <span>{formatRupiah(product.harga)}</span>
                            <span style={{ color: 'var(--color-accent)' }}>
                              <Plus size={14} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </main>

            {/* Overlay Mobile saat Drawer Keranjang Terbuka */}
            {isMobileCartOpen && (
              <div
                className="mobile-cart-overlay"
                onClick={() => setIsMobileCartOpen(false)}
                aria-hidden="true"
              />
            )}

            {/* Sisi Kanan: Panel Keranjang Belanja (Desktop & Drawer Mobile) */}
            <aside className={`cart-panel ${isMobileCartOpen ? 'mobile-open' : ''}`} aria-label="Keranjang belanja">
              {/* Header khusus mobile drawer */}
              <div className="mobile-drawer-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShoppingBag size={18} style={{ color: 'var(--color-primary)' }} />
                  <span style={{ fontWeight: 700, fontSize: 'var(--text-md)' }}>Keranjang Belanja</span>
                  <span className="cart-badge">{itemCount}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--color-muted-foreground)',
                    cursor: 'pointer',
                    padding: 4,
                  }}
                  aria-label="Tutup keranjang"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Header Desktop */}
              <div className="cart-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
                  <h2 className="cart-title">Pesanan</h2>
                  <span className="cart-badge">{itemCount}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {heldOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowHeldModal(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '4px 9px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid rgba(160, 106, 27, 0.35)',
                        background: 'rgba(160, 106, 27, 0.1)',
                        color: 'var(--color-status-menunggu)',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                      title="Lihat pesanan yang ditahan"
                    >
                      <PlayCircle size={13} />
                      <span>Tertahan ({heldOrders.length})</span>
                    </button>
                  )}
                  {items.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={handleHoldOrder}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '4px 9px',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-latar)',
                          color: 'var(--color-enamel-900)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        title="Tahan sementara pesanan ini"
                      >
                        <PauseCircle size={13} />
                        <span>Tahan</span>
                      </button>
                      <button
                        type="button"
                        className="cart-clear-btn"
                        onClick={clearCart}
                        aria-label="Kosongkan keranjang pesanan"
                      >
                        <Trash2 size={13} />
                        <span>Hapus</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Daftar Item di Keranjang */}
              <div className="cart-items">
                {items.length === 0 ? (
                  <div className="cart-empty">
                    <ShoppingBag className="cart-empty-icon" strokeWidth={1.5} />
                    <p className="cart-empty-title">Keranjang Masih Kosong</p>
                    <p className="cart-empty-text">
                      Pilih menu di katalog untuk menambahkan ke pesanan
                    </p>
                  </div>
                ) : (
                  items.map((item, index) => (
                    <div key={`${item.produk_id}-${item.varian_id || index}`} className="cart-item">
                      {/* Baris Atas: Nama Produk & Subtotal Baris */}
                      <div className="cart-item-row-top">
                        <div className="cart-item-info">
                          <span className="cart-item-name">{item.nama_produk}</span>
                          {item.catatan && (
                            <span
                              style={{
                                display: 'block',
                                fontSize: 11,
                                color: 'var(--color-enamel-600)',
                                fontStyle: 'italic',
                                marginTop: 2,
                              }}
                            >
                              Catatan: {item.catatan}
                            </span>
                          )}
                        </div>
                        <span className="cart-item-total">
                          {formatRupiah(item.qty * item.harga_satuan - item.diskon * item.qty)}
                        </span>
                      </div>

                      {/* Baris Bawah: Harga Satuan & Kontrol Stepper + Edit + Hapus */}
                      <div className="cart-item-row-bottom">
                        <span className="cart-item-unit-price">
                          @ {formatRupiah(item.harga_satuan)}
                          {item.diskon > 0 && (
                            <span style={{ color: 'var(--color-destructive)', marginLeft: 4 }}>
                              (-{formatRupiah(item.diskon)}/pcs)
                            </span>
                          )}
                        </span>

                        <div className="cart-item-controls">
                          <button
                            type="button"
                            onClick={() => handleOpenEditCartItem(item)}
                            title="Catatan & Diskon per Item"
                            aria-label={`Edit catatan atau diskon ${item.nama_produk}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 7,
                              border: '1px solid var(--color-border)',
                              background:
                                item.catatan || item.diskon > 0
                                  ? 'var(--color-enamel-100)'
                                  : 'var(--color-latar)',
                              color: 'var(--color-enamel-900)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <Pencil size={12} />
                          </button>

                          {/* Stepper Pill Capsule */}
                          <div className="cart-stepper">
                            <button
                              type="button"
                              className="stepper-btn"
                              onClick={() => updateQty(item.produk_id, item.varian_id, item.qty - 1)}
                              aria-label="Kurangi kuantitas"
                            >
                              <Minus size={13} />
                            </button>
                            <span className="stepper-qty">{item.qty}</span>
                            <button
                              type="button"
                              className="stepper-btn"
                              onClick={() => updateQty(item.produk_id, item.varian_id, item.qty + 1)}
                              aria-label="Tambah kuantitas"
                            >
                              <Plus size={13} />
                            </button>
                          </div>

                          {/* Tombol Hapus Baris */}
                          <button
                            type="button"
                            className="cart-item-delete"
                            onClick={() => removeItem(item.produk_id, item.varian_id)}
                            aria-label={`Hapus ${item.nama_produk}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Ringkasan & Tombol Pembayaran */}
              <div className="cart-summary">
                <div className="summary-row">
                  <span className="summary-label">Subtotal</span>
                  <span className="summary-value">{formatRupiah(subtotal)}</span>
                </div>

                {diskonTransaksi > 0 && (
                  <div className="summary-row">
                    <span className="summary-label">Diskon Transaksi</span>
                    <span className="summary-value" style={{ color: 'var(--color-destructive)' }}>
                      -{formatRupiah(diskonTransaksi)}
                    </span>
                  </div>
                )}

                <div className="summary-total">
                  <span className="summary-total-label">TOTAL</span>
                  <span className="total-amount">{formatRupiah(total)}</span>
                </div>

                {/* Pengunci Shift Tutup — Transaksi wajib terikat shift kasir */}
                {!isShiftOpen && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(184, 80, 75, 0.08)',
                      border: '1px solid rgba(184, 80, 75, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-status-gagal)', fontWeight: 600 }}>
                      <Lock size={15} />
                      <span>Shift tutup. Buka shift dulu untuk bayar.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowShift(true)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 7,
                        border: 'none',
                        background: 'var(--color-enamel-600)',
                        color: '#FFFFFF',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Buka Shift
                    </button>
                  </div>
                )}

                {/* Tombol Bayar Sekarang */}
                <button
                  type="button"
                  className="pay-btn"
                  disabled={items.length === 0}
                  onClick={() => {
                    if (!isShiftOpen) {
                      setShowShift(true);
                      return;
                    }
                    setIsMobileCartOpen(false);
                    setShowPayment(true);
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isShiftOpen ? <CheckCircle2 size={18} strokeWidth={2.5} /> : <Lock size={17} />}
                    <span>{isShiftOpen ? 'Bayar Sekarang' : 'Buka Shift untuk Bayar'}</span>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiah(total)}</span>
                    <span className="kbd-hint">Space</span>
                  </span>
                </button>
              </div>
            </aside>
          </div>

          {/* Floating Cart Bar di Mobile (< 960px) */}
          {items.length > 0 && (
            <div
              className="mobile-cart-bar"
              onClick={() => setIsMobileCartOpen(true)}
              role="button"
              tabIndex={0}
              aria-label="Buka Keranjang Pesanan"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <ShoppingBag size={22} />
                  <span
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -8,
                      background: 'var(--color-accent)',
                      color: '#FFFFFF',
                      fontSize: 10,
                      fontWeight: 800,
                      borderRadius: '50%',
                      width: 17,
                      height: 17,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {itemCount}
                  </span>
                </div>
                <div>
                  <div style={{ fontSize: 11, opacity: 0.85 }}>{itemCount} Menu Dipesan</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 14 }}>
                    {formatRupiah(total)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                <span>Lihat Pesanan</span>
                <ChevronRight size={18} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Pemilihan Varian */}
      {selectedProductForVariant && (
        <VariantModal
          product={selectedProductForVariant}
          onClose={() => setSelectedProductForVariant(null)}
          onConfirm={(itemData) => {
            addItem(
              {
                produk_id: itemData.produk_id,
                varian_id: itemData.varian_id,
                nama_produk: itemData.nama_produk,
                harga_satuan: itemData.harga_satuan,
                catatan: itemData.catatan,
              },
              itemData.qty
            );
          }}
        />
      )}

      {/* Modal Pembayaran Cepat */}
      {showPayment && (
        <PaymentModal
          total={total}
          onClose={() => setShowPayment(false)}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {/* Modal Preview Struk 58mm Thermal */}
      {receiptData && (
        <ReceiptModal
          data={receiptData}
          onClose={() => setReceiptData(null)}
          onNewTransaction={handleNewTransaction}
        />
      )}

      {/* Modal Shift Kasir */}
      {showShift && <ShiftModal onClose={() => setShowShift(false)} />}

      {/* Drawer Inspektor Outbox & Mode Offline */}
      {showOutbox && <OutboxDrawer onClose={() => setShowOutbox(false)} />}

      {/* Modal Daftar Pesanan Tertahan (Hold Bill) */}
      {showHeldModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Pesanan Tertahan"
          onClick={() => setShowHeldModal(false)}
        >
          <div className="modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Pesanan Tertahan ({heldOrders.length})</h3>
                <p style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 2 }}>
                  Panggil ulang pesanan ke keranjang untuk melanjutkan pembayaran
                </p>
              </div>
              <button type="button" className="modal-close" onClick={() => setShowHeldModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '60vh', overflowY: 'auto' }}>
              {heldOrders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 24, color: 'var(--color-teks-2)', fontSize: 13 }}>
                  Belum ada pesanan yang ditahan.
                </div>
              ) : (
                heldOrders.map((held) => (
                  <div
                    key={held.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--color-border)',
                      background: 'var(--color-latar)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--color-enamel-900)' }}>
                          {held.label}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 999,
                            background: 'var(--color-enamel-100)',
                            color: 'var(--color-enamel-900)',
                          }}
                        >
                          {held.tipePesanan === 'dine_in' ? 'Dine-in' : 'Takeaway'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 3 }}>
                        {held.items.reduce((s, i) => s + i.qty, 0)} item •{' '}
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-enamel-900)' }}>
                          {formatRupiah(held.total)}
                        </strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ minHeight: 36, padding: '0 12px', fontSize: 12 }}
                        onClick={() => {
                          resumeHeldOrder(held.id);
                          setShowHeldModal(false);
                          showQuickToast(`Pesanan "${held.label}" dilanjutkan`);
                        }}
                      >
                        Lanjutkan
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ minHeight: 36, padding: '0 8px', color: 'var(--color-status-gagal)' }}
                        onClick={() => deleteHeldOrder(held.id)}
                        aria-label="Hapus pesanan tertahan"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Catatan & Diskon Per Item */}
      {editingCartItem && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Catatan dan Diskon Item"
          onClick={() => setEditingCartItem(null)}
        >
          <div className="modal" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{editingCartItem.nama_produk}</h3>
                <p style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 2 }}>
                  Harga satuan: {formatRupiah(editingCartItem.harga_satuan)}
                </p>
              </div>
              <button type="button" className="modal-close" onClick={() => setEditingCartItem(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12 }}>
                  Catatan Pesanan (tampil di Tiket Dapur & Struk)
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {['Kurang Manis', 'Tanpa Es', 'Pisah Sambal', 'Tidak Pedas', 'Extra Hot'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setItemNoteDraft((prev) =>
                          prev.includes(tag) ? prev : prev ? `${prev}, ${tag}` : tag
                        )
                      }
                      style={{
                        padding: '4px 9px',
                        borderRadius: 999,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-latar)',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Contoh: Kurang manis, es sedikit..."
                  value={itemNoteDraft}
                  onChange={(e) => setItemNoteDraft(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12 }}>
                  Diskon Per Item (Rp / pcs)
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 8 }}>
                  {[0, 2000, 3000, 5000].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="btn btn-secondary"
                      style={{ minHeight: 34, fontSize: 11.5, padding: '0 6px' }}
                      onClick={() => setItemDiskonDraft(String(d))}
                    >
                      {d === 0 ? 'Tanpa' : formatRupiah(d)}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  className="form-input"
                  min={0}
                  max={editingCartItem.harga_satuan}
                  value={itemDiskonDraft}
                  onChange={(e) => setItemDiskonDraft(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setEditingCartItem(null)}>
                Batal
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveEditCartItem}>
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback Ringan */}
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 22,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--color-enamel-900)',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(22, 52, 58, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            zIndex: 2500,
          }}
        >
          <CheckCircle2 size={15} color="#4ADE80" />
          <span>{toastMsg}</span>
        </div>
      )}
    </>
  );
}
