# QC Replanting Sync

MVP aplikasi responsif/PWA untuk inspeksi Quality Control replanting. Struktur form dan bobot penilaian diambil dari workbook `202610_QC REPLANTING REV. 4.xlsx`.

## Fitur MVP

- Form mobile-friendly untuk Land Clearing, Land Preparation, Pra Tanam, Tanam, dan Kesehatan Tanaman.
- Pencatatan jalur/baris sampling di setiap inspeksi.
- Perhitungan nilai berbobot dan kategori Very Poor sampai Very Good.
- Dashboard dan riwayat inspeksi untuk web/supervisor.
- Sinkronisasi terpusat melalui Cloudflare Worker + D1.
- Queue offline di perangkat yang otomatis dikirim ulang saat koneksi kembali.
- PWA installable dari browser mobile.

## Deploy GitHub + Cloudflare

1. Buat database D1, misalnya `qc-replanting-db`, lalu simpan `database_id`-nya.
2. Tambahkan GitHub Actions secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, dan `D1_DATABASE_ID`.
3. Push repository ini ke GitHub. Workflow `.github/workflows/deploy.yml` akan build, apply migration D1, dan deploy Worker.
4. Untuk local preview, gunakan `D1_DATABASE_ID=00000000-0000-0000-0000-000000000000 npm run dev`.

Production tetap membutuhkan `D1_DATABASE_ID` dari database Cloudflare yang Anda buat; jangan taruh token di source code.
