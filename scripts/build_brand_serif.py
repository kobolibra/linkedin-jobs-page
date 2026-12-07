"""Build the self-hosted brand serif from Adobe's original Source Serif 4 release.

Source Serif 4 is licensed under the SIL OFL 1.1 with the Reserved Font Name
'Source'. A subset is a Modified Version, so the internal names are changed to
'Next Journey Serif' (the project already does this for Finance Title SC).

The output reproduces what Google Fonts served this site for Source Serif 4, so
self-hosting changes when the type arrives, not how it looks:
- the same Latin and Latin Extended unicode ranges, split the same way, so the
  extended file is only fetched for a name such as "Alētheia Capital";
- the same OpenType features in use (kerning, marks, ligatures, figure styles);
- the same unhinted-font fix Google applies (gasp + minimal prep), which sets
  the rasteriser mode on Windows and FreeType;
- optical sizing (opsz 8-60) in every file.

Files, smallest first on the critical path:
- regular: weight 400 only (the default master, so pinning it is exact). This is
  the only weight the first screen uses, and it is preloaded on every page.
- italic-masthead: italic 500, only the characters of the masthead statement's
  last line, preloaded on the homepage so that line never swaps after load.
- roman: weights 400-900 for the 600 and 700 faces (the light masters are
  dropped; trimming the top too would re-interpolate Bold and shift its spacing).
- roman-ext and italic: everything else, fetched only when a page needs it.

Build: python scripts/build_brand_serif.py assets/fonts  (needs fonttools, brotli
and Adobe's VAR/SourceSerif4Variable-Roman.ttf / -Italic.ttf in ./ss4).
"""
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables import ttProgram
from fontTools import subset
from fontTools.varLib import instancer

FAMILY = 'Next Journey Serif'

def ranges(spec):
    out = []
    for part in spec.replace(' ', '').split(','):
        lo, _, hi = part.replace('U+', '').partition('-')
        out.extend(range(int(lo, 16), int(hi or lo, 16) + 1))
    return out

# Google Fonts css2 unicode-range values for the 'latin' and 'latin-ext' subsets.
LATIN_RANGE = ('U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, '
               'U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD')
LATIN_EXT_RANGE = ('U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, '
                   'U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF')
# Combining marks Google keeps in the latin file for composed sequences.
LATIN_MARKS = [0x300, 0x301, 0x303, 0x309, 0x323]
# The masthead statement's italic line (index.html); styles.css declares the same characters.
MASTHEAD_ITALIC_TEXT = 'Find your next move.'
FEATURES = ['ccmp', 'locl', 'liga', 'pnum', 'tnum', 'kern', 'mark', 'mkmk']

def fix_unhinted(font):
    # Same as gftools fix-unhinted: smooth at every size, dropout control on.
    gasp = newTable('gasp'); gasp.version = 1; gasp.gaspRange = {0xFFFF: 15}
    prep = newTable('prep'); prep.program = ttProgram.Program()
    prep.program.fromAssembly(['PUSHW[]', '511', 'SCANCTRL[]', 'PUSHB[]', '4', 'SCANTYPE[]'])
    font['gasp'] = gasp
    font['prep'] = prep
    font['OS/2'].fsSelection |= 1 << 7  # USE_TYPO_METRICS: one line height on every platform.

def rename(font, style):
    full = FAMILY + (' Italic' if style == 'Italic' else '')
    ps = FAMILY.replace(' ', '') + ('-Italic' if style == 'Italic' else '-Roman')
    for rec in font['name'].names:
        if rec.nameID in (1, 16):
            rec.string = FAMILY
        elif rec.nameID in (2, 17):
            rec.string = 'Italic' if style == 'Italic' else 'Regular'
        elif rec.nameID == 4:
            rec.string = full
        elif rec.nameID == 6:
            rec.string = ps
        elif rec.nameID == 25:
            rec.string = FAMILY.replace(' ', '')
        elif rec.nameID == 3:
            rec.string = ps + ';subset-for-next-journey'
        elif rec.nameID == 5:
            rec.string = str(rec.toUnicode()) + '; subset and renamed for Next Journey'
        elif 'SourceSerif4Variable' in rec.toUnicode():  # PostScript names of the named instances.
            rec.string = rec.toUnicode().replace('SourceSerif4Variable', FAMILY.replace(' ', ''))
    # Copyright (0), trademark (7) and licence (13, 14) records are kept as the OFL requires;
    # no other name may carry the Reserved Font Name.
    left = {r.nameID for r in font['name'].names if 'Source' in r.toUnicode()} - {0, 7}
    assert not left, f'Reserved Font Name still used in name IDs {sorted(left)}'

def build(src, dst, style, wght, unicodes):
    font = TTFont(src, lazy=False)
    options = subset.Options()
    options.layout_features = FEATURES
    options.name_IDs = ['*']
    options.name_languages = ['*']
    options.notdef_outline = True
    options.hinting = False
    sub = subset.Subsetter(options)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font = instancer.instantiateVariableFont(font, {'wght': wght}, updateFontNames=False)
    fix_unhinted(font)
    rename(font, style)
    font.flavor = 'woff2'
    font.recalcTimestamp = False  # Keep Adobe's head.modified so rebuilds are byte-identical.
    font.save(dst)
    return font

if __name__ == '__main__':
    import os, sys
    out = sys.argv[1]
    latin = ranges(LATIN_RANGE) + LATIN_MARKS
    roman, italic = 'ss4/SourceSerif4Variable-Roman.ttf', 'ss4/SourceSerif4Variable-Italic.ttf'
    for src, name, style, wght, unicodes in [
        (roman, 'next-journey-serif-regular.woff2', 'Roman', 400, latin),
        (italic, 'next-journey-serif-italic-masthead.woff2', 'Italic', 500, sorted({ord(c) for c in MASTHEAD_ITALIC_TEXT})),
        (roman, 'next-journey-serif-roman.woff2', 'Roman', (400, 900), latin),
        (roman, 'next-journey-serif-roman-ext.woff2', 'Roman', (400, 900), ranges(LATIN_EXT_RANGE)),
        (italic, 'next-journey-serif-italic.woff2', 'Italic', 500, latin),
    ]:
        dst = os.path.join(out, name)
        f = build(src, dst, style, wght, unicodes)
        axes = [(a.axisTag, a.minValue, a.maxValue) for a in f['fvar'].axes]
        print(name, os.path.getsize(dst), 'bytes', 'glyphs', f['maxp'].numGlyphs, 'cmap', len(f.getBestCmap()), 'axes', axes)
