# LumaDesk

Replika lokal antarmuka LumaDesk untuk pengguna dan teknisi. Dibuat dengan Node.js tanpa dependensi tambahan.

## Menjalankan

Pasang Node.js 20 atau lebih baru. Buka terminal di folder ini lalu jalankan:

    npm start

Buka http://localhost:3000/ untuk panel teknisi dan http://localhost:3000/report untuk pengguna.

Untuk menguji alur, buat tiket melalui Chat dengan Teknisi di halaman report. Buka Ticket pada panel teknisi, pilih detail untuk mengubah status, atau tombol chat untuk membalas. Halaman report memeriksa balasan setiap lima detik.

## Konfigurasi

Secara default server hanya mendengarkan pada localhost dan menggunakan mode demo tanpa login. Untuk mengaktifkan login teknisi di PowerShell:

    $env:TECH_PASSWORD = 'ganti-dengan-password-kuat'
    $env:TECH_USERNAME = 'admin'
    npm start

Username default adalah `admin`. Pada mode demo, form login menerima `admin` dan `demo123`.

Variabel PORT mengatur port. DATA_DIR mengatur lokasi penyimpanan JSON. Data contoh dibuat saat pertama kali dijalankan di folder data. Untuk akses jaringan, gunakan HOST dan TECH_PASSWORD serta HTTPS melalui reverse proxy. Server menolak akses jaringan tanpa password. Sebelum penggunaan produksi, siapkan pengelolaan akun, cadangan, pembatasan lalu lintas, dan penyimpanan yang sesuai kebutuhan.

## Cakupan

Navigasi, kalender, filter tiket, perubahan status, formulir kunjungan, chat lokal dan penyimpanan tiket tersedia. WhatsApp, layanan bot eksternal, notifikasi server, dan pengiriman email belum diintegrasikan. Screen Capture membuka formulir laporan lokal tanpa mengambil atau membagikan layar. Profil dan statistik menggunakan data demo. Aset logo, font, dan latar chat mengikuti referensi yang diberikan.

## Pengujian

    npm test
