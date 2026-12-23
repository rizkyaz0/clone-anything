# clone-kit

Bangun ulang **website apa pun ke stack apa pun** dengan bantuan agent AI, atau mulai **aplikasi desktop Rust** dari profil stack siap pakai.

Terinspirasi dari [ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template), tetapi tidak terkunci ke Next.js.

## Daftar isi

- [Cara kerja](#cara-kerja)
- [Prasyarat](#prasyarat)
- [Instalasi](#instalasi)
- [Mulai cepat](#mulai-cepat)
- [Pilihan stack](#pilihan-stack)
- [Aplikasi desktop dengan Rust](#aplikasi-desktop-dengan-rust)
- [Referensi perintah](#referensi-perintah)
- [Hasil scan](#hasil-scan)
- [Kontrak stack: .clone-kit.json](#kontrak-stack-clone-kitjson)
- [Menambah stack sendiri](#menambah-stack-sendiri)
- [Pemecahan masalah](#pemecahan-masalah)
- [Batasan](#batasan)
- [Struktur repo](#struktur-repo)
- [Pemakaian yang wajar, atribusi, lisensi](#pemakaian-yang-wajar-atribusi-lisensi)

## Cara kerja

Pekerjaan dibagi dua. Yang bisa diukur dikerjakan CLI, yang butuh pertimbangan dikerjakan agent.

| Bagian | Tugas |
|---|---|
| **CLI `clone-kit`** (deterministik) | scaffold stack, mengambil bukti dari situs asli, menyalin aset, membandingkan hasil |
| **Skill `clone-website`** (agent AI) | menentukan struktur, membangun komponen, memperbaiki selisih |

```mermaid
flowchart LR
  A[URL situs] --> B[init<br/>scaffold stack]
  B --> C[scan<br/>bukti: screenshot, token, font, aset, teks]
  C --> D[sync-assets<br/>aset + fonts.css]
  D --> E[agent / kamu<br/>membangun komponen]
  E --> F[compare<br/>screenshot + pixel diff]
  F -->|masih beda| E
  F -->|cocok| G[run check<br/>build produksi]
```

`scan` menghasilkan **bukti**, bukan kode. Kodenya ditulis ulang di stack pilihanmu, tanpa menempel bundle situs asli.

## Prasyarat

| Kebutuhan | Untuk |
|---|---|
| Node.js 20 atau lebih baru | CLI ini |
| Google Chrome atau Microsoft Edge | `scan` dan `compare` (tidak ada browser yang diunduh) |
| Git | clone repo ini, scaffold `slint` dan `egui` |
| [Rust](https://rustup.rs) | semua stack desktop |
| PHP + Composer | stack `laravel` |
| Agent AI (mis. Claude Code) | opsional, untuk membangun otomatis |

Browser di lokasi lain bisa dipakai lewat variabel `CLONE_KIT_BROWSER=/path/ke/chrome`.

CLI ini baru diuji di **macOS**. Windows dan Linux belum diuji.

## Instalasi

```bash
git clone https://github.com/rizkyaz0/clone-anything.git
```

```bash
cd clone-anything
npm install
npm test
```

## Mulai cepat

### A. Lewat agent AI (paling gampang)

Buka folder repo di Claude Code, lalu:

```text
/clone-website https://contoh.com --stack vite-react
```

Tanpa `--stack`, agent bertanya dulu. Instruksinya ada di [`.agents/skills/clone-website/SKILL.md`](.agents/skills/clone-website/SKILL.md) dan [`AGENTS.md`](AGENTS.md). Untuk agent lain (Codex, Cursor, OpenCode), arahkan ke berkas tersebut; yang sudah dicoba baru Claude Code.

### B. Manual, langkah demi langkah

Contoh memakai stack `vite-react` dan situs `https://contoh.com` (nama folder otomatis `contoh`).

```bash
# 1. buat clones/contoh/{research,app} dan scaffold stack-nya
node bin/clone-kit.mjs init https://contoh.com --stack vite-react

# 2. ambil bukti dari situs asli
node bin/clone-kit.mjs scan https://contoh.com --out clones/contoh/research/home

# 3. baca clones/contoh/research/home/brief.md, lalu salin aset ke app
node bin/clone-kit.mjs sync-assets clones/contoh/research/home clones/contoh/app

# 4. jalankan dev server (terminal terpisah)
node bin/clone-kit.mjs run dev --app clones/contoh/app

# 5. bangun komponen di clones/contoh/app, lalu bandingkan
node bin/clone-kit.mjs compare https://contoh.com --app clones/contoh/app

# 6. pastikan build produksi lolos
node bin/clone-kit.mjs run check --app clones/contoh/app
```

Situs multi-halaman: ulangi `scan` per halaman dengan `--out clones/contoh/research/<halaman>`, lalu `sync-assets` untuk tiap folder (aset dan font digabung). Daftar rute ada di bagian "Route candidates" pada `brief.md`.

### C. Proyek baru tanpa situs acuan

```bash
node bin/clone-kit.mjs init --name aplikasi-saya --stack tauri-react
```

Hasilnya di `projects/aplikasi-saya/app`.

## Pilihan stack

```bash
node bin/clone-kit.mjs stacks
```

Kolom "Sudah diuji" menunjukkan sejauh mana profil itu benar-benar dicoba.

| Stack | Isi | Sudah diuji |
|---|---|---|
| `html` | HTML + CSS + JS tanpa build | penuh, pada halaman uji lokal |
| `vite-react` | React + Vite + TypeScript | penuh, pada dua situs nyata |
| `vite-vue` | Vue 3 + Vite + TypeScript | belum |
| `vite-svelte` | Svelte + Vite + TypeScript | belum |
| `next` | Next.js App Router | belum (flag dicek lewat `--help`) |
| `astro` | Astro | belum (flag dicek lewat `--help`) |
| `nuxt` | Nuxt | belum (flag dicek lewat `--help`) |
| `laravel` | Laravel + Blade | belum |
| `tauri-react` | desktop: Rust + React | scaffold dan build frontend |
| `tauri-vanilla` | desktop: Rust + HTML/TS | scaffold dan build frontend |
| `tauri-leptos` | desktop: Rust penuh (Leptos) | scaffold saja |
| `slint` | desktop native: Slint | scaffold saja |
| `egui` | desktop native: egui | scaffold saja |
| `dioxus` | desktop: Dioxus | belum (butuh CLI `dx`) |
| `custom` | stack lain (Rails, Django, Hugo, Angular, dst.) | isi sendiri |

## Aplikasi desktop dengan Rust

| Stack | Cocok untuk | `compare` |
|---|---|---|
| `tauri-react` (disarankan) | aplikasi umum, tampilan bebas | bisa |
| `tauri-vanilla` | UI sederhana tanpa framework | bisa |
| `tauri-leptos` | UI dan backend dalam Rust | bisa |
| `dioxus` | UI ala React dalam Rust | bisa |
| `slint` | aplikasi native ringan tanpa webview | tidak |
| `egui` | tool internal dan utilitas | tidak |

**Kode Rust di semua stack desktop belum pernah dikompilasi** saat template ini dibuat. Scaffold-nya memakai generator dan template resmi masing-masing proyek.

Kebutuhan tambahan:

- macOS: `xcode-select --install`
- Windows: MSVC Build Tools dan WebView2
- Linux: paket webkit2gtk, lihat [prasyarat Tauri](https://tauri.app/start/prerequisites/)
- `tauri-leptos`: `cargo install trunk tauri-cli` dan `rustup target add wasm32-unknown-unknown`
- `dioxus`: `cargo install dioxus-cli`

```bash
node bin/clone-kit.mjs init --name aplikasi-saya --stack tauri-react
node bin/clone-kit.mjs run dev --app projects/aplikasi-saya/app
```

`run dev` membuka jendela aplikasi. `run web` hanya menjalankan frontend di browser (tidak butuh Rust untuk stack Tauri React/vanilla), dipakai untuk `compare`.

**Meniru tampilan situs menjadi aplikasi desktop:** jalankan `init <url> --stack tauri-react`, lalu `scan`, `sync-assets`, `run web`, dan `compare`. Tata letak website belum tentu cocok untuk desktop, jadi tentukan dulu ukuran jendela dan bagian mana yang masuk aplikasi. Untuk `slint` dan `egui`, hasil `scan` hanya jadi acuan desain (warna, ukuran, teks, screenshot); font WOFF2 perlu diganti TTF/OTF.

## Referensi perintah

Semua perintah: `node bin/clone-kit.mjs <perintah>`, atau `npm run clone-kit -- <perintah>`. Tambahkan `--help` untuk bantuan.

### `stacks`

Menampilkan semua profil stack.

### `init [url] --stack <id>`

Membuat folder kerja, scaffold stack, dan menulis `app/.clone-kit.json`.

| Opsi | Arti |
|---|---|
| `--stack <id>` | profil stack (default `html`) |
| `--name <nama>` | nama folder dan aplikasi (default: dari URL). Wajib jika tanpa URL |
| `--no-install` | scaffold saja, tanpa install dependensi |
| `--no-scaffold` | buat folder dan konfigurasi saja |

Dengan URL hasilnya di `clones/<nama>/`, tanpa URL di `projects/<nama>/`.

### `scan <url>`

Mengambil semua yang bisa diukur dari satu halaman.

| Opsi | Arti |
|---|---|
| `--out <dir>` | folder hasil (default `clones/<situs>/research/<halaman>`) |
| `--viewports <daftar>` | lebar layar, dipisah koma (default `1440,768,390`) |
| `--max-slices <n>` | jumlah screenshot per posisi scroll (default 10) |
| `--no-hover` | lewati pengambilan state hover |
| `--no-assets` | lewati unduhan aset |
| `--timeout <ms>` | batas waktu navigasi (default 45000) |

### `sync-assets <researchDir> <appDir>`

Menyalin aset ke folder statis sesuai stack, membuat `fonts.css` berisi `@font-face` lokal, dan `asset-map.json` (URL asal ke URL lokal). Bisa dijalankan untuk beberapa halaman.

### `run <install|dev|web|check> --app <dir>`

Menjalankan perintah milik stack itu sendiri. `check` adalah build produksi.

### `compare <urlSumber> [urlLokal]`

Membuka situs asli dan clone pada viewport dan posisi scroll yang sama, lalu menulis screenshot, pixel diff, `report.json`, dan `report.html`.

| Opsi | Arti |
|---|---|
| `--app <dir>` | ambil URL lokal dari `.clone-kit.json` |
| `--out <dir>` | folder hasil |
| `--viewports <daftar>` | default `1440,390` |
| `--max-slices <n>` | default 6 |
| `--band <px>` | tinggi pita untuk mengurutkan area bermasalah (default 800) |

Persentase selisih menunjukkan **di mana** harus melihat, bukan skor kualitas. Animasi yang bergantung waktu akan selalu terhitung beda.

## Hasil scan

| Berkas | Isi |
|---|---|
| `brief.md` | ringkasan satu halaman: baca ini dulu |
| `content.md`, `content.json` | teks asli per section, beserta tujuan link |
| `screenshots/<lebar>/` | halaman penuh dan per posisi scroll |
| `sections.json`, `responsive.json` | posisi, ukuran, dan layout section di tiap lebar |
| `tokens.json` | warna, tipografi, radius, bayangan, variabel CSS |
| `fonts.json`, `assets/manifest.json` | font dan aset; tipe file diperiksa dari isinya, bukan dari ekstensi |
| `assets/svg/` | SVG inline |
| `images.json`, `links.json` | gambar, background, video, canvas, link |
| `hover.json` | perubahan saat hover, termasuk elemen anak |
| `scroll-effects.json`, `motion.json` | efek scroll, sticky, animasi, keyframes |
| `interactive.json` | menu, tab, akordeon, form yang perlu dicoba manual |
| `scan.json`, `source.html`, `rendered.html` | data lengkap sebagai acuan |

Penjelasan lebih rinci: [inspection guide](.agents/skills/clone-website/references/inspection-guide.md) dan [motion](.agents/skills/clone-website/references/motion.md).

## Kontrak stack: .clone-kit.json

`init` menulis berkas ini di folder `app`. Perintah lain hanya membaca berkas ini, jadi alurnya sama untuk semua stack.

```json
{
  "stack": "tauri-react",
  "ui": "web",
  "dev": ["npm", "run", "tauri", "dev"],
  "web": ["npm", "run", "dev"],
  "devUrl": "http://localhost:1420",
  "install": [["npm", "install"]],
  "check": [["npm", "run", "build"]],
  "requires": [{ "bin": "cargo", "hint": "https://rustup.rs" }],
  "layout": { "components": "src/components", "assets": "public/assets", "assetsUrl": "/assets" }
}
```

(Contoh dipersingkat.) Perintah ditulis sebagai array argumen. Ubah sesuai proyekmu bila perlu.

## Menambah stack sendiri

Buat `stacks/<id>.json` dengan isi seperti profil yang sudah ada:

| Field | Arti |
|---|---|
| `id`, `name`, `summary` | identitas, tampil di `stacks` |
| `ui` | `web` atau `native` |
| `scaffold` | `{ "type": "command", "cmd": [...] }`, `{ "type": "git", "repo": "..." }`, `{ "type": "files", "from": "..." }`, atau `{ "type": "none" }` |
| `install`, `dev`, `web`, `check` | perintah |
| `devUrl` | alamat dev server, `null` untuk UI native |
| `requires` | alat yang harus ada: `[{ "bin", "hint" }]` |
| `layout`, `notes` | struktur folder dan aturan untuk agent |

Di `cmd`, `{dir}` diganti folder app dan `{name}` diganti nama proyek. Uji dengan `init --name coba --stack <id>`. Lihat juga [stacks.md](.agents/skills/clone-website/references/stacks.md).

## Pemecahan masalah

| Gejala | Penyebab dan solusi |
|---|---|
| `Could not launch a browser` | pasang Chrome/Edge atau set `CLONE_KIT_BROWSER` |
| `Missing tools: cargo` | pasang Rust, lalu buka terminal baru |
| `... already has files` | pakai `--name` lain atau hapus folder itu |
| `504 (Outdated Optimize Dep)` di `compare` | restart dev server Vite setelah menambah/menghapus dependensi |
| Scaffold `astro` gagal soal versi engine | perbarui Node ke versi terbaru |
| `compare` gagal karena tidak ada URL | stack native; bandingkan screenshot secara manual |
| Port sudah dipakai | hentikan proses di port itu atau ubah `devUrl` |
| Butuh detail error | jalankan dengan `CLONE_KIT_DEBUG=1` |

## Batasan

- Konten `<canvas>`/WebGL tidak bisa disalin sebagai aset; harus digambar ulang.
- Perilaku klik (menu, tab, modal), halaman di balik login, dan adegan yang digerakkan waktu harus diperiksa dengan browser sungguhan.
- Halaman yang dibungkus struktur tidak lazim bisa membuat deteksi section kurang rapi.
- Hasil paling dekat didapat di lebar desktop; varian tablet dan mobile biasanya butuh penyesuaian manual.

Sebagai gambaran dari dua situs uji (Astro dan Framer) dengan stack `vite-react`: selisih piksel halaman penuh di 1440 px sekitar 0,1% dan 2,0%, di 390 px sekitar 0% dan 8%. Hasil di situs lain bisa berbeda.

## Struktur repo

```text
bin/ src/                  CLI (dependensi: playwright-core, pixelmatch, pngjs)
stacks/*.json              profil stack
stacks/html/template/      template HTML tanpa build
.agents/skills/            skill portabel + referensi
.claude/commands/          perintah /clone-website untuk Claude Code
test/                      unit test
clones/<nama>/             hasil clone (tidak ikut git)
projects/<nama>/           proyek baru (tidak ikut git)
```

`clones/` dan `projects/` sengaja masuk `.gitignore`: isinya pekerjaanmu, dan hasil clone memuat teks serta aset milik situs lain.

## Pemakaian yang wajar, atribusi, lisensi

Gunakan hanya untuk situs milik sendiri atau yang boleh kamu reproduksi. Jangan dipakai untuk phishing atau peniruan identitas, dan jangan mengaku logo, aset merek, atau teks pihak lain sebagai milik sendiri.

Alur kerja dan skill `clone-website` diadaptasi dari [ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template) (MIT); lihat [NOTICE.md](NOTICE.md). Lisensi untuk repo ini sendiri belum ditentukan.
