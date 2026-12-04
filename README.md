<div align="center">

<img src="app-icon.png" alt="Logo RyCode" width="120" height="120">

# RyCode

**Editor kode yang ringan, cepat, dan ramah untuk pemula.**

Buka folder, tulis kode, lalu jalankan perintah di terminal bawaan. Semuanya ada di satu jendela tanpa pengaturan yang rumit.

[![Build](https://github.com/Ryhandd/RyCode/actions/workflows/build.yml/badge.svg)](https://github.com/Ryhandd/RyCode/actions/workflows/build.yml)
[![Rilis terbaru](https://img.shields.io/github/v/release/Ryhandd/RyCode?label=rilis&color=2c8a7b)](https://github.com/Ryhandd/RyCode/releases)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-62b6a6)
![Dibuat dengan Tauri](https://img.shields.io/badge/dibuat%20dengan-Tauri%202-24c8db)

[**Unduh**](#-unduh) · [Fitur](#-fitur) · [Cara pakai](#-cara-pakai) · [Pintasan](#%EF%B8%8F-pintasan-keyboard) · [Untuk developer](#%EF%B8%8F-untuk-developer)

<br>

<img src="docs/screenshot-dark.png" alt="Tampilan RyCode dengan tema gelap" width="860">

</div>

---

## ✨ Fitur

| | |
|---|---|
| 🪶 **Ringan** | Dibangun di atas Tauri dan Rust, jadi ukuran installer kecil dan pemakaian RAM jauh lebih hemat dibanding editor berbasis Electron. |
| 📁 **Panel file** | Buka folder proyek, lalu buat, ganti nama, atau hapus file dan folder lewat tombol atau klik kanan. |
| 🎨 **Warna sintaks** | JavaScript, TypeScript, HTML, CSS, JSON, Markdown, Python, dan Rust. Dukungan bahasa hanya dimuat saat dibutuhkan. |
| 🗂️ **Tab editor** | Banyak file sekaligus, ada tanda file yang belum disimpan dan peringatan sebelum menutup tab atau aplikasi. |
| 🔎 **Cari cepat** | `Ctrl+P` untuk membuka file berdasarkan nama, `Ctrl+F` untuk cari dan ganti teks di dalam file. |
| 💻 **Terminal bawaan** | Jalankan `npm`, `python`, `git`, dan perintah lain langsung dari folder proyek, lengkap dengan tombol **Stop** dan riwayat perintah. |
| 🌗 **Tema gelap & terang** | Warna lembut yang nyaman untuk mata. Mengikuti tema sistem, dan bisa diganti kapan saja. |
| 🧭 **Ramah pemula** | Layar sambutan dengan langkah awal dan daftar pintasan dalam bahasa Indonesia (tekan `F1`). |

<div align="center">
<img src="docs/screenshot-light.png" alt="Tampilan RyCode dengan tema terang" width="860">
</div>

## 📥 Unduh

Ambil installer terbaru di halaman **[Releases](https://github.com/Ryhandd/RyCode/releases)**:

| Sistem operasi | File yang diunduh |
|---|---|
| **Windows** 10/11 | `RyCode_x.y.z_x64-setup.exe` (disarankan) atau `.msi` |
| **macOS** (Apple Silicon) | `RyCode_x.y.z_aarch64.dmg` |
| **Linux** | `.AppImage` (semua distro), `.deb` (Ubuntu/Debian), atau `.rpm` (Fedora) |

> [!NOTE]
> **Windows:** jika muncul peringatan SmartScreen, klik **More info → Run anyway**.
> **macOS:** jika aplikasi diblokir, klik kanan ikon RyCode lalu pilih **Open**.
> Peringatan ini muncul karena aplikasi belum ditandatangani dengan sertifikat berbayar.

## 🚀 Cara pakai

1. **Buka folder** proyek dengan tombol **Buka Folder** atau `Ctrl+O`. Isinya akan muncul di panel kiri.
2. **Klik file** untuk membukanya. Klik kanan untuk membuat file atau folder baru, mengganti nama, atau menghapus.
3. **Tulis kode**, lalu simpan dengan `Ctrl+S`. Titik pada tab berarti file belum disimpan.
4. **Jalankan perintah** di terminal bagian bawah, misalnya `npm install` atau `python main.py`. Tekan **Stop** untuk menghentikannya.

## ⌨️ Pintasan keyboard

| Pintasan | Fungsi | | Pintasan | Fungsi |
|---|---|---|---|---|
| `Ctrl+O` | Buka folder | | `Ctrl+F` | Cari & ganti di file |
| `Ctrl+N` | File baru | | `Ctrl+/` | Jadikan komentar |
| `Ctrl+S` | Simpan | | `Ctrl+D` | Pilih kata yang sama berikutnya |
| `Ctrl+Shift+S` | Simpan semua | | `Alt+↑/↓` | Pindahkan baris |
| `Ctrl+P` | Cari & buka file | | `Ctrl+Space` | Saran kode |
| `Ctrl+W` | Tutup tab | | `F2` | Ganti nama file |
| ``Ctrl+` `` | Tampil/sembunyi terminal | | `F1` | Semua pintasan |

Di macOS, gunakan `Cmd` sebagai ganti `Ctrl`.

## 🛠️ Untuk developer

**Teknologi:** [Tauri 2](https://tauri.app) + Rust untuk backend, Vanilla JavaScript + [CodeMirror 6](https://codemirror.net) untuk antarmuka, dan [Vite](https://vitejs.dev) untuk bundling.

**Prasyarat:** Node.js 20+, Rust stable, dan [dependensi sistem Tauri](https://v2.tauri.app/start/prerequisites/).

```bash
git clone https://github.com/Ryhandd/RyCode.git
cd RyCode
npm install
npm run icon      # buat ikon aplikasi dari app-icon.png
npm run app:dev   # jalankan dalam mode pengembangan
```

Build installer untuk sistem kamu sendiri:

```bash
./build.sh        # hasil ada di src-tauri/target/release/bundle/
```

<details>
<summary><b>Struktur proyek</b></summary>

```text
RyCode/
├── index.html              # kerangka antarmuka
├── src/
│   ├── main.js             # editor, panel file, terminal, pintasan
│   └── style.css           # tema gelap & terang
├── src-tauri/
│   ├── src/main.rs         # perintah file sistem & terminal (Rust)
│   ├── capabilities/       # izin yang diberikan ke antarmuka
│   └── tauri.conf.json     # konfigurasi aplikasi
└── .github/workflows/      # build otomatis & rilis
```

</details>

### Build otomatis & rilis

- Setiap **push ke `main`** dan setiap **Pull Request** dibuild di Windows, macOS, dan Linux. Installer hasil build bisa diunduh dari tab **Actions** → pilih run → **Artifacts**.
- Untuk membuat **rilis baru**, buat tag versi lalu publikasikan draft rilis yang muncul di halaman Releases:

  ```bash
  git tag v0.2.0
  git push origin v0.2.0
  ```

## 🤝 Kontribusi

Laporan bug dan saran fitur sangat diterima. Silakan buka [Issue](https://github.com/Ryhandd/RyCode/issues) atau kirim Pull Request.

<div align="center">
<br>
<sub>Dibuat dengan ❤️ oleh <a href="https://github.com/Ryhandd">Ryhandd</a></sub>
</div>
