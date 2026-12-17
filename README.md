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

## Time Pass Arcade (`games/`)

A separate gaming site that lives next to the academic page, at **https://ujjayanta-web.github.io/Random-time-pass/games/**
once it is on `main`. It has eight small games, all original, in plain HTML, CSS and JavaScript (no build step, no libraries):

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

```
games/index.html     the hub page and the play screen
games/arcade.css     all the styling (tomato, grape and sunshine colours)
games/arcade.js      the shell: hub cards, stats, URL routing (#orbit, #fusion ...), sounds, saved scores
games/g/*.js         one file per game
```

- Best scores, play counts and time played are saved in the visitor's browser (localStorage). Nothing is sent anywhere.
- Each game has its own link, such as `games/#fusion`.
- **Add a game:** copy one file in `games/g/`, change its `id`, text and `create(api)` function, and add a
  `<script defer src="g/yourgame.js">` line in `games/index.html`. The card on the hub appears by itself.

## Search engines

- **Google:** the site is verified in Google Search Console (the `google-site-verification` tag in `index.html`, so don't
  remove it), and indexing of the home page was requested.
- **Bing, DuckDuckGo, Yahoo, Ecosia:** submitted through IndexNow. The key file is the 32-character `.txt` file in the
  root folder, so don't remove that either.
