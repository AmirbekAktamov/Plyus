# PLYUS — Shaxsiy o'yin

## Kompyuterda sinash
1. Node.js (LTS) o'rnating: https://nodejs.org
2. Papkada: `npm install` keyin `npm start`
3. Boshlovchi: http://localhost:3000/host.html  (XONA YARATISH)
4. Telefonlar: bosh sahifa yoki `/join/KOD`. Bir xil Wi-Fi bo'lsa konsolda chiqqan IP manzildan ham kirsa bo'ladi.
5. Proyektor: Sozlamalar → "Proyektor ekrani"

## Internetga chiqarish (bepul)
1. GitHub'da yangi repo oching, shu papkani yuklang (node_modules yuklanmaydi, .gitignore bor).
2. https://render.com → New → Web Service → repo'ni tanlang.
3. Region: Frankfurt, Instance: Free, Build: `npm install`, Start: `npm start`.
4. Tayyor bo'lgach manzil: https://NOM.onrender.com
5. UptimeRobot'da `https://NOM.onrender.com/health` ni har 5 daqiqada tekshirishga qo'ying (bepul reja 15 daqiqa bo'sh tursa uxlaydi).

## Bilish kerak
- Bepul Render'da disk vaqtinchalik: server qayta ishga tushsa xona yo'qoladi. Boshlovchi brauzeri holatni saqlaydi va xonani o'sha kod bilan tiklaydi. Boshlovchi sahifasini o'sha qurilmada qayta oching.
- "Birinchi bosgan" serverga birinchi yetib kelgan bosish. Internet tezligi farqi (ping) natijaga ta'sir qilishi mumkin; o'yinchi ekranida ping ko'rsatiladi.
