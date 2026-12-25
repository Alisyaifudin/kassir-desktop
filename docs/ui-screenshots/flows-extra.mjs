/** Extra comprehensive state/action flows (viewports: phone 390x844 + desktop 1440x900). */

const wait = (page, ms = 250) => page.waitForTimeout(ms);

async function go(page, path, ms = 700) {
  await page.evaluate((p) => {
    window.location.hash = "#" + p;
  }, path);
  await page.waitForTimeout(ms);
}

async function scrollVisible(page, { top, ratio = 1, selector } = {}) {
  await page.evaluate(
    ({ top, ratio, selector }) => {
      let target = null;
      if (selector) {
        target = document.querySelector(selector);
      } else {
        const candidates = [...document.querySelectorAll("*")].filter((el) => {
          if (!(el instanceof HTMLElement)) return false;
          const style = getComputedStyle(el);
          if (!["auto", "scroll"].includes(style.overflowY)) return false;
          if (el.scrollHeight <= el.clientHeight + 8) return false;
          const rect = el.getBoundingClientRect();
          if (rect.width < 160 || rect.height < 80) return false;
          if (rect.bottom < 0 || rect.top > window.innerHeight) return false;
          return true;
        });
        candidates.sort(
          (a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight),
        );
        target = candidates[0] ?? null;
      }
      if (target) {
        target.scrollTop =
          typeof top === "number" ? top : (target.scrollHeight - target.clientHeight) * ratio;
      }
    },
    { top, ratio, selector },
  );
  await page.waitForTimeout(280);
}

async function hover(locator, page, ms = 200) {
  await locator.hover();
  await page.waitForTimeout(ms);
}

async function editGrid(page, field, row, text) {
  await page.getByRole("gridcell", { name: `${field} baris ${row}` }).click();
  const input = page.getByRole("textbox", { name: `${field} baris ${row}` });
  await input.fill(text);
  await input.press("Enter");
}

async function addSaleLine(page, vp, query, resultName) {
  const search = page.getByPlaceholder(/Cari barang/i);
  await search.fill(query);
  await wait(page, 380);
  await page.getByRole("button", { name: new RegExp(resultName) }).first().click();
  await wait(page, 380);
}

async function closeSheet(page) {
  const close = page.getByRole("button", { name: "Tutup" }).filter({ visible: true }).last();
  if (await close.count()) {
    await close.click().catch(() => undefined);
  } else {
    await page.keyboard.press("Escape");
  }
  await wait(page, 250);
}

export const EXTRA_FLOWS = [
  {
    group: "Beranda",
    slug: "home-extra",
    async run(page, vp, cap) {
      await go(page, "/", 850);
      await page.mouse.move(2, Math.floor(vp.height / 2));
      await scrollVisible(page, { ratio: 0.45 });
      await cap({
        group: "Beranda",
        slug: "home-menu-mid",
        title: "Beranda — bagian tengah daftar Menu setelah scroll",
        route: "#/",
        how: "Buka Beranda lalu scroll halaman ke bagian tengah daftar Menu.",
        expect:
          "Menu yang dikelompokkan per kategori terlihat setelah scroll; desktop menampilkan grid tile, phone menampilkan daftar bertingkat di atas PhoneDock.",
      });
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Beranda",
        slug: "home-menu-end",
        title: "Beranda — bagian bawah daftar Menu setelah scroll",
        route: "#/",
        how: "Scroll Beranda sampai bagian paling bawah.",
        expect:
          "Kelompok menu Data/Sistem terlihat; di desktop daftar tile berlanjut sampai akhir halaman, di phone menu terakhir berada di atas PhoneDock fixed.",
      });
      if (!vp.isPhone) {
        await scrollVisible(page, { top: 0 });
        const tile = page.locator("main").getByRole("link", { name: /Toko/ }).first();
        if (await tile.count()) {
          await hover(tile, page);
          await cap({
            group: "Beranda",
            slug: "home-menu-hover",
            title: "Beranda — estado hover pada tile Menu Toko",
            route: "#/",
            how: "Setelah scroll kembali ke atas, arahkan pointer ke tile Menu Toko.",
            expect:
              "Tile Toko menampilkan state hover (border/aksen aktif) sementara tile lain tetap netral.",
          });
        }
      }
    },
  },

  {
    group: "Peran",
    slug: "role-flow",
    asUser: true,
    async run(page, vp, cap) {
      await go(page, "/", 850);
      await cap({
        group: "Peran",
        slug: "role-home-cashier",
        title: "Beranda — tampilan kasir (role user)",
        route: "#/",
        how: "Login sebagai Budi (Kasir), lalu buka Beranda.",
        expect:
          "Kasir melihat sapaan Budi, ringkasan hari ini, dan Menu tanpa kartu Uang dan tanpa menu admin; desktop juga tanpa kartu Uang dan grid menyatu satu kolom.",
      });
      await go(page, "/products", 800);
      await cap({
        group: "Peran",
        slug: "role-products-cashier",
        title: "Produk — daftar sebagai kasir tanpa FAB",
        route: "#/products",
        how: "Masih sebagai Budi, buka Produk.",
        expect:
          "Daftar produk tetap bisa dibaca, tetapi tombol melayang Tambah produk tidak muncul untuk kasir.",
      });
      await go(page, "/products/p-kopi", 850);
      await cap({
        group: "Peran",
        slug: "role-product-detail-cashier",
        title: "Produk detail — tampilan read-only kasir",
        route: "#/products/p-kopi",
        how: "Buka detail Kopi Susu Gula Aren sebagai kasir.",
        expect:
          "Tanpa switch publish/Sinkronkan produk dan tanpa form edit admin: desktop menampilkan UserInfo read-only, phone menampilkan detail read-only tanpa kontrol admin.",
      });
      await go(page, "/extras", 750);
      await cap({
        group: "Peran",
        slug: "role-extras-cashier",
        title: "Biaya Lainnya — daftar sebagai kasir",
        route: "#/extras",
        how: "Buka Biaya Lainnya sebagai kasir.",
        expect: "Daftar preset biaya tetap tampil; tombol tambah biaya admin tidak tersedia.",
      });
      await go(page, "/setting", 750);
      await cap({
        group: "Peran",
        slug: "role-setting-cashier",
        title: "Pengaturan — hub sebagai kasir",
        route: "#/setting",
        how: "Buka Pengaturan sebagai kasir.",
        expect:
          "Hanya pengaturan yang diizinkan (Profil, Tampilan) yang tampil; baris admin seperti Toko/Data/Gambar/Sinkronisasi/Printer tidak muncul.",
      });
      await go(page, "/report", 900);
      await cap({
        group: "Peran",
        slug: "role-report-redirect",
        title: "Laporan — redirect kasir ke Riwayat",
        route: "#/records",
        how: "Kasir membuka #/report; route AdminOnly mengalihkan ke /records.",
        expect: "Halaman Riwayat tampil setelah redirect, bukan halaman Laporan.",
      });
      await go(page, "/money", 900);
      await cap({
        group: "Peran",
        slug: "role-money-redirect",
        title: "Uang — redirect kasir ke Beranda",
        route: "#/",
        how: "Kasir membuka #/money; halaman Uang mengalihkan ke Beranda.",
        expect: "Beranda kasir tampil setelah redirect, tanpa kartu Uang.",
      });
    },
  },

  {
    group: "POS / Toko",
    slug: "pos-extra",
    async run(page, vp, cap) {
      await go(page, "/pos", 900);
      await cap({
        group: "POS / Toko",
        slug: "pos-empty",
        title: "POS — kanvas kosong sebelum transaksi",
        route: "#/pos",
        how: "Buka Toko dengan keranjang kosong.",
        expect:
          "Desktop: tab draft, pencarian, +manual, stage Tambahan, dan strip bayar nonaktif. Phone: topbar, tombol Tab transaksi, nav tahap Barang/Tambahan/Pembayaran, pencarian+Manual, empty state, dan footer Lanjut nonaktif.",
      });
      const search = page.getByPlaceholder(/Cari barang/i);
      await search.fill("zzzz");
      await wait(page, 450);
      await cap({
        group: "POS / Toko",
        slug: "pos-search-no-results",
        title: "POS — pencarian tanpa hasil",
        route: "#/pos?stage=listing",
        how: "Ketik 'zzzz' di pencarian barang.",
        expect:
          "Hasil kosong menampilkan pesan Barang tidak ditemukan dan tombol Tambah manual (phone), sedangkan desktop menampilkan panel hasil kosong dengan aksi manual.",
      });
      await search.fill("Kopi");
      await wait(page, 450);
      await cap({
        group: "POS / Toko",
        slug: "pos-search-results",
        title: "POS — daftar hasil pencarian Kopi",
        route: "#/pos?stage=listing",
        how: "Ketik 'Kopi' di pencarian barang.",
        expect:
          "Kartu hasil Kopi Susu Botol/Kopi Susu 6 Botol tampil; phone menampilkan baris flat 96px dengan tombol Tambah, desktop menampilkan kartu katalog.",
      });
      await page.getByRole("button", { name: /Kopi Susu Botol/i }).first().click();
      await wait(page, 450);
      await addSaleLine(page, vp, "Roti", "Roti Bakar");
      await cap({
        group: "POS / Toko",
        slug: "pos-cart-two-lines",
        title: "POS — dua baris barang di keranjang",
        route: "#/pos?stage=listing",
        how: "Tambahkan Kopi Susu Botol lalu Roti Bakar Cokelat dari pencarian.",
        expect:
          "Keranjang berisi dua baris (masing-masing qty 1) dengan total bertambah; phone menampilkan kartu flat dan desktop grid 12 kolom.",
      });
      if (vp.isPhone) {
        const preview = page.getByRole("button", { name: /^Lihat gambar/i }).first();
        if (await preview.count()) {
          await preview.click();
          await wait(page, 350);
          await cap({
            group: "POS / Toko",
            slug: "pos-product-peek",
            title: "POS phone — peek produk dari gambar baris keranjang",
            route: "#/pos?stage=listing",
            how: "Ketuk gambar baris keranjang (tombol Lihat gambar ...).",
            expect:
              "Bottom sheet peek produk terbuka; jika belum ada gambar, hanya tab Detail yang tampil; tombol Tutup menutup sheet.",
          });
          await closeSheet(page);
        }
        await page.getByRole("button", { name: /Ubah baris/ }).first().click();
        await wait(page, 350);
        await cap({
          group: "POS / Toko",
          slug: "pos-line-edit",
          title: "POS phone — sheet Ubah baris",
          route: "#/pos?stage=listing",
          how: "Ketuk tombol pensil Ubah baris pada kartu baris.",
          expect:
            "Sheet Ubah baris berisi Nama, Kuantitas, Harga, Kode, Satuan, tombol Diskon/Tambah diskon, Hapus baris, dan footer Batal/Simpan.",
        });
        const disc = page.getByRole("button", { name: /Tambah diskon|Diskon/ }).first();
        if (await disc.count()) {
          await disc.click();
          await wait(page, 350);
          await cap({
            group: "POS / Toko",
            slug: "pos-line-discount",
            title: "POS phone — sub-view Diskon pada sheet baris",
            route: "#/pos?stage=listing",
            how: "Di sheet Ubah baris, ketuk baris Diskon / Tambah diskon.",
            expect:
              "Sheet berganti ke view Diskon dengan tombol kembali, kartu Tambah diskon inline, dan footer Kembali/Selesai.",
          });
          const back = page.getByRole("button", { name: "Kembali ke ubah baris" });
          if (await back.count()) await back.click();
          await wait(page, 250);
        }
        const selesai = page.getByRole("button", { name: "Selesai" });
        if (await selesai.count()) {
          await selesai.click();
        } else {
          await closeSheet(page);
        }
        await wait(page, 300);
        const trash = page.getByRole("button", { name: /Hapus baris/ }).first();
        if (await trash.count()) {
          await trash.click();
          await wait(page, 300);
          await cap({
            group: "POS / Toko",
            slug: "pos-delete-confirm",
            title: "POS phone — konfirmasi Hapus barang",
            route: "#/pos?stage=listing",
            how: "Ketuk tombol Hapus baris pada kartu baris.",
            expect:
              "Sheet konfirmasi Hapus barang? menampilkan ringkasan barang dan tombol Batal/Hapus; fokus awal aman di Batal.",
          });
          await page.getByRole("button", { name: "Batal" }).click();
          await wait(page, 250);
        }
        const tabBtn = page.getByRole("button", { name: /Tab transaksi/ });
        if (await tabBtn.count()) {
          await tabBtn.click();
          await wait(page, 300);
          await cap({
            group: "POS / Toko",
            slug: "pos-tabs-sheet-extra",
            title: "POS phone — sheet Tab transaksi",
            route: "#/pos?stage=listing",
            how: "Ketuk tombol Tab transaksi di bawah topbar.",
            expect:
              "Sheet Tab transaksi menampilkan kartu tab aktif, tombol hapus per tab, dan footer Batal/Tab baru.",
          });
          const tabNew = page.getByRole("button", { name: "Tab baru" });
          if (await tabNew.count()) {
            await tabNew.click();
            await wait(page, 450);
            await cap({
              group: "POS / Toko",
              slug: "pos-tab-new",
              title: "POS phone — setelah membuat Tab baru",
              route: "#/pos?stage=listing",
              how: "Ketuk Tab baru di sheet Tab transaksi.",
              expect: "Keranjang kosong dengan tab baru aktif; pemilih tab menampilkan 2 tab.",
            });
            await page.getByRole("button", { name: /Tab transaksi/ }).click();
            await wait(page, 300);
            await cap({
              group: "POS / Toko",
              slug: "pos-tabs-two",
              title: "POS phone — sheet Tab transaksi dengan dua tab",
              route: "#/pos?stage=listing",
              how: "Buka kembali sheet Tab transaksi setelah menambah tab.",
              expect:
                "Dua kartu tab tampil; tab aktif ditandai ring/badge Aktif, tab lain bertuliskan Tekan untuk membuka.",
            });
            await closeSheet(page);
            await page.getByRole("button", { name: /Tab transaksi/ }).click();
            await wait(page, 300);
            await page.getByRole("button", { name: /Roti Bakar Cokelat/ }).first().click();
            await wait(page, 450);
          } else {
            await closeSheet(page);
          }
        }
      } else {
        await page.getByRole("button", { name: "Opsi transaksi" }).click();
        await wait(page, 300);
        await cap({
          group: "POS / Toko",
          slug: "pos-options-dialog-extra",
          title: "POS desktop — dialog Opsi transaksi",
          route: "#/pos?stage=listing",
          how: "Klik tombol ikon Opsi transaksi di strip bawah.",
          expect:
            "Dialog Opsi transaksi menampilkan Presisi, Pelanggan, Waktu pembayaran, Catatan, FlipMode, dan Simpan keranjang.",
        });
        await page.keyboard.press("Escape");
        await wait(page, 250);
      }
      await page.getByRole("button", { name: /Tambahan/ }).first().click();
      await wait(page, 350);
      await cap({
        group: "POS / Toko",
        slug: "pos-extras-empty",
        title: "POS — stage Tambahan tanpa biaya",
        route: "#/pos?stage=extra",
        how: "Buka stage Tambahan dengan keranjang berisi barang.",
        expect:
          "Phone menampilkan baris Subtotal Barang dan empty state Belum ada biaya tambahan; desktop menampilkan empty state biaya tambahan dengan ringkasan total di sisi kanan, sementara cart tetap berisi barang.",
      });
      const extraSearch = page.getByPlaceholder(/Cari biaya tambahan/i);
      if (await extraSearch.count()) {
        await extraSearch.fill("Ongkir");
        await wait(page, 350);
        await cap({
          group: "POS / Toko",
          slug: "pos-extras-search",
          title: "POS — pencarian preset biaya 'Ongkir'",
          route: "#/pos?stage=extra",
          how: "Di stage Tambahan, ketik 'Ongkir' pada Cari biaya tambahan.",
          expect:
            "Overlay pencarian menampilkan preset Ongkir (Rp5.000) dan menutupi konten/manual di belakangnya sampai pencarian ditutup; di desktop hasil muncul sebagai daftar opsi.",
        });
        if (vp.isPhone) {
          await page.getByRole("button", { name: /Tambah biaya Ongkir/i }).first().click();
        } else {
          await page.getByRole("option", { name: /Ongkir/ }).first().click();
        }
        await wait(page, 350);
        await cap({
          group: "POS / Toko",
          slug: "pos-extras-one",
          title: "POS — biaya Ongkir ditambahkan",
          route: "#/pos?stage=extra",
          how: "Pilih preset Ongkir dari hasil pencarian Tambahan.",
          expect:
            "Baris biaya Ongkir Rp5.000 muncul dengan kontrol nilai/tipe; subtotal dan total keranjang berubah.",
        });
        await extraSearch.fill("Kemasan");
        await wait(page, 350);
        if (vp.isPhone) {
          await page.getByRole("button", { name: /Tambah biaya Kemasan/i }).first().click();
        } else {
          await page.getByRole("option", { name: /Kemasan/ }).first().click();
        }
        await wait(page, 400);
        await cap({
          group: "POS / Toko",
          slug: "pos-extras-two",
          title: "POS — dua biaya tambahan (Ongkir + Kemasan)",
          route: "#/pos?stage=extra",
          how: "Tambahkan preset Kemasan setelah Ongkir.",
          expect:
            "Dua baris biaya tampil (Ongkir Rp5.000 dan Kemasan Rp2.000); subtotal barang dan total di footer mencerminkan keduanya.",
        });
      }
      if (vp.isPhone) {
        await page.getByRole("button", { name: /Pembayaran/ }).first().click();
        await wait(page, 450);
        await cap({
          group: "POS / Toko",
          slug: "pos-payment-empty",
          title: "POS phone — stage Pembayaran sebelum jumlah diisi",
          route: "#/pos?stage=payment",
          how: "Klik tahap Pembayaran.",
          expect:
            "Stage Pembayaran menampilkan accordion Info pembelian, kartu Pembayaran dengan Metode/Sumber dana/Jumlah bayar, ringkasan Dibayar/Sisa, dan footer Bayar.",
        });
        const accordion = page.getByRole("button", { name: /Info pembelian/ });
        if (await accordion.count()) {
          await accordion.click();
          await wait(page, 300);
          await cap({
            group: "POS / Toko",
            slug: "pos-payment-info-open",
            title: "POS phone — accordion Info pembelian terbuka",
            route: "#/pos?stage=payment",
            how: "Ketuk header accordion Info pembelian.",
            expect:
              "Accordion terbuka menampilkan Presisi, Pelanggan, Waktu pembayaran, Catatan, tombol Jadikan transaksi stok, dan Simpan keranjang.",
          });
        }
        const amount = page.getByLabel("Jumlah bayar metode 1");
        if (await amount.count()) {
          await amount.fill("100000");
          await wait(page, 450);
          await cap({
            group: "POS / Toko",
            slug: "pos-payment-filled",
            title: "POS phone — jumlah bayar terisi dan kembalian muncul",
            route: "#/pos?stage=payment",
            how: "Isi Jumlah bayar metode 1 dengan 100000.",
            expect:
              "Ringkasan pembayaran menampilkan Dibayar dan Kembalian; tombol Bayar menjadi aktif.",
          });
          const bayar = page.getByRole("button", { name: "Bayar", exact: true });
          if (await bayar.count() && !(await bayar.isDisabled())) {
            await bayar.click();
            await wait(page, 1000);
            await cap({
              group: "POS / Toko",
              slug: "pos-complete-sheet",
              title: "POS phone — sheet Pembayaran berhasil",
              route: "#/pos?stage=payment",
              how: "Setelah jumlah bayar cukup, tekan Bayar.",
              expect:
                "Sheet Pembayaran berhasil muncul dengan ringkasan pembayaran/kembalian dan tombol Batalkan/Lihat detail/Cetak.",
            });
          }
        }
      }
    },
  },

  {
    group: "Stok / Restock",
    slug: "restock-extra",
    async run(page, vp, cap) {
      await go(page, "/restock", 900);
      await cap({
        group: "Stok / Restock",
        slug: "restock-empty",
        title: "Restock — kanvas pembelian kosong",
        route: "#/restock",
        how: "Buka Stok dengan keranjang pembelian kosong.",
        expect:
          "Desktop: tab draft, pencarian, manual, grid kosong, tombol Berikutnya. Phone: topbar, tab bar, nav tahap Barang/Tambahan/Pembayaran, pencarian+Manual, empty state Belum ada barang dibeli, dan footer Berikutnya nonaktif.",
      });
      const search = page.getByPlaceholder(/Cari barang untuk dibeli/i);
      await search.fill("Kopi");
      await wait(page, 450);
      await cap({
        group: "Stok / Restock",
        slug: "restock-search",
        title: "Restock — hasil pencarian 'Kopi'",
        route: "#/restock?stage=listing",
        how: "Ketik 'Kopi' di Cari barang untuk dibeli.",
        expect: "Hasil pembelian Kopi tampil dengan harga beli/modal.",
      });
      await page.getByRole("button", { name: /Kopi Susu Botol/ }).first().click();
      await wait(page, 450);
      await cap({
        group: "Stok / Restock",
        slug: "restock-cart-one",
        title: "Restock — satu baris pembelian masuk keranjang",
        route: "#/restock?stage=listing",
        how: "Klik hasil Kopi untuk menambahkan ke keranjang pembelian.",
        expect: "Baris pembelian masuk dengan harga beli/modal; total footer menghitung grand total pembelian.",
      });
      await page.getByRole("button", { name: /Berikutnya/ }).click();
      await wait(page, 400);
      await cap({
        group: "Stok / Restock",
        slug: "restock-extras",
        title: "Restock — stage Tambahan",
        route: "#/restock?stage=extra",
        how: "Klik Berikutnya dari stage Barang.",
        expect: "Stage Tambahan menampilkan pencarian biaya tambahan dan empty state biaya tambahan.",
      });
      await page.getByRole("button", { name: /Berikutnya/ }).click();
      await wait(page, 480);
      await cap({
        group: "Stok / Restock",
        slug: "restock-payment",
        title: "Restock — stage Pembayaran",
        route: "#/restock?stage=payment",
        how: "Klik Berikutnya dari stage Tambahan.",
        expect:
          "Stage Pembayaran menampilkan metode pembayaran, tombol Kredit (phone), info pembelian, dan footer Bayar.",
      });
      if (vp.isPhone) {
        const info = page.getByRole("button", { name: /Info pembelian/ });
        if (await info.count()) {
          await info.click();
          await wait(page, 300);
          await cap({
            group: "Stok / Restock",
            slug: "restock-payment-info-open",
            title: "Restock phone — accordion Info pembelian terbuka",
            route: "#/restock?stage=payment",
            how: "Ketuk header accordion Info pembelian.",
            expect:
              "Accordion menampilkan Pemasok, Catatan, Presisi, Waktu pembayaran, Gambar nota/Tambah gambar, dan tombol Jadikan transaksi stok; tombol Kredit dan helper-nya berada tepat di bawah kartu.",
          });
        }
        const kredit = page.getByRole("button", { name: "Kredit", exact: true });
        if (await kredit.count()) {
          await kredit.click();
          await wait(page, 350);
          await cap({
            group: "Stok / Restock",
            slug: "restock-payment-credit",
            title: "Restock phone — sheet konfirmasi Catat sebagai utang?",
            route: "#/restock?stage=payment",
            how: "Ketuk tombol Kredit di stage Pembayaran.",
            expect:
              "Sheet Catat sebagai utang? tampil menjelaskan tidak ada pembayaran yang dicatat dan tombol Batal/Kredit.",
          });
          const confirm = page.getByRole("dialog").getByRole("button", { name: "Kredit", exact: true }).first();
          if (await confirm.count()) {
            await confirm.click();
            await wait(page, 900);
            await cap({
              group: "Stok / Restock",
              slug: "restock-credit-complete",
              title: "Restock phone — sheet Kredit berhasil",
              route: "#/restock?stage=payment",
              how: "Konfirmasi Kredit pada sheet Catat sebagai utang?.",
              expect:
                "Sheet Kredit berhasil tampil dengan pesan tidak ada pembayaran/kredit dibayar lewat Utang serta tombol Batalkan/Lihat detail/Cetak.",
            });
          }
        }
      }
    },
  },

  {
    group: "Transaksi manual",
    slug: "transaction-extra",
    async run(page, vp, cap) {
      await go(page, "/transaction", 950);
      await cap({
        group: "Transaksi manual",
        slug: "transaction-empty",
        title: "Transaksi manual — state awal",
        route: "#/transaction",
        how: "Buka Transaksi manual dengan tab baru kosong.",
        expect:
          "Desktop: grid sel Nama/Nilai baris 1, tombol Tambah baris, pemilih metode, mode Masuk/Keluar, dan Simpan nonaktif. Phone: segmented Masuk/Keluar, kartu Baris 1, Tambah baris, ringkasan, dan footer Lanjut.",
      });
      if (vp.isPhone) {
        const row = page.getByRole("group", { name: "Baris transaksi 1" });
        await row.getByLabel("Nama").fill("Ongkos kirim");
        await row.getByLabel("Nama").press("Enter");
        await row.getByLabel("Nilai").fill("25000");
        await row.getByLabel("Nilai").press("Enter");
      } else {
        await editGrid(page, "Nama", 1, "Ongkos kirim");
        await editGrid(page, "Nilai", 1, "25000");
      }
      await wait(page, 350);
      await cap({
        group: "Transaksi manual",
        slug: "transaction-entry-filled",
        title: "Transaksi manual — baris pertama terisi",
        route: "#/transaction",
        how: "Isi Nama baris 1 'Ongkos kirim' dan Nilai 25000.",
        expect:
          "Baris menampilkan Ongkos kirim Rp25.000, ringkasan/total menjadi Rp25.000, dan tombol lanjut/simpan aktif.",
      });
      await page.getByRole("button", { name: vp.isPhone ? /Tambah baris/ : /Baris Baru/ }).click();
      await wait(page, 300);
      await cap({
        group: "Transaksi manual",
        slug: "transaction-two-lines",
        title: "Transaksi manual — dua baris transaksi",
        route: "#/transaction",
        how: "Klik Tambah baris.",
        expect: "Baris kedua kosong tampil di bawah baris pertama; total tetap Rp25.000.",
      });
      if (vp.isPhone) {
        const group = page.getByRole("radiogroup", { name: "Jenis transaksi" });
        const keluar = group.getByRole("button", { name: "Keluar" });
        if (await keluar.count()) {
          await keluar.click();
          await wait(page, 300);
          await cap({
            group: "Transaksi manual",
            slug: "transaction-mode-out",
            title: "Transaksi manual phone — mode Keluar aktif",
            route: "#/transaction",
            how: "Ketuk segmen Keluar pada Jenis transaksi.",
            expect: "Segmen Keluar tersorot aktif dan copy/label transaksi mengikuti mode pengeluaran.",
          });
          await group.getByRole("button", { name: "Masuk" }).click();
          await wait(page, 250);
        }
        await page.getByRole("button", { name: "Lanjut" }).click();
        await wait(page, 450);
        await cap({
          group: "Transaksi manual",
          slug: "transaction-payment",
          title: "Transaksi manual phone — stage Pembayaran",
          route: "#/transaction",
          how: "Klik Lanjut dari stage Entri.",
          expect:
            "Stage Pembayaran menampilkan Ringkasan, section Pembayaran (Metode/Sumber dana), baris Catatan, footer Sebelumnya/Simpan.",
        });
        await page.getByRole("button", { name: "Catatan", exact: true }).click();
        await wait(page, 300);
        await page.getByRole("dialog").locator("textarea").fill("Titip nota ke Bu Sari");
        await wait(page, 250);
        await cap({
          group: "Transaksi manual",
          slug: "transaction-note-sheet-filled",
          title: "Transaksi manual phone — sheet Catatan terisi",
          route: "#/transaction",
          how: "Klik Catatan di stage Pembayaran lalu isi 'Titip nota ke Bu Sari'.",
          expect:
            "Sheet Catatan terbuka dengan textarea terisi, helper, dan tombol Batal/Simpan catatan.",
        });
        const saveNote = page.getByRole("button", { name: "Simpan catatan" });
        if (await saveNote.count()) {
          await saveNote.click();
          await wait(page, 400);
          await cap({
            group: "Transaksi manual",
            slug: "transaction-note-filled",
            title: "Transaksi manual phone — catatan tersimpan pada tombol",
            route: "#/transaction",
            how: "Simpan catatan di sheet Catatan.",
            expect: "Tombol Catatan berubah menjadi Catatan (terisi) dengan ringkasan teks catatan.",
          });
        }
      }
    },
  },

  {
    group: "Produk",
    slug: "products-extra",
    async run(page, vp, cap) {
      await go(page, "/products", 850);
      await cap({
        group: "Produk",
        slug: "products-default",
        title: "Produk — daftar default (admin)",
        route: "#/products",
        how: "Buka Produk sebagai admin.",
        expect:
          "Desktop: toolbar F1/Filter/Sort/arah/toggle tampilan, grid kartu, pagination, FAB Tambah produk. Phone: pencarian, Filter, Urutkan, arah, kartu baris dengan initial/cover, pagination, FAB.",
      });
      await page.getByRole("button", { name: /^Filter/ }).click();
      await wait(page, 350);
      await cap({
        group: "Produk",
        slug: "products-filter-open",
        title: "Produk — dialog/sheet Filter terbuka",
        route: "#/products",
        how: "Klik tombol Filter di toolbar.",
        expect:
          "Desktop dialog Filter dengan Jenis/Kategori/Status/Stok/Margin, Reset/Selesai. Phone bottom sheet Filter dengan pill 0 aktif, radio jenis, kategori, segmented, dan footer Reset/Selesai.",
      });
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Belum terbit", { exact: true }).click();
      await wait(page, 450);
      await cap({
        group: "Produk",
        slug: "products-filter-active",
        title: "Produk — filter Belum terbit aktif",
        route: "#/products",
        how: "Di dialog Filter, pilih status Belum terbit.",
        expect:
          "Pilihan Belum terbit tersorot aktif; tombol/dialog menampilkan badge/jumlah filter aktif, dan daftar di belakang tersaring.",
      });
      await dialog.getByRole("button", { name: "Selesai" }).click();
      await wait(page, 450);
      await cap({
        group: "Produk",
        slug: "products-filtered-unpublished",
        title: "Produk — daftar tersaring hanya produk Tidak terbit",
        route: "#/products",
        how: "Tutup dialog Filter setelah memilih Belum terbit.",
        expect:
          "Daftar hanya menampilkan Kopi Hitam Tubruk dengan badge Tidak terbit; toolbar Filter menampilkan badge jumlah filter aktif.",
      });
      await go(page, "/products", 800);
      await page.getByPlaceholder(/Cari produk/).fill("zzzz");
      await wait(page, 500);
      await cap({
        group: "Produk",
        slug: "products-search-empty",
        title: "Produk — pencarian tanpa hasil",
        route: "#/products?q=zzzz",
        how: "Ketik 'zzzz' di pencarian produk.",
        expect:
          "Empty state Tidak ada produk yang cocok dengan tombol Reset filter; phone menampilkan PhoneEmptyState di dalam kartu.",
      });
      await page.getByRole("button", { name: "Reset filter" }).click();
      await wait(page, 450);
      await cap({
        group: "Produk",
        slug: "products-search-reset",
        title: "Produk — daftar kembali setelah Reset filter",
        route: "#/products",
        how: "Klik Reset filter pada empty state pencarian.",
        expect: "Pencarian dan filter dibersihkan; seluruh daftar produk kembali tampil.",
      });
      await go(page, "/products?size=10&page=2", 800);
      await cap({
        group: "Produk",
        slug: "products-pagination-page2",
        title: "Produk — halaman 2 dengan 10 baris per halaman",
        route: "#/products?size=10&page=2",
        how: "Buka #/products?size=10&page=2.",
        expect:
          "Pagination menunjukkan halaman 2 dari 2 (12 produk seed), tombol halaman sebelumnya aktif dan berikutnya nonaktif.",
      });
      if (vp.isPhone) {
        const sort = page.getByRole("combobox", { name: "Urutkan produk" });
        if (await sort.count()) {
          await sort.click();
          await wait(page, 300);
          await cap({
            group: "Produk",
            slug: "products-sort-open",
            title: "Produk phone — dropdown Urutkan terbuka",
            route: "#/products",
            how: "Buka select Urutkan produk.",
            expect: "Daftar opsi urutan (Nama, Harga, Modal, Stok, Terbaru) terbuka dengan opsi aktif ditandai.",
          });
          await page.keyboard.press("Escape");
        }
      }
    },
  },
  {
    group: "Produk",
    slug: "product-detail-extra",
    async run(page, vp, cap) {
      await go(page, "/products/p-kopi", 950);
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Produk",
        slug: "product-detail-scrolled-bottom",
        title: "Produk detail Info — bagian bawah form setelah scroll",
        route: "#/products/p-kopi",
        how: "Buka detail produk lalu scroll sampai bagian bawah.",
        expect:
          "Bagian Stok/Kategori/Nama Alternatif/Properti dan bar aksi terlihat; desktop scroll di kolom form, phone scroll halaman penuh.",
      });
      await scrollVisible(page, { top: 0 });
      const infoStok = page.getByRole("button", { name: "Info Stok" });
      if (await infoStok.count()) {
        await infoStok.click();
        await wait(page, 300);
        await cap({
          group: "Produk",
          slug: "product-detail-info-stok-help",
          title: "Produk detail — bantuan Info Stok",
          route: "#/products/p-kopi",
          how: "Klik tombol Info Stok di header section Stok.",
          expect:
            "Desktop: popover penjelasan Stok terbuka; phone: bottom sheet Info Stok dengan tombol Mengerti.",
        });
        await closeSheet(page);
      }
      const nameInput = page.locator(vp.isPhone ? "#phone-product-name" : "#product-name");
      if (await nameInput.count()) {
        const original = await nameInput.inputValue();
        await nameInput.fill(original + " X");
        await wait(page, 300);
        await cap({
          group: "Produk",
          slug: "product-detail-dirty-undo",
          title: "Produk detail — form berubah, tombol Urungkan aktif",
          route: "#/products/p-kopi",
          how: "Ubah Nama produk dengan menambahkan ' X'.",
          expect:
            "Nama berubah di form; tombol Urungkan/redo dan Simpan menjadi aktif (phone di bar bawah, desktop di SaveBar).",
        });
        const undo = page.getByRole("button", { name: /Urungkan/ });
        if (await undo.count()) {
          await undo.first().click();
          await wait(page, 300);
          await cap({
            group: "Produk",
            slug: "product-detail-undo-restored",
            title: "Produk detail — Urungkan mengembalikan nama semula",
            route: "#/products/p-kopi",
            how: "Klik Urungkan setelah mengubah Nama produk.",
            expect: "Nama produk kembali ke nilai awal; tombol Urungkan nonaktif lagi.",
          });
        }
      }
      const adjust = vp.isPhone
        ? page.getByRole("button", { name: /Sesuaikan/ }).first()
        : page.getByTitle(/Sesuaikan stok/).first();
      if (await adjust.count()) {
        await adjust.click();
        await wait(page, 350);
        await cap({
          group: "Produk",
          slug: "product-detail-stock-adjust",
          title: "Produk detail — dialog/sheet Sesuaikan stok",
          route: "#/products/p-kopi",
          how: "Klik tombol kuantitas lot 'Sesuaikan' pada section Stok.",
          expect:
            "Form Sesuaikan stok terbuka menampilkan stok sekarang, field Perubahan (pcs), Catatan, dan tombol Batal/Simpan.",
        });
        await closeSheet(page);
      }
      const del = vp.isPhone
        ? page.getByRole("button", { name: "Hapus produk" })
        : page.getByRole("button", { name: "Hapus", exact: true }).first();
      if (await del.count()) {
        await del.click();
        await wait(page, 300);
        await cap({
          group: "Produk",
          slug: "product-detail-delete-confirm",
          title: "Produk detail — konfirmasi Hapus produk",
          route: "#/products/p-kopi",
          how: "Klik tombol Hapus produk / Hapus di bar aksi.",
          expect:
            "Dialog/sheet Hapus produk? menampilkan peringatan gambar ikut terhapus dan tombol Batal/Hapus.",
        });
        await page.getByRole("button", { name: "Batal" }).first().click();
        await wait(page, 250);
      }
    },
  },

  {
    group: "Produk",
    slug: "product-form-extra",
    async run(page, vp, cap) {
      await go(page, "/products/new", 850);
      await cap({
        group: "Produk",
        slug: "product-new-form",
        title: "Tambah Produk — form kosong",
        route: "#/products/new",
        how: "Buka #/products/new.",
        expect:
          "Form tambah produk kosong dengan section Informasi/Listing/Stok/Kategori/Nama Alternatif/Properti dan footer Batal/Simpan.",
      });
      const nameInput = page.locator(vp.isPhone ? "#phone-product-name" : "#product-name");
      if (await nameInput.count()) {
        await nameInput.fill("Produk Baru");
        await wait(page, 250);
        await cap({
          group: "Produk",
          slug: "product-new-name-preview",
          title: "Tambah Produk — Nama listing mengikuti nama produk",
          route: "#/products/new",
          how: "Ketik 'Produk Baru' di field Nama produk.",
          expect:
            "Field Nama produk terisi; baris 'Nama listing: Produk Baru' pada section Listing ikut berubah.",
        });
      }
      const simpan = page.getByRole("button", { name: "Simpan" }).first();
      if (await simpan.count()) {
        await simpan.click();
        await wait(page, 350);
        await cap({
          group: "Produk",
          slug: "product-new-validation",
          title: "Tambah Produk — error validasi saat Simpan kosong",
          route: "#/products/new",
          how: "Kosongkan form lalu klik Simpan (atau Simpan setelah nama diisi tanpa harga/satuan/lot).",
          expect:
            "Pesan error validasi merah tampil di bawah field (Nama/Harga/Satuan/Jumlah/Modal) tanpa berpindah halaman.",
        });
      }
    },
  },

  {
    group: "Produk",
    slug: "product-gallery-extra",
    async run(page, vp, cap) {
      await go(page, "/products/p-kopi/image", 850);
      await cap({
        group: "Produk",
        slug: "product-image-empty",
        title: "Produk — tab Gambar kosong",
        route: "#/products/p-kopi/image",
        how: "Buka tab Gambar produk yang belum punya gambar.",
        expect:
          "Preview kosong, strip thumbnail hanya berisi tile Tambah (dan teks Belum ada gambar di phone), tombol panah nonaktif.",
      });
      const input = page.locator('input[type="file"]').first();
      if (await input.count()) {
        await input.setInputFiles({
          name: "contoh.png",
          mimeType: "image/png",
          buffer: Buffer.from(
"iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAu0lEQVR4nO3awQnCUBBAQZX0YCtaQhpOSkgr2kUqkAd+JQoz94Xlscc935bHidcuRy/w6wQKAgWBgkBBoCBQECgIFAQKAgWBgkBBoCBQmEaGt/n6qT2+6r4+3551QUGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoChaH/oJG/m3/hgoJAQaAgUBAoCBQECgIFgYJAQaAgUBAoCBQECjsqBQczg54DiwAAAABJRU5ErkJggg==",
            "base64",
          ),
        });
        await wait(page, 650);
        await cap({
          group: "Produk",
          slug: "product-image-draft",
          title: "Produk — draft gambar ditambahkan",
          route: "#/products/p-kopi/image",
          how: "Pilih file PNG kecil lewat tile Tambah gambar.",
          expect:
            "Draft thumbnail berbingkai merah muncul di strip, preview menampilkan gambar, dan tombol/pill Belum disimpan + Simpan/Batal tersedia.",
        });
        await page.getByRole("link", { name: "Info", exact: true }).first().click();
        await wait(page, 450);
        await cap({
          group: "Produk",
          slug: "product-image-leave-blocker",
          title: "Produk — dialog blocker gambar belum disimpan",
          route: "#/products/p-kopi/image",
          how: "Setelah menambah draft, klik tab Info untuk pindah halaman.",
          expect:
            "Dialog/sheet Gambar belum disimpan muncul dengan pilihan Batal/Buang/Simpan; navigasi tertahan.",
        });
      }
    },
  },

  {
    group: "Kombo",
    slug: "combos-extra",
    async run(page, vp, cap) {
      await go(page, "/combos", 850);
      await cap({
        group: "Kombo",
        slug: "combos-default",
        title: "Kombo — daftar default",
        route: "#/combos",
        how: "Buka daftar Kombo sebagai admin.",
        expect:
          "Daftar kombo dengan kartu Paket Kopi Hemat (Aktif) dan Paket Lama (Nonaktif); desktop punya toggle tabel, phone memakai kartu + FAB Buat combo.",
      });
      const search = page.locator('input[type="search"]').first();
      if (await search.count()) {
        await search.fill("Kopi");
        await wait(page, 450);
        await cap({
          group: "Kombo",
          slug: "combos-search",
          title: "Kombo — hasil pencarian 'Kopi'",
          route: "#/combos",
          how: "Ketik 'Kopi' di pencarian kombo.",
          expect: "Daftar kombo tersaring menampilkan Paket Kopi Hemat yang cocok.",
        });
      }
      await go(page, "/combos/new", 850);
      const comboName = page.getByPlaceholder(/Paket Kopi Hemat|Nama combo|Nama kombo/i).first();
      await cap({
        group: "Kombo",
        slug: "combo-new-empty",
        title: "Kombo baru — form kosong",
        route: "#/combos/new",
        how: "Buka #/combos/new.",
        expect:
          "Form nama kombo kosong, section listing/tambahan belum berisi, footer total dan Simpan nonaktif.",
      });
      const listingSearch = page.getByPlaceholder("Cari listing...").first();
      if (await listingSearch.count()) {
        await listingSearch.fill("Kopi");
        await wait(page, 450);
        const add = page.getByRole("button", { name: /Tambah Kopi Susu Botol/ }).first();
        if (await add.count()) {
          await add.click();
          await wait(page, 450);
          await cap({
            group: "Kombo",
            slug: "combo-new-listing-added",
            title: "Kombo baru — satu listing ditambahkan",
            route: "#/combos/new",
            how: "Cari 'Kopi' di Cari listing, lalu klik Tambah Kopi Susu Botol.",
            expect:
              "Komponen Kopi Susu Botol muncul di daftar kombo dengan kontrol jumlah/diskon/hapus; footer total dan Simpan aktif.",
          });
        }
      }
      await go(page, "/combos/combo-lama", 800);
      await cap({
        group: "Kombo",
        slug: "combo-inactive-detail",
        title: "Kombo — detail Paket Lama (Nonaktif)",
        route: "#/combos/combo-lama",
        how: "Buka #/combos/combo-lama.",
        expect:
          "Form Paket Lama tampil; status aktif/nonaktif berada di dalam sheet/dialog Pengaturan combo, sementara komponen dan footer Simpan/Hapus tampil di form.",
      });
    },
  },

  {
    group: "Biaya Lainnya",
    slug: "extras-extra",
    async run(page, vp, cap) {
      await go(page, "/extras", 800);
      const search = page.getByPlaceholder(vp.isPhone ? "Cari biaya..." : "Cari...");
      await search.fill("zzzz");
      await wait(page, 450);
      await cap({
        group: "Biaya Lainnya",
        slug: "extras-search-empty",
        title: "Biaya Lainnya — pencarian tanpa hasil",
        route: "#/extras?q=zzzz",
        how: "Ketik 'zzzz' di kolom Cari.",
        expect:
          "Phone menampilkan PhoneEmptyState Tidak ada biaya yang cocok; desktop mempertahankan header tabel dengan body kosong dan kontrol pencarian tetap tampil.",
      });
      await go(page, "/extras/new", 750);
      await cap({
        group: "Biaya Lainnya",
        slug: "extra-new-form",
        title: "Tambah biaya lainnya — form kosong",
        route: "#/extras/new",
        how: "Buka #/extras/new.",
        expect: "Form Detail biaya kosong dengan field Nama/Jenis/Nilai/Dual dan tombol Simpan/Batal.",
      });
      const name = page.getByPlaceholder(/Ongkir, Biaya kemasan/).first();
      if (await name.count()) {
        await name.fill("Parkir");
        await wait(page, 200);
        if (vp.isPhone) {
          const jenis = page.getByRole("group", { name: "Jenis" }).getByRole("button", { name: "Angka", exact: true });
          if (await jenis.count()) {
            await jenis.click();
            await wait(page, 200);
          }
        }
        const nilai = page.getByPlaceholder("0").first();
        if (await nilai.count()) {
          await nilai.fill("3000");
          await wait(page, 250);
        }
        await cap({
          group: "Biaya Lainnya",
          slug: "extra-new-filled-details",
          title: "Tambah biaya lainnya — field terisi",
          route: "#/extras/new",
          how: "Pilih Jenis Angka (phone) lalu isi Nama 'Parkir' dan Nilai 3000.",
          expect: "Form menampilkan Parkir dengan Jenis Angka, Nilai Rp3.000, dan tombol Simpan aktif.",
        });
      }
      await go(page, "/extras/e-ongkir", 750);
      await cap({
        group: "Biaya Lainnya",
        slug: "extra-edit-ongkir",
        title: "Edit biaya lainnya — Ongkir",
        route: "#/extras/e-ongkir",
        how: "Buka #/extras/e-ongkir.",
        expect: "Form edit Ongkir berisi nilai 5.000 bertipe Angka dan tombol Hapus biaya.",
      });
    },
  },

  {
    group: "Kategori",
    slug: "categories-extra",
    async run(page, vp, cap) {
      await go(page, "/categories", 750);
      await cap({
        group: "Kategori",
        slug: "categories-default",
        title: "Kategori — daftar default",
        route: "#/categories",
        how: "Buka Kategori sebagai admin.",
        expect:
          "Daftar Minuman/Makanan/Sembako/Kebersihan dengan input nama dan tombol aksi; phone memiliki FAB Tambah Kategori.",
      });
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Kategori" : "Tambah", exact: !vp.isPhone }).click();
      await wait(page, 300);
      const dialog = page.getByRole("dialog");
      await cap({
        group: "Kategori",
        slug: "categories-add-dialog-open",
        title: "Kategori — dialog Tambah Kategori",
        route: "#/categories",
        how: "Klik tombol Tambah Kategori/Tambah.",
        expect:
          "Dialog/sheet tambah kategori terbuka dengan input Nama (phone: label Nama kategori), deskripsi contoh, dan tombol Batal/Tambah; tombol aktif dan validasi nama terjadi saat submit.",
      });
      const input = dialog.locator("input").first();
      if (await input.count()) {
        await input.fill("Minuman Dingin");
        await wait(page, 200);
        await cap({
          group: "Kategori",
          slug: "categories-add-dialog-filled",
          title: "Kategori — dialog Tambah Kategori terisi",
          route: "#/categories",
          how: "Ketik 'Minuman Dingin' di input Nama.",
          expect: "Input terisi dan tombol Tambah menjadi aktif.",
        });
      }
      await closeSheet(page);
      if (vp.isPhone) {
        const del = page.getByRole("button", { name: /Hapus Minuman/ }).first();
        if (await del.count()) {
          await del.click();
          await wait(page, 300);
          await cap({
            group: "Kategori",
            slug: "categories-delete-confirm",
            title: "Kategori phone — konfirmasi Hapus kategori",
            route: "#/categories",
            how: "Ketuk tombol Hapus pada kategori Minuman.",
            expect: "Sheet Hapus kategori? menampilkan nama kategori dan tombol Batal/Hapus.",
          });
          await page.getByRole("button", { name: "Batal" }).click();
          await wait(page, 250);
        }
      }
    },
  },

  {
    group: "Riwayat",
    slug: "records-extra",
    async run(page, vp, cap) {
      await go(page, "/records", 800);
      const keluar = page.getByRole("button", { name: "Keluar", exact: true });
      if (await keluar.count()) {
        await keluar.first().click();
        await wait(page, 450);
        await cap({
          group: "Riwayat",
          slug: "records-mode-out",
          title: "Riwayat — mode Keluar aktif",
          route: "#/records?mode=outcoming",
          how: "Klik segmen Keluar di Riwayat.",
          expect:
            "Daftar menampilkan transaksi keluar/pembelian; segmen Keluar tersorot aktif.",
        });
        await page.getByRole("button", { name: "Masuk", exact: true }).first().click();
        await wait(page, 350);
      }
      const filter = page.getByRole("button", { name: /^Filter/ }).first();
      if (await filter.count()) {
        await filter.click();
        await wait(page, 350);
        await cap({
          group: "Riwayat",
          slug: "records-filter-open",
          title: "Riwayat — dialog/sheet Kategori Pembayaran",
          route: "#/records",
          how: "Klik tombol Filter di header Riwayat.",
          expect:
            "Dialog/sheet Kategori Pembayaran menampilkan grup metode Tunai/QRIS/Transfer, pill varian, dan footer/tombol selesai.",
        });
        await closeSheet(page);
      }
      const sortTotal = page.getByRole("button", { name: /Total|Urutkan menurut Total/i }).first();
      if (await sortTotal.count()) {
        await sortTotal.click();
        await wait(page, 350);
        await cap({
          group: "Riwayat",
          slug: "records-sort-total",
          title: "Riwayat — urut berdasarkan Total",
          route: "#/records",
          how: "Klik tombol/header Total untuk mengurutkan.",
          expect: "Daftar terurut menurut total dan header/tombol Total menunjukkan arah aktif.",
        });
      }
      const search = page.getByPlaceholder(vp.isPhone ? "Cari kasir, barang, catatan..." : "Cari...").first();
      if (await search.count()) {
        await search.fill("Kopi");
        await wait(page, 500);
        await cap({
          group: "Riwayat",
          slug: "records-search-query",
          title: "Riwayat — daftar tersaring pencarian 'Kopi'",
          route: "#/records?query=Kopi",
          how: "Ketik 'Kopi' di kolom pencarian Riwayat.",
          expect: "Hanya transaksi yang memuat Kopi yang tampil; tombol hapus pencarian muncul.",
        });
      }
      if (vp.isPhone) {
        const dayTrigger = page.locator('button').filter({ hasText: /2026|Desember|December/ }).first();
        if (await dayTrigger.count()) {
          await dayTrigger.click();
          await wait(page, 350);
          await cap({
            group: "Riwayat",
            slug: "records-day-calendar",
            title: "Riwayat phone — sheet pilih tanggal",
            route: "#/records",
            how: "Ketuk kontrol tanggal pada stepper hari.",
            expect:
              "PhoneCalendar terbuka dengan judul Pilih tanggal, grid hari, tombol bulan/tahun, dan Hari Ini.",
          });
          await closeSheet(page);
        }
      }
    },
  },

  {
    group: "Riwayat",
    slug: "records-search-extra",
    async run(page, vp, cap) {
      await go(page, "/records/search", 800);
      await cap({
        group: "Riwayat",
        slug: "records-search-initial-extra",
        title: "Pencarian Komprehensif — state awal",
        route: "#/records/search",
        how: "Buka #/records/search.",
        expect:
          "Form pencarian dengan rentang tanggal, mode Masuk/Keluar; desktop menampilkan tabel kosong 'Tidak ada yang cocok.', phone menampilkan 'Mulai pencarian'.",
      });
      if (vp.isPhone) {
        await page.getByPlaceholder("Cari nama barang...").fill("Kopi");
        await wait(page, 650);
      } else {
        await page.getByPlaceholder("Cari").fill("Kopi");
        await page.getByRole("button", { name: "Cari transaksi" }).click();
        await wait(page, 650);
      }
      await cap({
        group: "Riwayat",
        slug: "records-search-results-typed",
        title: "Pencarian Komprehensif — hasil untuk 'Kopi'",
        route: "#/records/search?query=Kopi",
        how: "Ketik 'Kopi' lalu submit (desktop) / tunggu debounce (phone).",
        expect:
          "Hasil pencarian menampilkan baris/kartu transaksi yang memuat Kopi lengkap dengan harga, tanggal, qty, dan arah.",
      });
      if (vp.isPhone) {
        await page.getByPlaceholder("Cari nama barang...").fill("zzzz");
        await wait(page, 650);
      } else {
        await page.getByPlaceholder("Cari").fill("zzzz");
        await page.getByRole("button", { name: "Cari transaksi" }).click();
        await wait(page, 650);
      }
      await cap({
        group: "Riwayat",
        slug: "records-search-no-results",
        title: "Pencarian Komprehensif — tidak ada hasil",
        route: "#/records/search?query=zzzz",
        how: "Cari query yang tidak cocok ('zzzz').",
        expect:
          "Desktop menampilkan ' Tidak ada yang cocok.' / phone menampilkan empty state Tidak ada transaksi yang cocok dengan tombol Hapus filter.",
      });
    },
  },

  {
    group: "Riwayat",
    slug: "record-item-extra",
    async run(page, vp, cap) {
      await go(page, "/records/r-sale-1", 850);
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Riwayat",
        slug: "record-detail-scrolled-bottom",
        title: "Detail transaksi — bagian bawah ledger setelah scroll",
        route: "#/records/r-sale-1?tab=detail",
        how: "Buka detail transaksi lalu scroll sampai aksi/pembayaran.",
        expect:
          "Section Pembayaran/Aksi terlihat; desktop shelf/aksi di bawah ledger, phone section flat dengan tombol Bayar Kredit/Edit/Hapus sesuai status.",
      });
      await scrollVisible(page, { top: 0 });
      if (vp.isPhone) {
        const payEdit = page.getByRole("button", { name: "Sunting pembayaran" }).first();
        if (await payEdit.count()) {
          await scrollVisible(page, { ratio: 1 });
          await payEdit.click();
          await wait(page, 350);
          await cap({
            group: "Riwayat",
            slug: "record-payment-edit",
            title: "Detail transaksi phone — sheet Sunting pembayaran",
            route: "#/records/r-sale-1",
            how: "Ketuk ikon pensil Pembayaran.",
            expect:
              "Sheet Sunting pembayaran menampilkan kartu Pembayaran 1..n, method picker, jumlah, tambah metode, dan total/kembalian.",
          });
          await closeSheet(page);
        }
      }
      const edit = page.getByRole("button", { name: "Edit", exact: true }).first();
      if (await edit.count()) {
        await edit.click();
        await wait(page, 350);
        await cap({
          group: "Riwayat",
          slug: "record-edit-open",
          title: "Detail transaksi — dialog/sheet Sunting catatan",
          route: "#/records/r-sale-1",
          how: "Klik tombol Edit di aksi.",
          expect:
            "Dialog/sheet Sunting catatan berisi textarea Catatan, aksi Simpan/Batal, dan bagian Ubah mode admin (phone menampilkan konfirmasi terpisah).",
        });
        if (vp.isPhone) {
          const modeBtn = page.getByRole("button", { name: /^Ubah jadi / }).first();
          if (await modeBtn.count()) {
            await modeBtn.click();
            await wait(page, 300);
            await cap({
              group: "Riwayat",
              slug: "record-mode-confirm",
              title: "Detail transaksi phone — konfirmasi Ubah mode",
              route: "#/records/r-sale-1",
              how: "Di sheet Sunting catatan, klik Ubah jadi Masuk/Keluar.",
              expect:
                "Sheet konfirmasi Ubah jadi ...? muncul dengan peringatan taruhan dan tombol Batal/konfirmasi.",
            });
            await page.getByRole("button", { name: "Batal" }).last().click();
            await wait(page, 200);
          }
        }
        await closeSheet(page);
      }
      const del = vp.isPhone
        ? page.getByRole("button", { name: "Hapus catatan" }).first()
        : page.getByRole("button", { name: "Hapus", exact: true }).first();
      if (await del.count()) {
        await del.click();
        await wait(page, 300);
        await cap({
          group: "Riwayat",
          slug: "record-delete-confirm",
          title: "Detail transaksi — konfirmasi Hapus catatan",
          route: "#/records/r-sale-1",
          how: "Klik tombol Hapus catatan / Hapus.",
          expect:
            "Dialog/sheet Hapus catatan riwayat? menampilkan peringatan permanen dan tombol Batal/Hapus.",
        });
        await page.getByRole("button", { name: "Batal" }).last().click();
        await wait(page, 200);
      }
    },
  },

  {
    group: "Riwayat",
    slug: "record-credit-extra",
    async run(page, vp, cap) {
      await go(page, "/records/r-credit-1", 850);
      await cap({
        group: "Riwayat",
        slug: "record-credit-detail",
        title: "Detail transaksi kredit — r-credit-1",
        route: "#/records/r-credit-1?tab=detail",
        how: "Buka detail transaksi kredit Siti Rahma.",
        expect:
          "Status Kredit dan pembayaran belum dibayar tampil; tombol Bayar Kredit tersedia untuk admin.",
      });
      const bayar = page.getByRole("button", { name: "Bayar Kredit", exact: true }).first();
      if (await bayar.count()) {
        await bayar.click();
        await wait(page, 320);
        await cap({
          group: "Riwayat",
          slug: "record-credit-pay-dialog",
          title: "Detail transaksi kredit — dialog/sheet Bayar Kredit",
          route: "#/records/r-credit-1",
          how: "Klik Bayar Kredit.",
          expect:
            "Dialog/sheet Bayar Kredit berisi field Bayaran, Pembulatan, ringkasan Total/Kembalian, dan tombol Bayar.",
        });
        if (vp.isPhone) {
          await page.getByRole("button", { name: "Batal" }).first().click();
        } else {
          await page.keyboard.press("Escape");
        }
        await wait(page, 250);
      }
      const resi = page.getByRole("tab", { name: "Resi" }).or(page.getByRole("link", { name: "Resi" })).first();
      if (await resi.count()) {
        await resi.click();
        await wait(page, 450);
        await cap({
          group: "Riwayat",
          slug: "record-credit-receipt",
          title: "Detail transaksi kredit — tab Resi",
          route: "#/records/r-credit-1?tab=receipt",
          how: "Klik tab Resi pada transaksi kredit.",
          expect:
            "Struk menampilkan status Kredit tanpa baris Pembayaran/Kembalian; tombol Cetak/Cetak struk tersedia.",
        });
      }
    },
  },

  {
    group: "Laporan",
    slug: "report-extra",
    async run(page, vp, cap) {
      await go(page, "/report", 900);
      await cap({
        group: "Laporan",
        slug: "report-prompt-initial",
        title: "Laporan — state awal belum ada laporan",
        route: "#/report",
        how: "Buka #/report sebagai admin.",
        expect:
          "Desktop: rail kiri berisi rekaman hari ini, panel kanan Belum ada laporan dengan tombol Buat laporan. Phone: daftar kartu Rekaman hari ini dan bottom bar Buat laporan.",
      });
      const create = page.getByRole("button", { name: /Buat laporan/ }).first();
      if (await create.count()) {
        await create.click();
        await wait(page, 1000);
        await cap({
          group: "Laporan",
          slug: "report-after-create",
          title: "Laporan — setelah Buat laporan",
          route: "#/report",
          how: "Klik Buat laporan.",
          expect:
            "Status laporan mulai dibuat; desktop panel kanan menampilkan pilihan rekaman, phone daftar rekaman berubah status/banner.",
        });
      }
      if (vp.isPhone) {
        const card = page.getByRole("button", { name: /Rp/ }).first();
        if (await card.count()) await card.click();
      } else {
        const option = page.getByRole("option").first();
        if (await option.count()) await option.click();
      }
      await wait(page, 550);
      await cap({
        group: "Laporan",
        slug: "report-classifier-open",
        title: "Laporan — classifier rekaman terpilih",
        route: "#/report",
        how: "Pilih rekaman pertama di rail/daftar.",
        expect:
          "Classifier menampilkan identitas rekaman, daftar barang/biaya dengan field Kategori, navigasi Rek. i/n, dan aksi selesai/kembali.",
      });
      const kategori = page.getByRole("combobox", { name: "Kategori" }).or(page.getByLabel("Kategori")).first();
      if (await kategori.count()) {
        await kategori.click();
        await wait(page, 300);
        await cap({
          group: "Laporan",
          slug: "report-classifier-category-open",
          title: "Laporan — combobox Kategori terbuka",
          route: "#/report",
          how: "Klik field Kategori pada salah satu baris.",
          expect:
            "Daftar opsi kategori (dan opsi Tambahkan kategori bila mengetik) terbuka; opsi aktif bisa dipilih.",
        });
        const option = page.getByRole("option", { name: "Jual", exact: true }).first();
        if (await option.count()) {
          await option.click();
          await wait(page, 350);
          await cap({
            group: "Laporan",
            slug: "report-classifier-category-chosen",
            title: "Laporan — kategori baris dipilih",
            route: "#/report",
            how: "Pilih salah satu kategori dari combobox.",
            expect: "Field Kategori menampilkan pilihan dan status baris berubah menjadi chosen/missing sesuai pilihan.",
          });
        } else {
          await page.keyboard.press("Escape");
        }
      }
      if (vp.isPhone) {
        await page.keyboard.press("Escape");
        await wait(page, 200);
        const done = page.getByRole("button", { name: /Simpan klasifikasi/ }).first();
        if (await done.count()) {
          await done.click();
          await wait(page, 450);
        }
      }
      await go(page, "/report?view=laporan&period=week", 950);
      await scrollVisible(page, { top: 0 });
      if (vp.isPhone) {
        const summary = page.locator("details summary").first();
        if (await summary.count()) {
          await summary.click().catch(() => undefined);
          await wait(page, 250);
        }
      }
      await cap({
        group: "Laporan",
        slug: "report-viewer-week",
        title: "Laporan — viewer periode Minggu",
        route: "#/report?view=laporan&period=week",
        how: "Buka #/report?view=laporan&period=week; di phone buka details Pilih hari pada periode ini.",
        expect:
          "Desktop: DayRail menampilkan hari-hari berisi rekaman; phone: ringkasan Total laporan, peringatan baris, daftar hari pada periode Minggu terbuka. (Baris tab periode tidak terlihat pada layout phone saat ini.)",
      });
      await go(page, "/report/categories", 750);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah kategori" : "Tambah", exact: !vp.isPhone }).click();
      await wait(page, 300);
      const dialog = page.getByRole("dialog");
      await cap({
        group: "Laporan",
        slug: "report-categories-add-open",
        title: "Kategori Laporan — dialog/sheet Tambah kategori",
        route: "#/report/categories",
        how: "Buka Kategori Laporan lalu klik Tambah kategori/Tambah.",
        expect: "Form Tambah kategori terbuka dengan input Nama dan tombol Tambah nonaktif saat kosong.",
      });
      const input = dialog.locator("input").first();
      if (await input.count()) {
        await input.fill("Tips");
        await wait(page, 200);
        await cap({
          group: "Laporan",
          slug: "report-categories-add-filled",
          title: "Kategori Laporan — nama 'Tips' diisi",
          route: "#/report/categories",
          how: "Ketik 'Tips' di input Nama.",
          expect: "Input terisi dan tombol Tambah menjadi aktif.",
        });
      }
      await closeSheet(page);
    },
  },

  {
    group: "Uang",
    slug: "money-extra",
    async run(page, vp, cap) {
      await go(page, "/money", 800);
      const add = page.getByRole("button", { name: vp.isPhone ? "Tambah kantong" : "Tambah kantong baru" }).first();
      if (await add.count()) {
        await add.click();
        await wait(page, 320);
        await cap({
          group: "Uang",
          slug: "money-add-pocket-open",
          title: "Uang — dialog/sheet Tambah Kantong terbuka",
          route: "#/money",
          how: "Buka Uang lalu klik tombol Tambah kantong.",
          expect:
            "Dialog/sheet Tambah Kantong Keuangan Baru menampilkan field Nama, deskripsi, dan tombol Tambah.",
        });
        const input = page.getByRole("dialog").locator("input").first();
        if (await input.count()) {
          await input.fill("Dompet Digital");
          await wait(page, 200);
          await cap({
            group: "Uang",
            slug: "money-add-pocket-filled",
            title: "Uang — Tambah Kantong terisi nama",
            route: "#/money",
            how: "Ketik 'Dompet Digital' di field Nama.",
            expect: "Field Nama terisi dan tombol Tambah siap ditekan.",
          });
        }
        await page.getByRole("dialog").getByRole("button", { name: /Batal|Tutup/ }).first().click().catch(async () => {
          await closeSheet(page);
        });
        await wait(page, 200);
      }
    },
  },

  {
    group: "Uang",
    slug: "money-history-extra",
    async run(page, vp, cap) {
      await go(page, "/money/p-cash", 850);
      await cap({
        group: "Uang",
        slug: "money-history-populated",
        title: "Uang — riwayat Kas Toko",
        route: "#/money/p-cash",
        how: "Buka riwayat Kas Toko.",
        expect:
          "Ringkasan dan daftar catatan keuangan Kas Toko; desktop tabel dengan kolom aksi, phone kartu dengan mini stat dan tombol Pengaturan kantong.",
      });
      if (vp.isPhone) {
        const sort = page.getByRole("button", { name: /Urutkan:/ }).first();
        if (await sort.count()) {
          await sort.click();
          await wait(page, 320);
          await cap({
            group: "Uang",
            slug: "money-history-sort-sheet",
            title: "Uang phone — sheet Urutkan catatan",
            route: "#/money/p-cash",
            how: "Klik tombol Urutkan di riwayat kantong.",
            expect: "Sheet Urutkan catatan menampilkan empat opsi urutan dengan opsi aktif ditandai.",
          });
          const option = page.getByRole("button", { name: /Nilai terbesar/ }).first();
          if (await option.count()) {
            await option.click();
            await wait(page, 450);
            await cap({
              group: "Uang",
              slug: "money-history-sorted",
              title: "Uang phone — riwayat diurutkan Nilai terbesar",
              route: "#/money/p-cash",
              how: "Pilih opsi Nilai terbesar.",
              expect: "Daftar catatan berubah urutan dan tombol Urutkan menampilkan label aktif.",
            });
          }
        }
      }
      const settings = page.getByRole("button", { name: vp.isPhone ? "Pengaturan kantong" : /Pengaturan kantong/ }).first();
      if (await settings.count()) {
        await settings.click();
        await wait(page, 320);
        await cap({
          group: "Uang",
          slug: "money-history-settings-open",
          title: "Uang — pengaturan kantong terbuka",
          route: "#/money/p-cash",
          how: "Klik tombol Pengaturan kantong.",
          expect:
            "Dialog/sheet Pengaturan Kantong menampilkan aksi Unggah/Unduh/Hapus Kantong; phone juga field edit nama dan tombol Simpan nama.",
        });
        await closeSheet(page);
      }
      const addEntry = page.getByRole("button", { name: vp.isPhone ? "Tambah catatan" : "Tambah catatan baru" }).first();
      if (await addEntry.count()) {
        await addEntry.click();
        await wait(page, 320);
        await cap({
          group: "Uang",
          slug: "money-history-add-entry-open",
          title: "Uang — dialog/sheet Tambah Catatan Keuangan",
          route: "#/money/p-cash",
          how: "Klik tombol Tambah catatan.",
          expect:
            "Form Tambah Catatan Keuangan Baru menampilkan Nilai, Jenis catatan, Catatan, dan tombol Tambah.",
        });
        const value = page.getByRole("dialog").locator("input").first();
        if (await value.count()) {
          await value.fill("50000");
          await wait(page, 200);
          const catatan = page.getByRole("dialog").locator("textarea").first();
          if (await catatan.count()) await catatan.fill("Setoran kas");
          await cap({
            group: "Uang",
            slug: "money-history-add-entry-filled",
            title: "Uang — Tambah Catatan terisi Nilai 50.000",
            route: "#/money/p-cash",
            how: "Isi Nilai 50000 dan Catatan 'Setoran kas'.",
            expect: "Field Nilai/Catatan terisi dan tombol Tambah siap ditekan.",
          });
        }
        await closeSheet(page);
      }
      if (!vp.isPhone) {
        const entryDel = page.getByRole("button", { name: "Hapus catatan" }).first();
        if (await entryDel.count()) {
          await entryDel.click();
          await wait(page, 320);
          await cap({
            group: "Uang",
            slug: "money-history-delete-entry-confirm",
            title: "Uang desktop — konfirmasi Hapus Catatan",
            route: "#/money/p-cash",
            how: "Klik tombol Hapus catatan pada baris terbaru.",
            expect: "Dialog Hapus Catatan menampilkan detail tanggal/waktu/nilai/catatan dan tombol Batal/Hapus.",
          });
          await page.keyboard.press("Escape");
          await wait(page, 200);
        }
      }
    },
  },

  {
    group: "Utang",
    slug: "debt-extra",
    async run(page, vp, cap) {
      await go(page, "/debt", 800);
      await cap({
        group: "Utang",
        slug: "debt-default",
        title: "Utang — daftar piutang pelanggan",
        route: "#/debt",
        how: "Buka #/debt.",
        expect:
          "Ringkasan Total Utang dan daftar transaksi kredit dengan aksi buka catatan; kartu phone memakai judul catatan rekaman (mis. Belum dibayar/Utang warung).",
      });
      const link = vp.isPhone
        ? page.getByRole("link", { name: /Buka catatan/ }).first()
        : page.getByRole("link", { name: "Buka catatan" }).first();
      if (await link.count()) {
        await link.click();
        await wait(page, 700);
        await cap({
          group: "Utang",
          slug: "debt-open-record",
          title: "Utang — membuka catatan dari daftar utang",
          route: "#/records/r-credit-1?tab=detail",
          how: "Klik tombol/card Buka catatan pada baris utang.",
          expect: "Halaman detail transaksi kredit terbuka dengan tombol Bayar Kredit.",
        });
      }
    },
  },

  {
    group: "Analisis",
    slug: "analytics-extra",
    async run(page, vp, cap) {
      await go(page, "/analytics", 1200);
      const preset30 = page.getByRole("button", { name: "30 hari", exact: true }).first();
      if (await preset30.count()) {
        await preset30.click();
        await wait(page, 900);
        await cap({
          group: "Analisis",
          slug: "analytics-cashflow-30d",
          title: "Analisis Arus kas — preset 30 hari",
          route: "#/analytics?preset=30d",
          how: "Klik preset 30 hari.",
          expect: "Tombol 30 hari aktif, rentang tanggal 30 hari, kartu/grafik diperbarui.",
        });
      }
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Analisis",
        slug: "analytics-cashflow-scrolled",
        title: "Analisis Arus kas — grafik setelah scroll",
        route: "#/analytics",
        how: "Scroll halaman sampai grafik/legenda.",
        expect: "Grafik arus kas dan legenda Omzet/Pengeluaran terlihat.",
      });
      await go(page, "/analytics/profit", 1100);
      await cap({
        group: "Analisis",
        slug: "analytics-profit-default",
        title: "Analisis Laba — tampilan default",
        route: "#/analytics/profit",
        how: "Buka Analisis Laba.",
        expect:
          "Statistik Laba kotor/Rasio laba/Omzet dan grafik laba; panel Penaksiran laba berada di bawah fold pada phone, desktop menampilkannya inline.",
      });
      if (vp.isPhone) {
        await scrollVisible(page, { ratio: 0.85 });
        await wait(page, 250);
        await cap({
          group: "Analisis",
          slug: "analytics-profit-estimate-collapsed",
          title: "Analisis Laba phone — kartu Penaksiran laba terlipat setelah scroll",
          route: "#/analytics/profit",
          how: "Scroll halaman ke kartu Penaksiran laba.",
          expect: "Kartu Penaksiran laba tampil terlipat dengan ringkasan Taksir 10% dari total, maks Rp5.000/baris dan aksi Ubah.",
        });
        const toggle = page.getByRole("button", { name: /Penaksiran laba/ }).first();
        if (await toggle.count()) {
          await toggle.click();
          await wait(page, 350);
          await toggle.evaluate((el) => el.scrollIntoView({ block: "start" }));
          await wait(page, 250);
          await cap({
            group: "Analisis",
            slug: "analytics-profit-estimate-open",
            title: "Analisis Laba phone — panel Penaksiran laba terbuka",
            route: "#/analytics/profit",
            how: "Ketuk header Penaksiran laba / Ubah lalu scroll ke panel.",
            expect: "Panel terbuka menampilkan field Persentase dan Batas per baris serta teks penjelasan.",
          });
        }
      }
      await go(page, "/analytics/products", 1000);
      await cap({
        group: "Analisis",
        slug: "analytics-products-in",
        title: "Analisis Produk — mode Masuk",
        route: "#/analytics/products",
        how: "Buka Analisis Produk (default Masuk).",
        expect:
          "Toggle Masuk aktif, kartu total omzet/laba/produk, pencarian/urutkan, dan daftar produk terlaris.",
      });
      await go(page, "/analytics/time", 1100);
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Analisis",
        slug: "analytics-time-scrolled",
        title: "Analisis Waktu — histogram setelah scroll",
        route: "#/analytics/time",
        how: "Buka Analisis Waktu lalu scroll ke histogram/pola hari.",
        expect: "Histogram jam dan pola hari terlihat dengan window jam 8–21.",
      });
      await go(page, "/analytics/payments", 1000);
      await cap({
        group: "Analisis",
        slug: "analytics-payments-default",
        title: "Analisis Pembayaran — tampilan default",
        route: "#/analytics/payments",
        how: "Buka Analisis Pembayaran.",
        expect: "Ringkasan Lunas/Kredit dan komposisi pembayaran per metode tampil.",
      });
      if (vp.isPhone) {
        const railBtn = page.getByRole("button", { name: "Pembayaran", exact: true }).first();
        if (await railBtn.count()) {
          await railBtn.evaluate((el) => el.scrollIntoView({ inline: "center", block: "nearest" }));
          await wait(page, 250);
          await cap({
            group: "Analisis",
            slug: "analytics-payments-rail-active",
            title: "Analisis phone — tab pertanyaan Pembayaran aktif terlihat",
            route: "#/analytics/payments",
            how: "Geser rail pertanyaan sampai tab aktif Pembayaran terlihat.",
            expect: "Rail pertanyaan bergeser sehingga pill aktif Pembayaran (hitam) tampil penuh di samping Jaringan.",
          });
        }
      }
      await go(page, "/network", 1000);
      await cap({
        group: "Analisis",
        slug: "network-default",
        title: "Jaringan produk — tampilan default",
        route: "#/network",
        how: "Buka #/network.",
        expect:
          "Desktop menampilkan kanvas/jaringan atau error state harness; phone menampilkan state/error Gagal memuat jaringan karena backend graph belum dimock.",
      });
      if (vp.isPhone) {
        const railBtn = page.getByRole("button", { name: "Jaringan", exact: true }).first();
        if (await railBtn.count()) {
          await railBtn.evaluate((el) => el.scrollIntoView({ inline: "center", block: "nearest" }));
          await wait(page, 250);
          await cap({
            group: "Analisis",
            slug: "network-rail-active",
            title: "Jaringan produk phone — tab pertanyaan Jaringan aktif terlihat",
            route: "#/network",
            how: "Geser rail pertanyaan sampai tab aktif Jaringan terlihat.",
            expect:
              "Rail pertanyaan bergeser sehingga pill aktif Jaringan tampil penuh; konten menampilkan state jaringan/error harness.",
          });
        }
      }
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-extra",
    async run(page, vp, cap) {
      await go(page, "/setting", 800);
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Pengaturan",
        slug: "setting-hub-bottom",
        title: "Pengaturan — bagian bawah hub setelah scroll",
        route: "#/setting",
        how: "Buka Pengaturan lalu scroll sampai bawah.",
        expect:
          "Baris pengaturan terbawah, kontrol Mode gelap/Perbesaran (desktop), dan area akun/Keluar terlihat; phone tanpa baris Perbesaran.",
      });
      await scrollVisible(page, { top: 0 });
      await go(page, "/setting/sync", 800);
      const url = page.getByPlaceholder("https://kassir.example.workers.dev").first();
      if (await url.count()) {
        await url.fill("http://sync.contoh.id");
        await page.locator('input[type="password"]').first().fill("kst_contoh_token_rahasia");
        const cek = page.getByRole("button", { name: "Cek", exact: true }).first();
        if (await cek.count()) {
          await cek.click();
          await wait(page, 700);
        }
        await cap({
          group: "Pengaturan",
          slug: "setting-sync-http-error",
          title: "Sinkronisasi — Cek menolak Alamat server http non-lokal",
          route: "#/setting/sync",
          how: "Isi Alamat server http://sync.contoh.id dan token lalu klik Cek.",
          expect:
            "Tombol Cek memvalidasi endpoint dan menampilkan pesan penolakan bahwa http hanya diizinkan untuk server lokal (harus https); isian belum disimpan.",
        });
      }
      await go(page, "/setting/shop", 800);
      const toggler = vp.isPhone
        ? page.getByRole("switch", { name: /Tampilkan Nama Kasir/ }).first()
        : page.getByRole("checkbox", { name: /Tampilkan Nama Kasir/ }).first();
      if (await toggler.count()) {
        await toggler.click();
        await wait(page, 450);
        await cap({
          group: "Pengaturan",
          slug: "setting-shop-cashier-toggled",
          title: "Toko — Tampilkan Nama Kasir dinonaktifkan",
          route: "#/setting/shop",
          how: "Klik kontrol Tampilkan Nama Kasir.",
          expect: "Kontrol berubah tidak tercentang/off dan preferensi tersimpan.",
        });
      }
      await go(page, "/setting/profile", 800);
      await cap({
        group: "Pengaturan",
        slug: "setting-profile-default",
        title: "Pengaturan — Profil",
        route: "#/setting/profile",
        how: "Buka Profil.",
        expect: "Form Nama dan Kata Sandi beserta tombol Simpan masing-masing (desktop dengan sidebar pengaturan).",
      });
      await go(page, "/setting/data", 800);
      await cap({
        group: "Pengaturan",
        slug: "setting-data-default",
        title: "Pengaturan — Data",
        route: "#/setting/data",
        how: "Buka Data.",
        expect: "Panel Cadangan dan awal Unduh/Unggah Data tampil dengan tombol aksi.",
      });
      await scrollVisible(page, { ratio: 1 });
      await wait(page, 250);
      await cap({
        group: "Pengaturan",
        slug: "setting-data-scrolled",
        title: "Pengaturan — Data bagian Unggah Data setelah scroll",
        route: "#/setting/data",
        how: "Scroll halaman Data sampai bawah.",
        expect: "Panel Unggah Data (produk/riwayat) dan catatan token terlihat di atas footer sticky Simpan Cadangan.",
      });
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-dark-extra",
    async run(page, vp, cap) {
      await go(page, "/setting", 800);
      const dark = page.getByRole("switch").first();
      if (await dark.count()) {
        await dark.click();
        await wait(page, 450);
      }
      await go(page, "/products", 850);
      await cap({
        group: "Pengaturan",
        slug: "dark-products",
        title: "Produk — tema gelap",
        route: "#/products",
        how: "Aktifkan Mode gelap di Pengaturan lalu buka Produk.",
        expect: "Seluruh kartu/toolbar produk memakai token tema gelap dengan kontras terjaga.",
      });
      await go(page, "/pos", 900);
      await cap({
        group: "Pengaturan",
        slug: "dark-pos",
        title: "POS — tema gelap",
        route: "#/pos",
        how: "Masih dalam Mode gelap, buka Toko.",
        expect: "Kanvas POS, nav tahap, pencarian, dan footer memakai warna tema gelap.",
      });
    },
  },

  {
    group: "Data master",
    slug: "master-extra",
    async run(page, vp, cap) {
      await go(page, "/cashier", 800);
      await cap({
        group: "Data master",
        slug: "master-cashier-list",
        title: "Kasir — daftar akun",
        route: "#/cashier",
        how: "Buka Kasir sebagai admin.",
        expect:
          "Daftar akun kasir dengan role dan aksi; desktop menampilkan baris input/select, phone kartu dengan FAB Tambah Kasir; akun sendiri read-only.",
      });
      await page.getByRole("button", { name: /Tambah Kasir/ }).click();
      await wait(page, 300);
      await cap({
        group: "Data master",
        slug: "master-cashier-add-open",
        title: "Kasir — dialog/sheet Tambah Kasir",
        route: "#/cashier",
        how: "Klik Tambah Kasir.",
        expect: "Form Tambah Kasir menampilkan field Nama (phone: plus info peran User) dan tombol Batal/Tambahkan.",
      });
      const cInput = page.getByRole("dialog").locator("input").first();
      if (await cInput.count()) {
        await cInput.fill("Kasir Baru");
        await wait(page, 200);
        await cap({
          group: "Data master",
          slug: "master-cashier-add-filled",
          title: "Kasir — form Tambah Kasir terisi",
          route: "#/cashier",
          how: "Ketik 'Kasir Baru' di field Nama.",
          expect: "Input terisi dan tombol Tambahkan aktif.",
        });
      }
      await closeSheet(page);
      await go(page, "/customer", 800);
      await cap({
        group: "Data master",
        slug: "master-customer-list",
        title: "Pelanggan — daftar pelanggan",
        route: "#/customer",
        how: "Buka Pelanggan.",
        expect:
          "Daftar pelanggan dengan Nama/No. Hp; desktop baris input, phone kartu + kolom pencarian dan FAB Tambah Pelanggan.",
      });
      if (vp.isPhone) {
        const cSearch = page.getByLabel("Cari nama atau nomor HP");
        await cSearch.fill("Budi");
        await wait(page, 300);
        await cap({
          group: "Data master",
          slug: "master-customer-search",
          title: "Pelanggan phone — pencarian 'Budi'",
          route: "#/customer",
          how: "Ketik 'Budi' di pencarian pelanggan.",
          expect: "Daftar kartu pelanggan tersaring menampilkan Budi dan tombol hapus pencarian.",
        });
        await cSearch.fill("zzzz");
        await wait(page, 300);
        await cap({
          group: "Data master",
          slug: "master-customer-search-empty",
          title: "Pelanggan phone — pencarian tanpa hasil",
          route: "#/customer",
          how: "Ketik 'zzzz' di pencarian.",
          expect: "Empty state Pelanggan tidak ditemukan dengan deskripsi query; FAB tetap tersedia.",
        });
      }
      await page.getByRole("button", { name: /Tambah Pelanggan/ }).click();
      await wait(page, 300);
      await cap({
        group: "Data master",
        slug: "master-customer-add-open",
        title: "Pelanggan — dialog/sheet Tambah Pelanggan",
        route: "#/customer",
        how: "Klik Tambah Pelanggan.",
        expect: "Form Tambah Pelanggan menampilkan Nama dan No. Hp serta tombol Batal/Tambahkan.",
      });
      await closeSheet(page);
      await go(page, "/method", 800);
      await cap({
        group: "Data master",
        slug: "master-method-list",
        title: "Metode Pembayaran — daftar metode",
        route: "#/method",
        how: "Buka Metode.",
        expect:
          "Desktop tab Transfer/Debit/QRIS dan baris metode bernama; phone chip jenis, kartu metode dengan switch Bawaan, dan FAB Tambah Metode.",
      });
      const qris = vp.isPhone
        ? page.getByRole("button", { name: /QRIS/ }).first()
        : page.getByRole("button", { name: "QRIS", exact: true }).first();
      if (await qris.count()) {
        await qris.click();
        await wait(page, 350);
        await cap({
          group: "Data master",
          slug: "master-method-qris-tab",
          title: "Metode Pembayaran — filter QRIS aktif",
          route: "#/method?method=qris",
          how: "Klik tab/chip QRIS.",
          expect: "Tab/chip QRIS aktif; daftar metode menampilkan metode bertipe QRIS.",
        });
      }
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Metode" : "Tambah", exact: !vp.isPhone }).click();
      await wait(page, 300);
      await cap({
        group: "Data master",
        slug: "master-method-add-open",
        title: "Metode Pembayaran — dialog/sheet Tambah metode",
        route: "#/method",
        how: "Klik Tambah/Tambah Metode.",
        expect: "Form Tambahkan Jenis Pembayaran menampilkan input Nama (phone: plus info jenis aktif) dan tombol Tambah.",
      });
      await closeSheet(page);
      await go(page, "/social", 800);
      await cap({
        group: "Data master",
        slug: "master-social-list",
        title: "Kontak — daftar kontak",
        route: "#/social",
        how: "Buka Kontak.",
        expect:
          "Daftar kontak media sosial berisi WhatsApp/Instagram/Toko Online; desktop baris input, phone kartu dengan tombol Hapus dan FAB Tambah Kontak.",
      });
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Kontak" : "Tambah", exact: !vp.isPhone }).click();
      await wait(page, 300);
      await cap({
        group: "Data master",
        slug: "master-social-add-open",
        title: "Kontak — dialog/sheet Tambah Kontak",
        route: "#/social",
        how: "Klik Tambah/Tambah Kontak.",
        expect: "Form Tambah Kontak menampilkan Nama Kontak dan Isian Kontak serta tombol Batal/Tambah.",
      });
      await closeSheet(page);
    },
  },

  {
    group: "Scroll",
    slug: "scroll-extra",
    async run(page, vp, cap) {
      await go(page, "/products", 900);
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Produk",
        slug: "products-scrolled-bottom",
        title: "Produk — bagian bawah daftar setelah scroll",
        route: "#/products",
        how: "Buka Produk lalu scroll daftar sampai bawah.",
        expect:
          "Pagination dan baris terakhir produk terlihat; FAB tetap melayang di kanan bawah (desktop dan phone).",
      });
      await go(page, "/setting/sync", 850);
      await scrollVisible(page, { ratio: 1 });
      for (const label of ["10 grup data", "Cara kerja sinkronisasi"]) {
        const summary = page.getByText(label, { exact: false }).first();
        if (await summary.count()) {
          await summary.click().catch(() => undefined);
          await wait(page, 200);
        }
      }
      await scrollVisible(page, { ratio: 1 });
      await cap({
        group: "Pengaturan",
        slug: "setting-sync-bottom",
        title: "Sinkronisasi — panel bawah setelah scroll",
        route: "#/setting/sync",
        how: "Buka Sinkronisasi, buka details 10 grup data/Cara kerja sinkronisasi, lalu scroll sampai bawah.",
        expect: "Panel 3 Sinkronisasi Langsung dan daftar 10 grup data serta penjelasan Cara kerja sinkronisasi terlihat.",
      });
      if (vp.isPhone) {
        await go(page, "/report", 900);
        await scrollVisible(page, { ratio: 1 });
        await cap({
          group: "Laporan",
          slug: "report-list-scrolled-bottom",
          title: "Laporan — daftar rekaman digulir ke bawah",
          route: "#/report",
          how: "Buka Laporan lalu scroll daftar rekaman sampai bawah.",
          expect: "Rekaman terakhir dan bottom bar Buat laporan (phone) terlihat.",
        });
      }
    },
  },

  {
    group: "Interaksi",
    slug: "hover-focus-extra",
    async run(page, vp, cap) {
      await go(page, "/products", 850);
      if (vp.isPhone) {
        const search = page.getByPlaceholder(/Cari produk/);
        if (await search.count()) {
          await search.focus();
          await wait(page, 250);
          await cap({
            group: "Produk",
            slug: "products-search-focus",
            title: "Produk phone — fokus pada kolom pencarian",
            route: "#/products",
            how: "Fokuskan kolom Cari produk.",
            expect:
              "Input pencarian menampilkan focus ring dan ikon pencarian; tombol clear belum muncul sampai teks diketik.",
          });
        }
      }
      if (!vp.isPhone) {
        const card = page.locator("article").first();
        if (await card.count()) {
          await hover(card, page);
          await cap({
            group: "Produk",
            slug: "products-card-hover",
            title: "Produk desktop — hover kartu produk",
            route: "#/products",
            how: "Arahkan pointer ke kartu produk pertama.",
            expect: "Kartu produk menampilkan state hover (border/aksen) tanpa mengubah isi.",
          });
        }
      }
      await go(page, "/records", 800);
      if (!vp.isPhone) {
        const first = page.locator("[data-record]").first();
        if (await first.count()) {
          await first.click();
          await wait(page, 350);
        }
        const row = page.locator("[data-record]").nth(1);
        if (await row.count()) {
          await hover(row, page);
          await cap({
            group: "Riwayat",
            slug: "records-row-hover",
            title: "Riwayat desktop — baris terpilih + hover baris transaksi lain",
            route: "#/records",
            how: "Pilih baris pertama agar pane kanan terisi, lalu arahkan pointer ke baris transaksi kedua.",
            expect: "Baris pertama terpilih dan pane kanan menampilkan preview; baris kedua menampilkan highlight hover.",
          });
        }
      }
      await go(page, "/setting", 800);
      if (!vp.isPhone) {
        const row = page.locator("main a, main button").filter({ hasText: /Profil/ }).first();
        if (await row.count()) {
          await hover(row, page);
          await cap({
            group: "Pengaturan",
            slug: "setting-row-hover",
            title: "Pengaturan desktop — hover baris pengaturan",
            route: "#/setting",
            how: "Arahkan pointer ke baris Profil.",
            expect: "Baris pengaturan menampilkan state hover pada kartu/daftar.",
          });
        }
      }
    },
  },

  {
    group: "Riwayat",
    slug: "record-print-extra",
    async run(page, vp, cap) {
      await go(page, "/records/r-sale-1?tab=receipt", 900);
      await cap({
        group: "Riwayat",
        slug: "record-receipt-default",
        title: "Detail transaksi — tab Resi (pratinjau struk)",
        route: "#/records/r-sale-1?tab=receipt",
        how: "Buka #/records/r-sale-1?tab=receipt.",
        expect:
          "Pratinjau struk 400px/phone card dengan header toko, barang, ringkasan pembayaran, dan tombol Cetak/Cetak struk.",
      });
      const print = page.getByRole("button", { name: vp.isPhone ? "Cetak struk" : "Cetak", exact: !vp.isPhone }).first();
      if (await print.count()) {
        await print.click();
        await wait(page, 650);
        await cap({
          group: "Riwayat",
          slug: "record-receipt-print-error",
          title: "Detail transaksi — state error Cetak di harness browser",
          route: "#/records/r-sale-1?tab=receipt",
          how: "Klik tombol Cetak/Cetak struk di tab Resi.",
          expect:
            "Percobaan cetak memunculkan pesan error yang terlihat di bawah header/atas footer; di harness browser perintah printer Tauri tidak dimock.",
        });
      }
    },
  },

  {
    group: "POS / Toko",
    slug: "pos-desktop-payment-flow",
    only: "desktop",
    async run(page, vp, cap) {
      await go(page, "/pos", 900);
      await addSaleLine(page, vp, "Kopi", "Kopi Susu Botol");
      await wait(page, 450);
      const addCell = page.locator("#cell-payment-add").first();
      if (await addCell.count()) {
        await addCell.click();
        await wait(page, 450);
        if (await page.getByRole("dialog").count()) {
          const dlgAmount = page.locator("#payment-amount-0");
          if (await dlgAmount.count()) {
            await dlgAmount.fill("50000");
            await wait(page, 500);
          }
          await cap({
            group: "POS / Toko",
            slug: "pos-desktop-payment-dialog",
            title: "POS desktop — dialog Metode pembayaran dengan tender",
            route: "#/pos?stage=listing",
            how: "Klik sel + pada strip pembayaran, isi Nilai 50000 di baris metode.",
            expect:
              "Dialog Metode pembayaran menampilkan baris metode Tunai dengan nilai Rp50.000, tombol Tambah metode, total alokasi Rp50.000, dan Selesai.",
          });
          const done = page.getByRole("dialog").getByRole("button", { name: "Selesai", exact: true }).first();
          if (await done.count()) {
            await done.click();
            await wait(page, 450);
          }
        }
      }
      if (!(await page.getByRole("dialog").count())) {
        await cap({
          group: "POS / Toko",
          slug: "pos-desktop-payment-filled",
          title: "POS desktop — strip pembayaran terisi tender",
          route: "#/pos?stage=listing",
          how: "Klik sel Nilai pada strip pembayaran, isi 50000, klik di luar editor.",
          expect:
            "Strip bawah menampilkan metode Tunai dengan nilai Rp50.000, kembalian Rp32.000, dan tombol Bayar aktif.",
        });
      }
      const alreadyComplete = await page.getByRole("dialog").getByText("Pembayaran berhasil").count();
      if (!alreadyComplete) {
        const bayar = page.getByRole("button", { name: "Bayar", exact: true }).first();
        if (await bayar.count() && !(await bayar.isDisabled())) {
          await bayar.click();
          await wait(page, 900);
        }
      }
      if (await page.getByRole("dialog").getByText("Pembayaran berhasil").count()) {
        await cap({
          group: "POS / Toko",
          slug: "pos-desktop-complete-dialog",
          title: "POS desktop — dialog Pembayaran berhasil",
          route: "#/pos?stage=listing",
          how: "Tekan Bayar setelah tender cukup.",
          expect:
            "Dialog Pembayaran berhasil menampilkan ringkasan pembayaran/kembalian dan tombol Batalkan/Lihat detail/Cetak.",
        });
      }
    },
  },

];
