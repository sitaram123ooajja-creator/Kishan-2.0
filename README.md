# Kishan 2.0

Sirf Kishan ke liye bana personal AI chat website (Claude se inspired design).
Pure browser me chalti hai — koi server ya build step nahi chahiye.

## Features
- Live streaming jawab, Stop / Dobara (regenerate) / Copy
- Code blocks (copy button), lists, tables, links ka sahi formatting
- Chats history browser me save, rename, delete, JSON export
- Passcode lock (sirf mere liye), light / dark / auto theme
- Hindi, Hinglish aur English — AI usi bhasha me jawab deta hai jisme aap likho
- Mobile aur desktop dono par
- **Installable app (PWA):** phone/PC par home screen se app ki tarah khulti hai, aur offline bhi khulti hai

## GitHub Pages par chalane ke steps
1. Zip ko **extract** karo (GitHub zip ko khud khol nahi sakta). **Zip file ko seedha upload mat karna.**
2. GitHub par naya repository banao (jaise `kishan-2-0`).
3. **Add file → Upload files** par jao aur extract hui **saari files** (`index.html`, `style.css`, `app.js`, `md.js`, `sw.js`, `manifest.webmanifest`, `404.html`, saari `.png` icons, `.nojekyll`, `README.md`). Repo ke pehle page par `index.html` seedhe dikhni chahiye, kisi folder ke andar nahi drag-drop karke **Commit** karo.
4. Repo me **Settings → Pages** kholo. **Source: Deploy from a branch**, **Branch: main** aur **/(root)** chuno, phir **Save**.
5. 1–2 minute baad aapka link `https://<username>.github.io/<repo-naam>/` ban jayega.
6. **App install:** Chrome menu (⋮) → *Install app / Add to Home screen*, ya website ke Settings me **App install karo** button. iPhone par Safari → Share → *Add to Home Screen*.
7. Website kholo → **Settings** me apni **Anthropic API key** daalo → Save. Bas, shuru!

## Voice assistant (hands-free baat-cheet)
- Sidebar me **Voice assistant** (ya upar **Assistant** button) dabao. Bolo, wo sunta hai, soch kar jawab bolta hai, phir dobara sunne lagta hai. Jawab pehle vaakya se hi bolna shuru ho jata hai, isliye tez lagta hai.
- Orb dabao to bolte hue jawab ruk jata hai. Mic na ho (ya Firefox ho) to neeche type karke bol sakte ho.
- **Natural awaaz ke liye:** Settings → Awaaz → engine **Gemini AI voice** (Gemini key chahiye) ya **ElevenLabs** (apni cloned awaaz). Browser engine me Edge ki "Natural/Online" voices ya Chrome ki Google voices sabse achhi lagti hain.
- **Tasks jo wo kar sakta hai:** timer, reminder, note, to-do (jodna/poora karna), website kholne ka button, Google search ka button, call ka button, WhatsApp ka button. Sab "Mere kaam" panel me dikhta hai.
- Call/WhatsApp/website sirf ek button taiyar karte hain, aapke tap karne par hi khulte hain. Wo khud message ya call nahi karta.
- Reminder aur timer tabhi bajte hain jab ye app/tab khula ho (background push server nahi hai).

## Awaaz: jawab sunna aur bolkar likhna
- Har jawab ke neeche **Suno** button hai (dubara dabao to **Roko**). Settings me "Jawab aate hi apne aap padh kar sunao" on kar sakte ho.
- Mic button se bolkar likho (Chrome/Edge/Safari, internet chahiye). Bhasha Settings → Awaaz me chuno.
- Speed, pitch aur voice Settings me badal sakte ho. Hindi voice na mile to phone ki Text-to-speech settings me install karo.
- **Fast / Accurate:** composer ke upar toggle. Fast = chhota tez model, Accurate = bada model, dhyan se soch kar jawab.

### Apni awaaz (voice clone) me jawab sunna
Browser me voice clone nahi ban sakta. Ye ElevenLabs ke zariye hota hai:
1. elevenlabs.io par account banao aur **apni** awaaz ka *Instant Voice Clone* banao (sirf apni ya jiski ijazat ho uski awaaz). Plan/credits ElevenLabs par check kar lo.
2. Voice ki **Voice ID** aur apni ElevenLabs **API key** copy karo.
3. Kishan 2.0 → Settings → Awaaz → engine **ElevenLabs** → key aur Voice ID daalo → **Awaaz test karo** → Save.
Koi error aaye to app apne aap browser voice par laut aati hai.

## Free me chalana: Google Gemini
1. https://aistudio.google.com/apikey kholo, Google account se login karke **Create API key** dabao aur key copy karo.
2. Kishan 2.0 → ⚙ **Settings** → **AI provider: Gemini (Google)** chuno → key paste karo → **Save**.
3. Model me `gemini-3.6-flash` pehle se bhara hai. Agar "model nahi mila" ya quota error aaye to AI Studio me dekho kaun sa model free tier me hai aur uska naam daal do.
- Free tier me limits kam hoti hain, aur Google free tier ka content apne products sudharne me use kar sakta hai. Private ya sensitive baatein mat likho.
- Claude aur Gemini dono ki keys alag save rehti hain, jab chaho provider badal sakte ho.

## Zaroori baatein
- **Claude chahiye to API key alag se chahiye.** Claude.ai ka subscription API key nahi hota. Key `console.anthropic.com` se banti hai aur usme alag se credit lagta hai. Free option ke liye upar Gemini wala hissa dekho.
- API key sirf aapke browser ke `localStorage` me rehti hai. Code ya GitHub repo me kabhi key mat likho.
- Passcode ek halka lock hai. Apna device bhi lock rakho. Repo public ho to bhi kisi ke paas aapki key ya chats nahi hongi, kyunki wo har browser me alag save hote hain.
- Agar kisi aur device par use karna hai to wahan bhi Settings me key daalni hogi.

## Local me chalana (optional)
```
python3 -m http.server 8000
```
phir `http://localhost:8000` kholo.
