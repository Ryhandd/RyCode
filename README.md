# RyCode

Editor kode ringan untuk pemula. Tauri v2 + Rust backend, Vanilla JS + CodeMirror 6 frontend.

## Fitur
- Panel file: buka folder, buat file/folder baru, ganti nama, hapus (klik kanan atau tombol di atas panel)
- Tab editor dengan tanda belum disimpan, peringatan sebelum menutup tab/aplikasi
- Warna sintaks untuk JS/TS, HTML, CSS, JSON, Markdown, Python, Rust (dimuat hanya saat dibutuhkan)
- Cari file cepat (Ctrl+P), cari & ganti di file (Ctrl+F)
- Terminal bawaan dengan tombol Stop, Bersihkan, dan riwayat perintah
- Tema gelap & terang yang nyaman di mata (tombol di status bar)

## Dev
Prasyarat: Node 20+, Rust stable, [dependensi Tauri](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run icon
npm run app:dev
```

## Build
```bash
./build.sh
```
Installer ada di `src-tauri/target/release/bundle/`.

GitHub Actions:
- Setiap push ke `main` dan setiap Pull Request: build di Windows, macOS, Linux. Installer bisa diunduh dari tab **Actions** → run → **Artifacts**.
- Push tag `v*` (mis. `git tag v0.2.0 && git push origin v0.2.0`): build + GitHub Release (draft).

## Pintasan
Ctrl+O buka folder · Ctrl+N file baru · Ctrl+S simpan · Ctrl+Shift+S simpan semua · Ctrl+P cari file · Ctrl+W tutup tab · Ctrl+\` terminal · F2 ganti nama · F1 semua pintasan
