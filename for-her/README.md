# A gift for her ♥

A small 3D website built with Three.js, designed for phones first and scaling up to desktop.

- **Home**: her name over a flower opening in the dark, with buttons for the garden and the flower. She can switch between English, Ukrainian and Arabic at the top; Arabic flips the layout right-to-left.
- **Garden walk**: a sunset garden with cherry trees, a pond with lily pads, lanterns, butterflies, falling petals and fireflies. She plays a little figure in a pink dress, a flower crown and ribbons, followed everywhere by **her three cats** (the cow-patterned one, the black one and the orange one). They trot behind her, sit down when she stops, and jump for joy (with a little meow) every time she finds a flower.
  - **Hidden flowers** come in three kinds: some are out in the open, some **float on islands** she reaches by bouncing on a mushroom or hopping up stepping stones, and some sit behind **rose gates** that only open once she's collected enough hearts.
  - **Hearts** float all over the garden (and above the mushrooms and stones) and fly to her when she gets close.
  - The sky slowly turns from **sunset to a starry night with a moon** as she finds more flowers, and the lanterns glow brighter. After the last flower, fireworks go up and your letter appears.
  - Glowing chevrons on the ground point to the nearest flower she can reach.
- **The flower**: the camera flies in while 50,000 "I love you"s in 86 languages bloom into a 3D flower with her name above it, then it bursts into hearts. She can drag to turn it, pinch to zoom, and tap any word to see which language it is.

**Personal touches**
- Her name (Vladislava / Владислава / فلاديسلافا) on the home screen, above the flower and in the browser tab.
- Her cats Lola (cow), Bubu (black) and Tutu (orange) wear name tags. Tap one and it meows and comes running.
- A sunflower field with an "Україна" sign on one side of the garden, and an Egypt oasis with palms, lotus flowers in the pond and pyramids on the horizon on the other.
- After the last flower, you appear under the big tree with a bouquet of roses. She walks to you, you hug, the cats gather round, fireworks go up, and the letter opens.
- Snow starts falling once night arrives.
- Her progress is saved on her phone, so she can close it and carry on later ("Walk again" starts over).
- It can be installed as an app: on Android a "Add to Home Screen" link appears on the home screen; on iPhone use Share → Add to Home Screen. Once opened, it also works offline.
- Sharing the link shows a preview image of her flower (`og.jpg`).

**New in this version**
- The 50,000 words first fly in and spell her name, then each one flies to its place in the flower. Tapping a word bursts it into petals and hearts.
- Our story: three memory stops on the path to the big tree (the airport where you met, the Pyramids, Qaitbay Citadel). Add photos as `photos/story-1.jpg` … `story-3.jpg`, and dates in `config.js` → `story`.
- Her look (auburn hair, Ukrainian-style embroidered hem and sleeves) and yours (short black hair, short beard) are in `config.js` → `her` / `you`.
- Cats: tap a cat next to her to pet it (it purrs and gets hearts); tap one further away and it comes running. 🐾 starts hide and seek: the cats hide around the garden, a meow gets louder as she gets close, and 🧭 points to them.
- After the second flower a short spring shower passes, followed by a rainbow.
- 📷 photo mode: hides the buttons, lets her frame a shot, and saves it to her phone.

**Controls**
- Easiest: tap the ground and she walks there, or press 🧭 and she walks to the next flower by herself (it even bounces up to the floating islands).
- Phone: touch anywhere in the lower-left corner for a joystick (push it all the way to run), the yellow button to jump (hold it to jump higher), drag the screen to look around, pinch to zoom.
- Computer: click the ground, or WASD / arrow keys, Shift to run, Space to jump (hold for higher), drag to look around, scroll to zoom.
- She hops up small steps by herself, and flowers and hearts are picked up from further away.

Phones and older computers automatically get a lighter graphics setting so it stays smooth.

## 1. Make it yours

Edit `js/config.js`. That's the only file you need to change.

| What | Where |
|---|---|
| Her name | `herName` |
| Your name under the letter | `from` |
| The messages hidden in the garden (one flower each) | `messages` |
| Your letter | `letter` |
| Starting language | `defaultLanguage` |
| Her cats' names | `cats` |
| How you look (shirt, trousers, hair, skin colours) | `you` |

The messages and letter in the file are **sample text**. Replace them with your own words.

**Photos:** put them in the `photos/` folder as `1.jpg` … `7.jpg`, or change the `photo:` paths in `config.js`. Phone photos work best resized to about 1200 px wide.

**Music:** put an MP3 in the `music/` folder named `song.mp3`. It starts when she taps a button on the home screen. The ♪ button mutes the music and the sound effects (the sound effects are generated in the browser, so they work without any files).

## 2. Try it on your computer

Browsers won't run module scripts from a double-clicked file, so start a tiny server in this folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## 3. Publish on GitHub Pages

1. Create a new repository on GitHub, e.g. `for-her`. Make it **public**: GitHub Pages is free only for public repos on a free account.
2. Upload every file and folder from this project, keeping the structure (`index.html` must be at the top level).
   ```bash
   git init
   git add .
   git commit -m "A gift for her"
   git branch -M main
   git remote add origin https://github.com/<your-username>/for-her.git
   git push -u origin main
   ```
3. On GitHub, go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, then branch **main** and folder **/ (root)**, and save.
4. After about a minute, the site is live at `https://<your-username>.github.io/for-her/`.

> The repo is public, so anyone with the link can see the photos and letter. Pick a repo name that's hard to guess if that matters to you.

## Files

```
index.html        page structure
style.css         look and layout
js/config.js      ✏️ your name, messages, letter, photos, music
js/phrases.js     the 86 "I love you" translations (add more lines if you like)
js/i18n.js        button and label text in EN / UK / AR
js/flower.js      the 50,000-word 3D flower
js/garden.js      the garden walk game
js/cats.js        her three cats
js/physics.js     Rapier physics world
models/           the cat model
textures/         grass, water and sunset lighting
js/util.js        shared helpers (hearts, particles)
js/audio.js       synthesised sound effects
js/main.js        screens, language switch, music, joystick
photos/  music/   your files go here
```

Three.js 0.186 and the libraries below load from the jsDelivr CDN, so there's nothing to install or build.

## Libraries and credits

- [three.js](https://threejs.org) (MIT): rendering, physically based sky, reflective water.
- [Rapier](https://rapier.rs) (Apache-2.0): physics, her character controller and the yarn balls.
- [postprocessing](https://github.com/pmndrs/postprocessing) (Zlib): bloom, god rays, ambient occlusion, depth of field, colour grading.
- [three.quarks](https://github.com/Alchemist0823/three.quarks) (MIT): particles (fireworks, sparkle trails, auras).
- Cat model: Quaternius, CC0 (public domain), recoloured in code into the cow, black and orange cats.
- `textures/venice_sunset_1k.hdr`: Poly Haven, CC0. `textures/grass.jpg` and `textures/waternormals.jpg`: from the three.js examples.
