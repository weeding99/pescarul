# PESCARUL — deploy pe Vercel

## Publicarea jocului

1. Deschide proiectul în GitHub sau încarcă folderul `tiktok-peste` într-un repository.
2. În Vercel, alege **Add New → Project** și conectează repository-ul.
3. Vercel detectează Vite. Setările sunt deja definite în `vercel.json`:
   - Build command: `npm run build`
   - Output directory: `dist`
4. Apasă **Deploy**.

## Linkuri

- ADMIN: `/`
- LIVE pentru OBS / TikTok LIVE Studio: `/?mode=live&obs=1`
- Panou PNG cu cadouri: `/?mode=widget`

Pentru Browser Source, folosește 1080 × 1920. Widgetul de cadouri este transparent și are două coloane laterale.

## Important — TikFinity pe Vercel

Vercel găzduiește jocul, dar TikFinity Desktop rulează local pe același Mac pe care este deschis LIVE-ul. Browser Source-ul jocului trebuie deschis pe acel Mac și se conectează direct la `ws://127.0.0.1:21213/`.

Aplicația permite `ws://` numai către loopback (`localhost`, `127.0.0.1`, `::1`) din pagina HTTPS. Nu permite WebSocket nesecurizat către alte hosturi și nu expune portul TikFinity pe internet. Nu este necesar un bridge public sau un server suplimentar pentru această arhitectură.

În ADMIN → TikFinity & Inspector, URL-ul implicit este `ws://127.0.0.1:21213/`. Apasă Conectează și verifică badge-ul „Conectat”. TikFinity Desktop trebuie să fie pornit pe același Mac.

## TapTap

În ADMIN → Setări, câmpul **TapTap-uri necesare pentru pescuit** stabilește pragul per spectator. De exemplu, la `10`, fiecare utilizator are nevoie de 10 like-uri proprii pentru o încercare. Like-urile altor spectatori nu se adună la pragul lui.

Setările sunt salvate în browserul în care rulează ADMIN. Dacă ADMIN și Browser Source sunt deschise în browsere/profiluri diferite, configurările locale nu se sincronizează automat între ele.

## Bibliotecă muzicală

Pentru hosting static, lista pieselor este citită din `public/music/library.json`. Când adaugi fișiere audio în `public/music/`, actualizează și manifestul cu numele și titlul fiecărui fișier.
