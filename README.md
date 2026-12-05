# Personal website

A single-page personal portfolio. Plain HTML, CSS and JavaScript: no framework, no build step, no external requests.

```
index.html          all the content (edit this)
assets/style.css    colours, fonts, layout
assets/script.js    theme toggle, mobile menu, scroll effects, project filters, BibTeX copy
```

## Editing

All the content is in `index.html`, filled in from the CV. To add an item, copy an existing block
(a news `<li>`, a timeline `<li>` under Research experience, a skills card) and change its text.

- **Photo:** save a square image as `assets/photo.jpg`, then in the hero un-comment the `<img>` line and delete the `<span class="initials">` line.
- **CV:** the button currently opens an email asking for the CV. To offer a download, save a PDF as `assets/cv.pdf` and change that link's `href` to `assets/cv.pdf`. Anything in that PDF becomes public.
- **Colours:** change `--accent` (and `--warm`) at the top of `assets/style.css`. The dark theme has its own copy just below.
- **Remove a section:** delete its `<section>` block and its link in the `<nav>`.

## Preview locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Publish free with GitHub Pages

1. Push this repo to GitHub.
2. Go to **Settings → Pages**, choose **Deploy from a branch**, pick your branch and `/ (root)`, then save.
3. After a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.

To get the shorter `https://<your-username>.github.io/`, put these files in a repository named exactly `<your-username>.github.io`.

## Features

- Light and dark themes: follows the system setting, remembers the visitor's choice, and doesn't flash on load
- Sticky header with a scroll-progress bar and the current section highlighted
- Mobile menu that closes on Escape, an outside click, or choosing a link
- Content fades in as you scroll, and the page works fully without JavaScript
- Research timeline, skills cards and coursework tags
- One-click "Copy BibTeX" for publications
- Respects `prefers-reduced-motion`, and includes a skip link and visible keyboard focus
