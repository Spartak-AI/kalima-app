# Делает копию шрифта мусхафа, где у ي (отдельной и в конце слова) есть две точки снизу. ى не меняется.
import sys, copy
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphComponent, Glyph
src, dst, ix, iy, fx, fy = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7])
f = TTFont(src); gl = f['glyf']; hm = f['hmtx']
def comp(name, x, y):
    c = GlyphComponent(); c.glyphName = name; c.x = x; c.y = y; c.flags = 0x4 if False else 0; return c
# отдельная ي: составная из ى — добавляем точки
g = gl['afii57450']; g.components.append(comp('d2', ix, iy))
for c in g.components: c.flags = 0
g.components[0].flags = 0x200  # USE_MY_METRICS у основной части
# конечная ي: новая составная = форма ى конечной + точки
NEW = 'afii57450.fdots'
ng = Glyph(); ng.numberOfContours = -1; ng.components = [comp('_379', 0, 0), comp('d2', fx, fy)]; ng.components[0].flags = 0x200
order = f.getGlyphOrder() + [NEW]; f.setGlyphOrder(order)
gl.glyphs[NEW] = ng; gl.glyphOrder = order; hm[NEW] = hm['afii57450.zz04']
ng.recalcBounds(gl); g.recalcBounds(gl)
# fina: ي -> новая форма (ى остаётся как была)
gs = f['GSUB'].table
for l in gs.LookupList.Lookup:
    for st in l.SubTable:
        t = st.ExtSubTable if l.LookupType == 7 else st
        m = getattr(t, 'mapping', None)
        if m and m.get('afii57450') == 'afii57450.zz04': m['afii57450'] = NEW
# огласовки: новая форма ставит их так же, как старая
gp = f['GPOS'].table
for l in gp.LookupList.Lookup:
    for st in l.SubTable:
        t = st.ExtSubTable if l.LookupType == 9 else st
        bc = getattr(t, 'BaseCoverage', None)
        if bc and 'afii57450.zz04' in bc.glyphs:
            i = bc.glyphs.index('afii57450.zz04')
            bc.glyphs.append(NEW); t.BaseArray.BaseRecord.append(copy.deepcopy(t.BaseArray.BaseRecord[i])); t.BaseArray.BaseCount += 1
        cov = getattr(t, 'Coverage', None)
        if cov and 'afii57450.zz04' in cov.glyphs and t.__class__.__name__ == 'PairPos' and t.Format == 1:
            i = cov.glyphs.index('afii57450.zz04'); cov.glyphs.append(NEW); t.PairSet.append(copy.deepcopy(t.PairSet[i])); t.PairSetCount += 1
f['GDEF'].table.GlyphClassDef.classDefs[NEW] = 1
# кясра (класс 4) под ي — ниже новых точек
KY = {'afii57450': (ix + 221, iy - 110), NEW: (fx + 520, fy + 40)}
for l in gp.LookupList.Lookup:
    for st in l.SubTable:
        t = st.ExtSubTable if l.LookupType == 9 else st
        bc = getattr(t, 'BaseCoverage', None)
        if not bc: continue
        for b, (x, y) in KY.items():
            if b in bc.glyphs:
                a = t.BaseArray.BaseRecord[bc.glyphs.index(b)].BaseAnchor[4]
                if a: a.XCoordinate, a.YCoordinate = x, y
f['maxp'].numGlyphs = len(order)
if 'post' in f and f['post'].formatType == 2: pass
f.save(dst); print('saved', dst)
