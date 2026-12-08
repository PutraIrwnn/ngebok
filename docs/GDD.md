# Game Design Document (GDD): NGEBOK

Dokumen ini berisi spesifikasi aturan main, mekanika inti, *edge cases*, sistem skor, dan panduan struktur data untuk permainan kartu remi tradisional **Ngebok** (versi PC). Dokumen ini dirancang agar siap diimplementasikan oleh *AI coding agent*.

---

## 1. Ringkasan Permainan
* **Nama Game:** Ngebok
* **Jumlah Pemain:** 4 Pemain (1 Player vs 3 Bot AI, atau Multiplayer)
* **Jenis Dek:** 2 Dek Kartu Remi Standar (104 kartu) + 4 Joker Bawaan = **108 Kartu**
* **Tujuan Utama:** Menghabiskan seluruh 21 kartu di tangan secepat mungkin untuk mendapatkan bonus pengurangan poin (-50), serta menghindari akumulasi poin kalah mencapai batas target (default: **150 poin**).

---

## 2. Setup & Pembagian Kartu
1. **Kocok & Bagi:** Dari 108 kartu, masing-masing dari 4 pemain dibagikan **21 kartu** secara tertutup (total **84 kartu** dibagikan).
2. **Tumpukan Sisa (Tanpa Cangkul):** Sisa **24 kartu** diletakkan tertutup di meja. Permainan ini **tidak menggunakan sistem ambil/cangkul kartu**; pemain hanya bermain menggunakan 21 kartu awalnya.
3. **Penentuan Kartu "Poh" (*Wildcard*):**
   * **1 kartu paling atas** dari tumpukan sisa 24 kartu dibuka menghadap ke atas sebagai **patokan Poh** untuk ronde tersebut.
   * Kartu patokan ini hanya berfungsi sebagai indikator (tidak ikut dimainkan).
   * **Efek Poh:** Semua kartu di tangan pemain yang memiliki **angka/nilai (`rank`) sama** dengan kartu patokan Poh (berlaku untuk semua logo/kembang) otomatis berstatus sebagai **Wildcard / Joker**, sejajar dengan 4 kartu Joker fisik bawaan dek.

---

## 3. Fase Pembuka (*Opening Phase*) & Aturan "Bute"
Sebelum giliran normal dimulai, setiap pemain harus melewati fase pembukaan:
* **Syarat Pembuka:** Pemain wajib menurunkan minimal satu rangkaian **Seri (*Run*) sekembang** dengan panjang **minimal 4 kartu** (boleh lebih panjang, misalnya `A-2-3-4-5-6-7`).
  * Kartu **Poh** dan **Joker** **diperbolehkan** untuk melengkapi seri pembuka ini (contoh: `4-5-[Poh]-7` sekop).
* **Hukuman "Bute" (Gagal Buka):**
  * Jika pemain tidak memiliki satu pun kombinasi Seri minimal 4 kartu sekembang di tangan, pemain tersebut dinyatakan **Bute**.
  * Pemain yang terkena *Bute* **gugur dari ronde berjalan** (tidak ikut bermain di ronde tersebut) dan otomatis dikenakan penalti skor **+50 poin**.
  * Sisa pemain yang lolos pembukaan melanjutkan permainan (bermain bertiga atau berdua).
* **Edge Case (Semua Bute):** Jika keempat pemain secara bersamaan terkena *Bute* (tidak ada satu pun yang bisa buka), ronde otomatis dibatalkan dan dilakukan **kocok ulang (*redeal*)** tanpa penalti.

---

## 4. Urutan Giliran & Aksi Permainan
* **Urutan Jalan:** Giliran pertama dimulai dari **Pengocok Kartu (*Dealer*)** (atau pemain aktif berikutnya searah jarum jam jika *Dealer* terkena *Bute*), lalu berputar searah jarum jam.
* **Batasan Giliran:** Setiap pemain hanya diperbolehkan melakukan **1 aksi per giliran**.
* **Permanensi Meja:** Seluruh kartu (termasuk Poh dan Joker) yang sudah diturunkan ke meja bersifat **permanen**—tidak dapat ditarik kembali ke tangan atau ditukar dengan kartu asli.

### Pilihan Aksi (Pilih 1 per Giliran):

#### Aksi A — Turun Kombinasi Baru (*New Meld*, Minimal 3 Kartu)
Pemain menurunkan kombinasi kartu baru dari tangan ke meja:
1. **Seri (*Run*):** Minimal **3 kartu** berurutan dengan **kembang/logo yang sama** (boleh lebih panjang dari 3 kartu).
   * **Aturan As (Non-Wrapping):** Urutan dilarang memutar (`K-A-2` **tidak sah**).
   * **As Bawah (`A-2-3-4`):** Sah jika dimulai dari As bawah, selanjutnya hanya bisa disambung ke atas (`5, 6, 7...`).
   * **As Atas (`10-J-Q-K-A`):** Sah, namun begitu rangkaian menyentuh As atas, ujung tersebut langsung **terkunci/mati (*locked*)**.
2. **Kembar (*Set / Tris*):** Minimal **3 kartu** dengan **angka/nilai (`rank`) yang sama**, bebas kembang/logo (contoh: `4-4-4`, `4-4-4-4`, dst.).
   * **Aturan Wajib *All-In* Kartu Kembar:** Jika pemain menurunkan kartu kembar dengan angka tertentu, pemain **wajib mengeluarkan seluruh kartu asli dengan angka tersebut** yang ada di tangannya sekaligus. Dilarang menyisakan walau 1 lembar kartu asli dengan angka yang sama di tangan.
3. **Pemakaian Wildcard (Poh / Joker):** Bebas digunakan tanpa batas rasio minimal kartu asli (contoh sah: 1 kartu `6` asli + 2 kartu Poh = `6-6-6`).

#### Aksi B — Tempel ke Kombinasi di Meja (*Laying Off*)
Pemain menempelkan kartu dari tangan ke kombinasi yang sudah terbuka di meja:
1. **Tempel ke Seri (*Run*):**
   * Boleh menempelkan **1 kartu** atau **beberapa kartu berurutan sekaligus** dalam 1 aksi ke ujung seri yang masih terbuka (contoh: meja ada `2-3-4-5` keriting, pemain langsung menempel `6-7` keriting).
   * **Aturan *Self-Lock* (Wajib Disentuh Lawan):** Pemain **dilarang** menempelkan kartu miliknya sendiri ke rangkaian Seri yang ia buka sendiri **sebelum ada minimal 1 pemain lain** yang menempelkan kartu ke rangkaian tersebut (`isTouchedByOther === true`).
2. **Tempel ke Kembar (*Set*):**
   * Boleh menempelkan kartu dengan angka yang sama ke tumpukan Kembar mana pun yang sudah ada di meja.
   * **Tanpa Batas Maksimal:** Tumpukan kembar tidak dibatasi maksimal 4 kartu; pemain lain tetap boleh ikut menempel selama memiliki angka yang sama (bisa mencapai 5, 6, 7, 8 kartu asli + wildcard).
   * **Aturan Wajib *All-In* Berlaku:** Jika pemain memiliki lebih dari 1 kartu asli dengan angka tersebut di tangannya (misal pegang dua kartu `4`), **wajib dikeluarkan semuanya sekaligus** dalam giliran tersebut (tidak boleh dicicil satu per satu).

#### Aksi C — Buang 1 Kartu Mati (*Discard Dead Card*)
* **Syarat Mutlak:** Hanya aktif dan diperbolehkan jika sistem memverifikasi bahwa pemain **benar-benar buntu total** (tidak memiliki satu pun langkah legal pada Aksi A maupun Aksi B).
* Pemain memilih **1 kartu** dari tangan untuk dibuang ke tumpukan **Kartu Mati (*Deadwood*)** pribadinya. Kartu mati bersifat tertutup/disisihkan dan tidak dapat dimainkan lagi.

---

## 5. Akhir Ronde & Sistem Perhitungan Skor

### Kondisi Berakhirnya Ronde
1. **Kemenangan Murni:** Ronde langsung berhenti seketika saat **salah satu pemain berhasil menghabiskan seluruh kartu di tangannya** melalui Aksi A atau Aksi B.
2. **Buntu Total (*Stalemate*):** Jika seluruh pemain aktif menghabiskan kartunya karena terpaksa membuang kartu mati semua tanpa ada yang menang murni, ronde berakhir.

### Tabel Poin Akhir Ronde
| Status / Jenis Kartu | Nilai Poin |
| :--- | :--- |
| **Pemenang Murni** (Kartu tangan habis duluan) | **-50 poin** *(hangus jika stalemate)* |
| **Pemain Kena *Bute*** (Gagal buka seri awal) | **+50 poin** |
| **Kartu Angka (`2` – `10`)** *(sisa tangan + kartu mati)* | **Sesuai nilai angkanya** (`2` = 2, ..., `10` = 10) |
| **Kartu `J`, `Q`, `K`, `A`** *(sisa tangan + kartu mati)* | **10 poin** per lembar |
| **Kartu `Joker` & `Poh`** *(sisa tangan + kartu mati)* | **10 poin** per lembar |

---

## 6. Akumulasi Skor & Siklus Pengocok Kartu (*Dealer*)
* **Target Batas Poin:** Akumulasi poin dihitung terus dari ronde ke ronde hingga menyentuh batas target (default: **150 poin**, disarankan dapat dikonfigurasi di menu pengaturan: 100 / 150 / 200).
* **Penentuan Pengocok (*Dealer*) Ronde Berikutnya:**
  * **Fase Normal (Belum ada yang tembus 150):** Pemain dengan **akumulasi poin tertinggi** (paling kalah) di akhir ronde otomatis menjadi pengocok kartu di ronde berikutnya.
  * **Fase Pengocok Tetap (Sudah ada yang tembus $\ge 150$):** Pemain pertama yang akumulasi poinnya mencapai atau melewati **150 poin** terkunci statusnya sebagai **Pengocok Tetap** untuk ronde-ronde selanjutnya, **sampai ada pemain lain yang ikut mencapai/melewati 150 poin** (baru posisi pengocok berpindah ke pemain baru tersebut).

---

## 7. Panduan Struktur Data (*Implementation Notes untuk AI Agent*)

```json
{
  "Card": {
    "id": "string (unique per 108 cards)",
    "suit": "SPADES | HEARTS | CLUBS | DIAMONDS | JOKER",
    "rank": "A | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | J | Q | K | JOKER",
    "isWildcard": "boolean (true if JOKER or rank === currentPohRank)",
    "pointValue": "number (2-10 for number cards, 10 for J/Q/K/A/JOKER/POH)"
  },
  "TableMeld": {
    "id": "string",
    "type": "RUN | SET",
    "ownerId": "string (playerId who created the meld)",
    "isTouchedByOther": "boolean (default false; true once another player lays off)",
    "isLockedHigh": "boolean (true if RUN reaches High Ace)",
    "cards": "Card[]"
  },
  "PlayerState": {
    "id": "string",
    "hand": "Card[]",
    "deadCards": "Card[]",
    "isBute": "boolean",
    "totalScore": "number",
    "hasReachedTargetLimit": "boolean"
  }
}
```