#!/usr/bin/env python3
"""Deterministic test assets for the real-render check: master videos (with audio), business logos/product pictures and a CSV.
Usage: gen-assets.py <outdir> [count=10]. The first 10 businesses are hand-written; any beyond that are generated
deterministically (distinct names, colors, logo shapes), so `count=100` always yields the same 100 businesses.
Nothing here is a render output; these are the inputs the real renderer is given."""
import colorsys, csv, json, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
COUNT = int(sys.argv[2]) if len(sys.argv) > 2 else 10
os.makedirs(out, exist_ok=True)

BUSINESSES = [
  ("Bright Smile Dental", "#0ea5e9", "#f97316", "New patients: free whitening", "Book your first visit", "(555) 010-0101", "brightsmile.example"),
  ("Harbor Coffee Roasters", "#92400e", "#fbbf24", "Buy one bag, get one half off", "Order beans online", "(555) 010-0102", "harborcoffee.example"),
  ("Summit Roofing Co", "#dc2626", "#111827", "Free roof inspection this week", "Call for a free quote", "(555) 010-0103", "summitroofing.example"),
  ("Green Leaf Landscaping", "#16a34a", "#84cc16", "Spring cleanup from $99", "Get your yard quote", "(555) 010-0104", "greenleaf.example"),
  ("Pixel Perfect Print", "#7c3aed", "#ec4899", "20% off first print order", "Upload your design", "(555) 010-0105", "pixelprint.example"),
  ("Maple Street Bakery", "#b45309", "#f59e0b", "Fresh sourdough every morning", "Reserve your loaf", "(555) 010-0106", "maplestreet.example"),
  ("Northwind Plumbing", "#1d4ed8", "#06b6d4", "Same-day leak repair", "Call now, we answer 24/7", "(555) 010-0107", "northwind.example"),
  ("Lotus Yoga Studio", "#be185d", "#a78bfa", "First class free", "Join a class today", "(555) 010-0108", "lotusyoga.example"),
  ("Ironclad Auto Repair", "#334155", "#ef4444", "Free brake check", "Schedule your service", "(555) 010-0109", "ironcladauto.example"),
  ("Sunrise Realty Group", "#ea580c", "#facc15", "Free home valuation", "Talk to an agent", "(555) 010-0110", "sunriserealty.example"),
]

# ---- Deterministic extra businesses (index >= 10) ----
TRADES = ["Dental", "Coffee", "Roofing", "Landscaping", "Print", "Bakery", "Plumbing", "Yoga", "Auto Repair", "Realty",
          "Bikes", "Florist", "Pet Care", "Electric", "Cleaning", "Fitness", "Photography", "Tutoring", "Pizza", "Legal",
          "Accounting", "Pharmacy", "Tailoring", "Hardware", "Books"]
PLACES = ["Bright", "Harbor", "Summit", "Green", "Pixel", "Maple", "Northwind", "Lotus", "Ironclad", "Sunrise",
          "Cedar", "Willow", "Granite", "Coral", "Falcon", "Meadow", "Copper", "Alder", "Juniper", "Onyx",
          "Prairie", "Lantern", "Quartz", "Birch", "Saffron", "Tidewater", "Aspen", "Cobalt", "Ember", "Fjord"]
OFFERS = ["Free first consultation", "15% off this month", "Free estimate, no obligation", "Two for one this week", "Bring a friend, save 20%",
          "Free delivery on orders over $50", "Same-day service", "First visit free", "Seasonal special from $49", "Locals save 10%"]
CTAS = ["Call today", "Book online", "Visit us", "Get a free quote", "Order now", "Reserve your spot", "Message us", "Claim the offer"]
SHAPES = ["rounded", "circle", "hexagon", "diamond", "shield"]

def hexcolor(h, s, v):
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, s, v)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))

def extra_business(i):
    place = PLACES[i % len(PLACES)]
    trade = TRADES[(i * 7 + i // len(PLACES)) % len(TRADES)]
    name = f"{place} {trade}"
    if any(name == b[0] for b in BUSINESSES): name = f"{name} {i + 1}"
    hue = (i * 0.61803398875) % 1.0
    primary = hexcolor(hue, 0.72, 0.62)
    accent = hexcolor(hue + 0.38, 0.65, 0.95)
    slug = "".join(c for c in name.lower() if c.isalnum())
    return (name, primary, accent, OFFERS[i % len(OFFERS)], CTAS[(i * 3) % len(CTAS)], f"(555) 01{i % 100:02d}-{1000 + i}", f"{slug}.example")

def draw_shape(d, kind, primary, accent):
    if kind == "circle": d.ellipse((20, 20, 380, 380), fill=primary)
    elif kind == "hexagon": d.polygon([(200, 15), (365, 105), (365, 295), (200, 385), (35, 295), (35, 105)], fill=primary)
    elif kind == "diamond": d.polygon([(200, 10), (390, 200), (200, 390), (10, 200)], fill=primary)
    elif kind == "shield": d.polygon([(40, 30), (360, 30), (360, 230), (200, 390), (40, 230)], fill=primary)
    else: d.rounded_rectangle((20, 20, 380, 380), radius=70, fill=primary)
    d.ellipse((250, 250, 360, 360), fill=accent)

def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(p): return ImageFont.truetype(p, size)
    return ImageFont.load_default()

ALL = list(BUSINESSES)
for i in range(len(BUSINESSES), COUNT): ALL.append(extra_business(i))
ALL = ALL[:COUNT]
assert len({b[0] for b in ALL}) == len(ALL), "business names must be distinct"
assert len({(b[1], b[2]) for b in ALL}) == len(ALL), "color pairs must be distinct"

rows = []
for i, (name, primary, accent, offer, cta, phone, site) in enumerate(ALL):
    slug = f"biz{i+1:03d}" if COUNT > 99 else f"biz{i+1:02d}"
    # Distinct logo: coloured rounded square with initials, transparent corners.
    img = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    draw_shape(d, SHAPES[i % len(SHAPES)] if i >= 10 else "rounded", primary, accent)
    initials = "".join(w[0] for w in name.split()[:2]).upper()
    f = font(150)
    w = d.textlength(initials, font=f)
    d.text(((400 - w) / 2, 120), initials, font=f, fill="white")
    img.save(f"{out}/{slug}-logo.png")
    # Distinct product picture: a tinted scene with the business initials on a "product" tile.
    prod = Image.new("RGB", (800, 800), primary)
    pd = ImageDraw.Draw(prod)
    pd.ellipse((-200, 450, 1000, 1500), fill=accent)
    pd.rounded_rectangle((200, 160, 600, 560), radius=40, fill="white")
    pd.text((400 - pd.textlength(initials, font=font(160)) / 2, 270), initials, font=font(160), fill=primary)
    prod.save(f"{out}/{slug}-product.jpg", quality=92)
    rows.append({"business_name": name, "logo_url": f"__BASE__/{slug}-logo.png", "product_image_url": f"__BASE__/{slug}-product.jpg", "primary_color": primary, "accent_color": accent,
                 "headline": f"{name}: {offer.split(':')[0]}", "offer": offer, "cta": cta, "phone": phone, "website": site})

with open(f"{out}/businesses.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
json.dump(rows, open(f"{out}/businesses.json", "w"), indent=1)

# Master video: 8 s, 1280x720 (+ a tall version), gradient motion with a 440 Hz tone so audio can be verified.
def master(name, size):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"gradients=s={size}:d=8:r=30:speed=0.03",
                    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=8",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", f"{out}/{name}"], check=True)
master("master-16x9.mp4", "1280x720")
master("master-9x16.mp4", "720x1280")
master("master-1x1.mp4", "1080x1080")
print("assets in", out, "businesses:", len(rows))
