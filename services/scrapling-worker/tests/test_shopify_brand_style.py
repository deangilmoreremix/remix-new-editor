import json

import brand_style
import shopify


def test_detects_shopify_markup():
    assert shopify.looks_like_shopify('<script src="https://cdn.shopify.com/s/x.js">')
    assert not shopify.looks_like_shopify("<html><body>plain</body></html>")


def test_parse_products_keeps_real_products_only():
    body = json.dumps({"products": [
        {"title": "Brass  Faucet", "handle": "brass-faucet", "variants": [{"price": "59.00"}, {"price": "49.5"}], "images": [{"src": "https://cdn.shopify.com/a.jpg"}]},
        {"title": "", "handle": "x"},
        {"title": "Bad handle", "handle": "../../etc/passwd"},
        {"title": "No image", "handle": "no-image", "variants": [], "images": [{"src": "http://insecure/a.jpg"}]},
    ]})
    out = shopify.parse_products(body, "https://shop.example/some/page")
    assert [p["name"] for p in out] == ["Brass Faucet", "No image"]
    assert out[0]["price"] == "49.50" and out[0]["image_url"] == "https://cdn.shopify.com/a.jpg"
    assert out[0]["source_url"] == "https://shop.example/products/brass-faucet"
    assert out[1]["price"] is None and out[1]["image_url"] is None


def test_parse_products_survives_garbage():
    for bad in ("", "not json", "[]", '{"products": "x"}', '{"products": [1, null]}'):
        assert shopify.parse_products(bad, "https://a.example") == []


def test_products_json_url_stays_on_the_same_host():
    assert shopify.products_json_url("https://shop.example/a/b?x=1") == "https://shop.example/products.json?limit=60"


def test_fonts_skip_generic_and_rank_by_use():
    css = "body{font-family:'Playfair Display',Georgia,serif} h1{font-family:'Playfair Display'} p{font-family:Inter,Arial,sans-serif} x{font-family:var(--f)}"
    assert brand_style.fonts(css) == ["Playfair Display", "Georgia", "Inter"]
    assert brand_style.fonts("") == []


def test_colors_prefer_named_brand_variables_and_ignore_greys():
    css = ":root{--primary:#8B272D;--accent:#dfbf87} a{color:#fff} b{color:#222} c{color:#264638} d{color:#264638}"
    c = brand_style.colors(css)
    assert c["primary"] == "#8b272d" and c["accent"] == "#dfbf87"
    assert "#ffffff" not in c["palette"] and "#222222" not in c["palette"]
    assert "#264638" in c["palette"]


def test_colors_fall_back_to_most_used_and_never_invent():
    assert brand_style.colors("a{color:#ff0000} b{color:#ff0000} c{color:#00ff00}")["primary"] == "#ff0000"
    assert brand_style.colors("a{color:#fff;background:#000}") == {"primary": None, "secondary": None, "accent": None, "palette": []}


def test_image_filter_drops_trackers_and_tiny_but_keeps_unknown_size():
    from image_filter import is_junk_image as j
    assert j("https://www.google-analytics.com/collect?x=1")
    assert j("https://a.example/img/1x1.gif")
    assert j("https://a.example/sprite.png")
    assert j("https://a.example/a.jpg", width="1", height="1")
    assert j("https://a.example/a.jpg", width="40px")
    assert not j("https://a.example/products/faucet.jpg")
    assert not j("https://a.example/a.jpg", width="600", height="400")
    assert not j("https://a.example/a.jpg")  # no size info -> keep
    assert not j("https://a.example/spritesheet-hero.jpg")  # 'sprite' only as a whole path word
