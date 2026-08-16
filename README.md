# Kalp Yılan

İki telefonla aynı anda oynanan kalp-yılan oyunu. Tek kişi yerelde, iki kişi oda koduyla canlı oynar.

## Geliştirme

```bash
npm install
npm run dev
```

- Oyun: http://localhost:5173/
- Telefondan (aynı Wi‑Fi): `http://<bilgisayar-ip>:5173/`

## Canlıya alma

WebSocket destekleyen bir **web servisi** kullan (Render, Railway, Fly.io). Statik site (GitHub Pages, Netlify yalnızca HTML) olmaz.

```bash
npm install
npm run build
npm start
```

Ortam:

- `PORT` — platform verir (yoksa `3001`)
- `NODE_ENV=production` — `npm start` bunu kendisi set eder

Render / Railway:

- **Build:** `npm install && npm run build`
- **Start:** `npm start`
- **Health:** `/health`
- **Instance:** 1 (odalar bellekte; ikinci sunucu açılırsa odalar paylaşılmaz)

Canlı adres `https://...` olmalı; iPhone Safari kopyala/ekle ve ses için bu gerekli.

## İki kişi

1. Biri **İki kişi → Oda kur**. 4 haneli kod çıkar.
2. Diğeri kendi telefonundan **Katıl**.
3. İkinci kişi girince maç otomatik başlar.
4. Herkes kendi telefonunda kaydırarak kendi yılanını yönetir.

Oturum (isim, ayar, oda, jeton) tarayıcı sekmesi kapanana kadar `sessionStorage` içinde kalır; yenilemede aynı odaya geri bağlanır.
