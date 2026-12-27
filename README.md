# Ujjayanta Mog: personal website

Live at **https://ujjayanta-web.github.io/Random-time-pass/**. Every push to `main` updates the site within a minute or two.

A single-page academic website in plain HTML, CSS and JavaScript. Nothing to install and no build step.

```
index.html              all the text on the site
assets/style.css        fonts, colours, layout (phone layout is at the bottom)
assets/main.js          3D molecule models, menu, theme switch, scroll effects
assets/molecules.js     3D coordinates of geraniol and acetophenone (made with RDKit)
assets/img/campus-*     background photograph for the top of the page (WebP + JPEG, two sizes)
og-image.png            picture shown when the link is shared (WhatsApp, LinkedIn, etc.)
robots.txt, sitemap.xml help search engines find and index the site
404.html                shown for broken links
tools/make_molecules.py regenerates assets/molecules.js
games/                  Time Pass Arcade, a separate gaming site (see below)
```

## What's on the page

- **Top:** name and a short introduction over the IISER Thiruvananthapuram campus photograph.
- **Research Interests**, then **News**.
- **Research Experience:** the natural product synthesis, with a figure of the two starting materials
  (geraniol and acetophenone) as rotating 3D models, and the *Passiflora foetida* minor project.
- **Skills** (a plain table), then **Education**, **Coursework** (completed courses, grouped by area) and **Contact**.

Kept off the site on purpose: grades and CGPA, roll number, phone number, references, and the upcoming internship.

## Design

Times New Roman throughout (with Tinos, its free twin, for phones that don't have Times New Roman). White page, near-black
text and one maroon accent. A dark theme follows the visitor's device and can be switched with the sun/moon button.

| | Desktop | Phone |
|---|---|---|
| Navigation | links across the top bar | "Menu" button that opens a list |
| Dates | in a column to the left of each entry | above each entry |
| Skills | two-column table | stacked rows |
| Coursework | three columns | folding groups, first one open |

## Editing

- **Text:** edit `index.html`. To add a news item, copy an `<li>` in the News list.
- **Add a research project:** copy an `<article class="entry">` block in Research Experience and change the text.
- **Colours:** `--accent` at the top of `assets/style.css`; the dark theme has its own copy just below.
- **Background photo:** replace the four `assets/img/campus-*` files (same names, landscape photo).
- **Change the molecules:** edit the list at the top of `tools/make_molecules.py` and run it (needs `pip install rdkit numpy`),
  then update the `data-mol` names and captions in Figure 1.
- After changing the content, update `<lastmod>` in `sitemap.xml`.

## Preview locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## View counter

The "profile views" number at the bottom of the page (with the eye icon) is kept by
[Abacus](https://github.com/JasonLovesDoggo/abacus), a free counting service, because GitHub Pages can only serve files.
The code is in `assets/main.js` under "view counter".

- It started at 397 in December 2026. A browser adds at most one view a day, so reloads and repeat visits on the same
  day don't add views.
- The first time the footer scrolls into view, the number runs up to its value (not for visitors who turn off motion).
- Search-engine robots, and copies of the page opened anywhere other than the live site, only read the number.
- If the service is down, the counter is simply hidden.
- Abacus deletes a counter after about six months with no visits. The code handles this by carrying on from 397.

## Time Pass Arcade (`games/`)

A separate gaming site that lives next to the academic page, at **https://ujjayanta-web.github.io/Random-time-pass/games/**
once it is on `main`. It has fourteen small games, all original, in plain HTML, CSS and JavaScript (no build step, no libraries),
plus one bigger 3D game, Emerald Wilds (below):

| Game | Kind | Controls |
|---|---|---|
| Orbit | dodge rocks by hopping between two orbits | one button: tap, click or Space |
| Brick Storm | brick breaker with capsules and endless walls | mouse, finger or arrow keys |
| Comet | snake-style, edges wrap, black holes appear | arrows, swipe or on-screen pad |
| Fusion | slide-and-merge: H + H → He, up to neon and beyond | arrows or swipe, 3 undos |
| Memory Grid | 12 pairs against the clock | click or tap |
| Four in a Row | against the computer, three strengths | click, tap, arrows or 1–7 |
| Type Rush | type falling words before they land | keyboard (phone keyboard too) |
| Reflex | reaction time, average of five rounds | tap, click or Space |

**Pocket classics.** Six more games in the style of old keypad phones. They are drawn on a 120 × 80 green pixel
screen with a phone keypad underneath (2 4 6 8 move, 5 selects). Arrow keys, Enter and the number keys work on a computer.

| Game | Kind | Controls |
|---|---|---|
| Comet Classic | the Comet game on the pixel screen | 2 4 6 8, arrows or swipe |
| Mancala | Kalah-rules sowing game against the phone, three strengths | 4 6 and 5, or tap a pit |
| Star Patrol | side-scrolling shooter, a mothership every fifth wave | 2 4 6 8 to fly, 5 for a nova |
| Freefall | roll a ball down between rising ledges, away from the spikes | 4 and 6, or tap left/right |
| Hop Ball | bouncing-ball platformer with four hand-made levels | 4 6 to roll, 2 or 5 to jump |
| Code Crack | find a secret four-digit code from right-spot and wrong-spot clues | number keys, * and # |

**Emerald Wilds** (`games/jungle/`, live at **https://ujjayanta-web.github.io/Random-time-pass/games/jungle/**).
An original 3D open-world jungle game seen from behind the explorer. Walk, run, swim, drive jeeps and boats around
Emerald Isle (a ranger base, a riverside village, a river gorge with a bridge, a lake, an old temple and two poacher
camps). Five story missions start at yellow beams: Supply Run, River Patrol, Free the Birds, The Jade Mask and Shut Down
East Camp. Poachers raise an alert of up to three eyes and chase you in jeeps and on foot; ram their jeeps to stop them.
Four piers on Emerald Isle have boats to four outer islands, each with two side missions (the second opens once the
first is done): Ember Isle (a volcano with lava, steam vents and Volcano Watch; Volcano Samples, then Eruption!, a run
for the boats through falling lava rocks), Coral Atoll (a lagoon, a lighthouse and a shipwreck; Shipwreck Salvage, then
Atoll Regatta, a boat race against the lighthouse keeper), Frost Peak (a snowy mountain, a frozen pond and a hut; The
Lost Climber, then Cold Snap, a blizzard with a warmth meter and campfires) and Glowcap Hollow (giant glowing mushrooms
with springy caps and a stone circle; Glow Spores, then Catch the Wisp, a chase after a fleeing light). Forty golden idols are hidden across the five islands. Keyboard and mouse (WASD, Shift, Space, E, M, Esc) or touch
(left side moves, right side looks, buttons for use, jump and run). Progress and settings are saved in the browser
under `emerald-wilds-v1`.

```
games/jungle/index.html      page, HUD, touch buttons and menus
games/jungle/jungle.css      styling (deep green, emerald and sun yellow)
games/jungle/cover.jpg       the picture on the arcade hub and in link previews
games/jungle/lib/three.min.js  Three.js r188, minified, MIT licence in THREE-LICENSE.txt (the one library used)
games/jungle/js/noise.js     seeded random numbers and value noise
games/jungle/js/terrain.js   the island's height map, river, lake, road loop and bridge
games/jungle/js/world.js     terrain meshes, water, sky and clouds, plants, buildings, piers, collision shapes, map picture
games/jungle/js/islands.js   height maps of the four outer islands
games/jungle/js/isles.js     the outer islands' colours, plants, buildings, hazards and moving parts
games/jungle/js/models.js    low-poly people, jeep, boat, animals and props made from simple shapes
games/jungle/js/actors.js    the player, vehicle physics, poacher AI, alert level, villagers and animals
games/jungle/js/missions.js  the five story missions, eight island missions, idols and things to use with E
games/jungle/js/hud.js       on-screen display, minimap and big map
games/jungle/js/input.js     keyboard, mouse look and touch controls
games/jungle/js/audio.js     sound made with WebAudio
games/jungle/js/main.js      renderer, camera, menus, saving and the game loop
```

The JavaScript files are ES modules loaded straight by the browser; there is still no build step. Graphics has a High
and a Low setting (Low has no shadows and fewer small plants; phones start on Low, and High switches itself to Low if
frames are slow).

```
games/index.html     the hub page and the play screen
games/arcade.css     all the styling (tomato, grape and sunshine colours)
games/arcade.js      the shell: hub cards, stats, URL routing (#orbit, #fusion ...), sounds, saved scores, phone keypad
games/retro.js       the little green LCD screen (pixels, 3 x 5 font, after-glow) used by the Pocket classics
games/g/*.js         one file per game
games/jungle/        Emerald Wilds (see above)
```

- Best scores, play counts and time played are saved in the visitor's browser (localStorage). Nothing is sent anywhere.
- Each game has its own link, such as `games/#fusion`.
- **Add a game:** copy one file in `games/g/`, change its `id`, text and `create(api)` function, and add a
  `<script defer src="g/yourgame.js">` line in `games/index.html`. The card on the hub appears by itself.
  For an old-phone game, add `retro: true`, draw on `api.lcd()` and read keys with `api.onPad()` and `api.held()`.
  Its card goes in the Pocket classics band, with a thumbnail drawn by its `thumb(lcd)` function.

## Search engines

- **Google:** the site is verified in Google Search Console (the `google-site-verification` tag in `index.html`, so don't
  remove it), and indexing of the home page was requested.
- **Bing, DuckDuckGo, Yahoo, Ecosia:** submitted through IndexNow. The key file is the 32-character `.txt` file in the
  root folder, so don't remove that either.
