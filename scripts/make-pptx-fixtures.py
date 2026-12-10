"""Generates the .pptx test decks in apps/web/e2e/fixtures. Needs python-pptx (pip install python-pptx).
Run: python3 scripts/make-pptx-fixtures.py apps/web/e2e/fixtures"""
import os, sys, struct, zlib
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_SHAPE

out = sys.argv[1] + "/deck.pptx"
img = sys.argv[1] + "/.tmp-image.png"
def png(path, w=40, h=30, rgb=(220, 60, 60)):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))

p = Presentation()
s = p.slides.add_slide(p.slide_layouts[0])
s.shapes.title.text = "Quarterly review"
s.placeholders[1].text = "Finance team · December"

s = p.slides.add_slide(p.slide_layouts[1])
s.shapes.title.text = "Highlights"
tf = s.placeholders[1].text_frame
tf.text = "Revenue up 12%"
for t, lvl in [("Mostly from renewals", 1), ("Costs flat", 0), ("<script>alert(1)</script> & stuff", 0)]:
    para = tf.add_paragraph(); para.text = t; para.level = lvl
s.notes_slide.notes_text_frame.text = "Mention the renewals team."

s = p.slides.add_slide(p.slide_layouts[5])
s.shapes.title.text = "Numbers"
tbl = s.shapes.add_table(3, 3, Inches(1), Inches(2), Inches(6), Inches(1.5)).table
for r, row in enumerate([["Region", "Q3", "Q4"], ["North", "10", "12"], ["South", "8", "9"]]):
    for c, v in enumerate(row): tbl.cell(r, c).text = v

s = p.slides.add_slide(p.slide_layouts[6])
png(img)
s.shapes.add_picture(img, Inches(1), Inches(1), Inches(4), Inches(3))
box = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(5.5), Inches(1), Inches(3), Inches(1.5))
box.fill.solid(); box.fill.fore_color.rgb = RGBColor(0x22, 0x66, 0xCC); box.text_frame.text = "Blue box"
grp = s.shapes.add_group_shape()
a = grp.shapes.add_shape(MSO_SHAPE.OVAL, Inches(5.5), Inches(3), Inches(1), Inches(1)); a.text_frame.text = "In group"
tb = s.shapes.add_textbox(Inches(1), Inches(5), Inches(6), Inches(1))
r = tb.text_frame.paragraphs[0].add_run(); r.text = "Big red bold"; r.font.size = Pt(32); r.font.bold = True; r.font.color.rgb = RGBColor(0xC0, 0, 0)

s = p.slides.add_slide(p.slide_layouts[5])
s.shapes.title.text = "Chart"
cd = CategoryChartData(); cd.categories = ["Q1", "Q2", "Q3"]; cd.add_series("Sales", (3, 5, 4))
s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(1), Inches(2), Inches(6), Inches(4), cd)

s = p.slides.add_slide(p.slide_layouts[5])
s.shapes.title.text = "Hidden slide"
s._element.set("show", "0")
p.save(out)

# A slide with SmartArt-like data is not producible with python-pptx; outline.test.ts builds that case by hand.
w = Presentation(); w.slide_width = Inches(13.333); w.slide_height = Inches(7.5)
for i in range(120):
    s = w.slides.add_slide(w.slide_layouts[1]); s.shapes.title.text = f"Slide {i + 1}"
    tf = s.placeholders[1].text_frame; tf.text = "Point one"
    for j in range(3): tf.add_paragraph().text = f"Detail {j + 1}"
w.save(sys.argv[1] + "/wide-120.pptx")
os.remove(img)
