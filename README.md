# Ujjayanta Mog: personal website

Live at **https://ujjayanta-web.github.io/Random-time-pass/** once GitHub Pages is switched on (see below).

A single-page site in plain HTML, CSS and JavaScript. Nothing to install and no build step.

```
index.html            all the text on the site
assets/style.css      colours, fonts, layout (phone layout is at the bottom)
assets/main.js        3D molecule viewer, animations, theme switch, navigation
assets/molecules.js   3D coordinates of geraniol and benzyl bromide (made with RDKit)
og-image.png          picture shown when the link is shared (WhatsApp, LinkedIn, etc.)
robots.txt, sitemap.xml   help Google find and index the site
404.html              shown for broken links
```

## What's on the page

- **Hero:** name, a short intro, and a 3D ball-and-stick model of geraniol or benzyl bromide (the two starting
  materials of the current synthesis). Visitors can switch between them and drag to rotate.
- **Recent:** short dated updates.
- **What I want to work on:** research interests.
- **Research:** the natural product synthesis (animated flask for the 1 g → 25 g scale-up, a thermometer dropping
  to −78 °C, a TLC plate developing, and cards for each reaction type run) and the *Passiflora foetida* minor project
  (study design as three steps).
- **Skills:** a periodic table of skills, colour-coded by group.
- **Education** and grouped coursework.
- **Contact.**

The upcoming internship, phone number and references are deliberately left off the site.

## Phone vs desktop

| | Desktop | Phone |
|---|---|---|
| Navigation | links in the top bar | app-style tab bar at the bottom |
| Hero | text left, molecule right | name first, then the molecule, then the text |
| Reaction cards | 3-column grid | swipe sideways |
| Skills table | 9 columns | 4 columns |
| Courses | four open columns | folding sections, first one open |

## Editing

- **Text:** edit `index.html`. To add a "Recent" item, copy a `<li>` in the `recent` list.
- **Add a research project:** copy the second `<article class="project">` block and change the text.
- **Add a skill tile:** copy an `<li>` in `.ptable`. The class (`g-lab`, `g-spec`, `g-data`, `g-soft`, `g-lang`) sets its colour.
- **Colours:** `--blue` and `--pink` at the top of `assets/style.css`; the dark theme has its own copy just below.
- **Change the molecules:** edit the list at the top of `tools/make_molecules.py` and run it (needs `pip install rdkit numpy`).
- After changing anything Google should see, update `<lastmod>` in `sitemap.xml`.

## Preview locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploying with GitHub Pages

The repository is private, and on a free GitHub account Pages only works for public repositories. So:

1. **Settings → General → Danger Zone → Change visibility → Make public.**
2. **Settings → Pages → Build and deployment:** Source = *Deploy from a branch*, Branch = `main`, folder = `/ (root)`, then **Save**.
3. Wait about a minute. The site goes live at https://ujjayanta-web.github.io/Random-time-pass/

Every push to `main` after that updates the site automatically.

## Google Search (next step)

The site already has what Google needs: a clear title and description, structured data describing the person
(JSON-LD), a canonical URL, `robots.txt` and `sitemap.xml`. Once the site is live:

1. Open [Google Search Console](https://search.google.com/search-console) and add a **URL prefix** property for
   `https://ujjayanta-web.github.io/Random-time-pass/`.
2. Verify with the **HTML tag** method: copy the `<meta name="google-site-verification" ...>` tag Google gives you
   into the `<head>` of `index.html`, push, then press Verify.
3. In **Sitemaps**, submit `sitemap.xml`.
4. In **URL inspection**, paste the home page URL and press **Request indexing**.

Search results usually appear within a few days to a couple of weeks.
