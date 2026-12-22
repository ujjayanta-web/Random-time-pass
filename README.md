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

The number of views at the bottom of the page is kept by [Abacus](https://github.com/JasonLovesDoggo/abacus), a free
counting service, because GitHub Pages can only serve files. The code is in `assets/main.js` under "view counter".

- It started at 397. Each visitor counts once per browser session, so reloading the page doesn't add a view.
- Search-engine robots, and copies of the page opened anywhere other than the live site, only read the number.
- If the service is down, the counter is simply hidden.
- Abacus deletes a counter after about six months with no visits. The code handles this by carrying on from 397.

## Search engines

- **Google:** the site is verified in Google Search Console (the `google-site-verification` tag in `index.html`, so don't
  remove it), and indexing of the home page was requested.
- **Bing, DuckDuckGo, Yahoo, Ecosia:** submitted through IndexNow. The key file is the 32-character `.txt` file in the
  root folder, so don't remove that either.
