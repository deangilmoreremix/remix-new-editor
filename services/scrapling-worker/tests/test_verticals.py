"""Restaurant menus, vehicle inventory and property listings become catalog items, with only what the page states."""
import json
from business_extractor import extract_business_profile

URL = "https://example.com/x"


def page(ld):
    return f'<html><head><script type="application/ld+json">{json.dumps(ld)}</script></head><body></body></html>'


def run(ld):
    return extract_business_profile({URL: page(ld)}, URL, None)


def test_menu_items_nested_in_menu_sections():
    p = run({"@type": "Restaurant", "name": "Bella", "hasMenu": {"@type": "Menu", "hasMenuSection": [{"@type": "MenuSection", "name": "Pizza", "hasMenuItem": [
        {"@type": "MenuItem", "name": "Margherita", "description": "Tomato, basil", "image": "/m.jpg", "offers": {"@type": "Offer", "price": "12.50", "priceCurrency": "USD"}},
        {"@type": "MenuItem", "name": "Marinara"}]}]}})
    names = {i.name: i for i in p.products}
    assert set(names) == {"Margherita", "Marinara"}
    m = names["Margherita"]
    assert m.category == "menu" and m.amount == "12.50" and m.currency == "USD" and m.image_url.endswith("/m.jpg")
    assert names["Marinara"].amount is None and names["Marinara"].image_url is None


def test_vehicle_inventory_uses_stated_fields_only():
    p = run({"@graph": [
        {"@type": "Car", "name": "2022 Honda Civic", "image": "https://example.com/c.jpg", "offers": {"price": "21999", "priceCurrency": "USD", "availability": "https://schema.org/InStock"}},
        {"@type": "Vehicle", "brand": {"@type": "Brand", "name": "Ford"}, "model": "F-150", "vehicleModelDate": "2021"},
        {"@type": "Vehicle", "model": "Mystery"}]})
    by = {i.name: i for i in p.products}
    assert by["2022 Honda Civic"].category == "vehicle" and by["2022 Honda Civic"].availability == "in_stock"
    assert "2021 Ford F-150" in by and by["2021 Ford F-150"].amount is None
    assert len(p.products) == 2  # a vehicle with only a model is not named by guessing


def test_real_estate_listing():
    p = run({"@type": "RealEstateListing", "name": "3 bed house on Elm", "url": "/l/1", "image": ["/a.jpg", "/b.jpg"], "offers": {"price": "450000", "priceCurrency": "USD"}})
    it = p.products[0]
    assert it.category == "listing" and it.amount == "450000" and it.item_url == "https://example.com/l/1" and len(it.image_urls) == 1


def test_plain_product_unchanged():
    p = run({"@type": "Product", "name": "Mug", "category": "Kitchen"})
    assert p.products[0].category == "Kitchen"
