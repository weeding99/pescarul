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

## Important — TikFinity și HTTPS

Vercel găzduiește partea web. TikFinity continuă să ruleze pe calculatorul pe care este deschis LIVE-ul. Browser-ele blochează o conexiune `ws://` nesecurizată pornită dintr-o pagină `https://`; de aceea, pentru un domeniu Vercel este necesar un endpoint `wss://` securizat sau un bridge local securizat. Proiectul detectează această situație și afișează un mesaj în log, în loc să încerce reconectări inutile.

Nu expune portul TikFinity `21213` direct pe internet fără autentificare. Configurarea bridge-ului trebuie făcută separat, înainte să considerăm integrarea LIVE complet automatizată.

## TapTap

În ADMIN → Setări, câmpul **TapTap-uri necesare pentru pescuit** stabilește pragul per spectator. De exemplu, la `10`, fiecare utilizator are nevoie de 10 like-uri proprii pentru o încercare. Like-urile altor spectatori nu se adună la pragul lui.

Setările sunt salvate în browserul în care rulează ADMIN. Dacă ADMIN și Browser Source sunt deschise în browsere/profiluri diferite, configurările locale nu se sincronizează automat între ele.

## Bibliotecă muzicală

Pentru hosting static, lista pieselor este citită din `public/music/library.json`. Când adaugi fișiere audio în `public/music/`, actualizează și manifestul cu numele și titlul fiecărui fișier.
