# Navidrome + Auto-Upload HTTPS Stack (GCP `e2-micro` Jakarta)

Stack ringan (~85 MB RAM total) berisi **Navidrome + Streaming Uploader + Caddy HTTPS & CORS** yang dirancang khusus untuk **iMusic PWA** dan **Mac Auto-Watch Sync**.

## 1. Setup di VM GCP Jakarta (`e2-micro`, Debian 12 x86_64)

Copy folder `deploy/navidrome-vm` ke `/srv/navidrome` di VM kamu (atau clone repo lalu copy isinya), lalu jalankan:

```bash
cd /srv/navidrome
cp .env.example .env

# Generate kunci rahasia acak untuk UPLOAD_KEY
openssl rand -hex 24
```

Edit `.env` (`nano .env`) lalu isi:
- `NAVIDROME_DOMAIN`: domain HTTPS kamu (misal `imusic-fickry.duckdns.org` atau `34-101-xx-xx.sslip.io`)
- `UPLOAD_KEY`: paste hasil `openssl rand -hex 24` tadi

Lalu jalankan:
```bash
mkdir -p data music caddy_data caddy_config
docker compose up -d
docker compose logs -f caddy
```

## 2. Jalankan Auto-Upload + Auto-Delete di Mac

Di folder project `/Users/fickryargeta/Downloads/PixelMusic` di Mac kamu:

```bash
cp .env.navidrome.example .env.navidrome
# Edit .env.navidrome dan samakan NAVIDROME_URL + UPLOAD_KEY + akun Navidrome
```

Lalu jalankan:
- **Mode Watch otomatis** (drop lagu ke `~/Music/iMusic-Upload` → otomatis upload, verifikasi SHA-256, **hapus file lokal**, lalu scan Navidrome):
  ```bash
  npm run watch:navidrome
  ```
- **Mode sekali jalan:**
  ```bash
  npm run sync:navidrome
  ```
- **Simulasi tanpa upload/hapus:**
  ```bash
  node scripts/sync-navidrome.mjs --dry-run
  ```

## 3. Upload Langsung dari iPhone (di dalam iMusic)

1. Buka **iMusic** → **Stream → Sources → Navidrome / Subsonic**.
2. Connect akun Navidrome kamu + masukkan **Upload Key** (sama dengan `UPLOAD_KEY` di `.env` VM).
3. Tap **Upload Audio to Navidrome** untuk unggah FLAC/ALAC/MP3 langsung dari iPhone, atau tap **Move Local Offline Tracks to Navidrome** untuk memindahkan lagu lokal di iMusic ke VM dan otomatis menghapus salinan lokal di HP agar hemat storage!
