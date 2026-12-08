# Finance Title SC

Four-glyph subset of Adobe Source Han Serif SC SemiBold (weight 600), for the masthead text 金融职位 only.

Source: https://github.com/adobe-fonts/source-han-serif/blob/release/OTF/SimplifiedChinese/SourceHanSerifSC-SemiBold.otf

The subset is renamed Finance Title SC, preserves the source copyright notice, and is distributed under the accompanying SIL Open Font License 1.1. Other page text does not use this font.

Build: fontTools subset with text='金融职位', WOFF output, desubroutinize=True; rename family/full/PostScript names and CFF names to Finance Title SC / FinanceTitleSC-SemiBold. Final size: 3,408 bytes.

# Next Journey Serif

The brand serif for headlines, figures and titles: a subset of Adobe Source Serif 4 (variable), self-hosted so the masthead and every key number render in it at first paint, without a round trip to Google Fonts.

Source: https://github.com/adobe-fonts/source-serif/tree/release/VAR (`SourceSerif4Variable-Roman.ttf`, `SourceSerif4Variable-Italic.ttf`, version 4.005).

Licence: SIL Open Font License 1.1, Reserved Font Name "Source" (see `OFL-SourceSerif4.txt`). A subset is a Modified Version, so the internal family, full and PostScript names are changed to Next Journey Serif / NextJourneySerif-Roman / NextJourneySerif-Italic. Copyright and licence name records are kept.

The files reproduce what Google Fonts served this site, so the move changed when the type arrives, not how it looks: in Chromium the same strings at 11-86 px and weights 400/600/700 (italic 500) lay out to identical widths and line heights as Google's files, and the homepage and About render pixel-identical.

`styles.css` declares the faces the way Google did: roman 400, 600 and 700 (so a 500 request still renders at 400) and italic 500, with Google's `latin` and `latin-ext` unicode ranges.

| File | Size | Covers | Loaded |
| --- | --- | --- | --- |
| `next-journey-serif-regular.woff2` | 47 KB | `latin`, weight 400 | preloaded on every page |
| `next-journey-serif-italic-masthead.woff2` | 6 KB | italic 500, only the characters of "Find your next move." | preloaded on the homepage |
| `next-journey-serif-roman.woff2` | 85 KB | `latin`, weights 400-900 (faces 600, 700) | when bold text renders |
| `next-journey-serif-roman-ext.woff2` | 73 KB | `latin-ext`, weights 400-900 | only for such characters, e.g. "Alētheia Capital" |
| `next-journey-serif-italic.woff2` | 54 KB | `latin`, italic 500 | only for italic text beyond the masthead line |

All files keep optical sizing (opsz 8-60), the OpenType features in use (kerning, marks, ligatures, figure styles) and Google's unhinted-font fix (gasp + minimal prep), which keeps the rasteriser mode identical on Windows and FreeType. The regular file is the default master pinned at 400, so it is exact; trimming the roman file's weight range below 900 would re-interpolate Bold, so it keeps 400-900.

Build: `python scripts/build_brand_serif.py assets/fonts` with fonttools and brotli installed and Adobe's two variable TTFs in `./ss4`; the output is byte-identical across runs. If the masthead statement's italic line changes, update `MASTHEAD_ITALIC_TEXT` and the matching `unicode-range` in `styles.css` (`scripts/test_first_screen.mjs` checks them). When a file changes, bump its `?v=` in `styles.css` and in any preload in `index.html` / `about.html`: `/assets/fonts/next-journey-serif-*` is served as immutable.

# Inter (interface sans)

The interface face for labels, controls, captions and chart axes. `--sans` always named Inter first, but Inter was never shipped, so every reader saw a different system face (SF on macOS, Segoe UI or Arial on Windows, DejaVu or Noto on Linux) and some fallbacks had no `↓` glyph.

Source: Inter 4.001 by The Inter Project Authors, `latin` and `latin-ext` variable subsets (axis `wght`) as served by Google Fonts. Licence: SIL Open Font License 1.1 with no Reserved Font Name (see `OFL-Inter.txt`), so the family keeps its name.

| File | Size | Covers | Loaded |
| --- | --- | --- | --- |
| `inter-latin.woff2` | 48 KB | `latin`, weights 400-700 | whenever interface text renders |
| `inter-latin-ext.woff2` | 85 KB | `latin-ext`, weights 400-700 | only for such characters |

The subset keeps `tnum`, `pnum`, `frac` and `calt`; figures that must align use `font-variant-numeric:tabular-nums`. It is not preloaded: the masthead's first paint is the serif, and `font-display:swap` keeps labels readable while Inter arrives.
