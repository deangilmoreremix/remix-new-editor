from brand_style import roles
import brand_style


def test_heading_and_body_come_from_the_rules_that_name_them():
    css = "body{font-family:'Lato',Arial,sans-serif} h1,h2{font-family:'Playfair Display',serif} p{font-family:Lato}"
    assert roles(css) == {"heading": "Playfair Display", "body": "Lato"}


def test_a_role_the_css_does_not_name_stays_empty():
    assert roles("body{font-family:Inter}") == {"heading": None, "body": "Inter"}
    assert roles("h2{font-family:Oswald}") == {"heading": "Oswald", "body": None}
    assert roles("") == {"heading": None, "body": None}


def test_variables_and_generic_families_are_never_reported():
    assert roles("h1{font-family:var(--font-heading)} body{font-family:system-ui,sans-serif}") == {"heading": None, "body": None}


def test_media_query_rules_and_heading_classes_count():
    css = "@media (min-width:600px){.hero-title{font-family:'Bebas Neue'}} html{font-family:'Open Sans'}"
    assert roles(css) == {"heading": "Bebas Neue", "body": "Open Sans"}


from brand_style import role_styles


def test_weight_and_style_come_from_the_rules_that_state_them():
    css = "h1,h2{font-family:Oswald;font-weight:700;font-style:italic} body{font-weight:400} p{font-style:normal}"
    assert role_styles(css) == {"heading_weight": 700, "body_weight": 400, "heading_style": "italic", "body_style": "normal"}


def test_keywords_map_and_relative_or_variable_weights_are_not_reported():
    assert role_styles("h1{font-weight:bold} body{font-weight:normal}")["heading_weight"] == 700
    assert role_styles("h1{font-weight:bolder} body{font-weight:var(--w)} p{font-weight:450}") == {
        "heading_weight": None, "body_weight": None, "heading_style": None, "body_style": None}


def test_a_role_with_no_rule_stays_empty_and_the_commonest_value_wins():
    assert role_styles("")["heading_weight"] is None
    css = "h1{font-weight:600} h2{font-weight:600} h3{font-weight:800}"
    assert role_styles(css)["heading_weight"] == 600
    assert role_styles(".card-title{font-weight:300}")["heading_weight"] == 300


def test_computed_style_reads_first_named_family_weight_and_style():
    got = brand_style.from_computed(
        {"family": '"Playfair Display", Georgia, serif', "weight": "700", "style": "italic"},
        {"family": "Inter, -apple-system, sans-serif", "weight": "400", "style": "normal"},
    )
    assert got["heading"] == "Playfair Display" and got["heading_weight"] == 700 and got["heading_style"] == "italic"
    assert got["body"] == "Inter" and got["body_weight"] == 400 and got["body_style"] == "normal"


def test_computed_style_reports_nothing_for_a_system_font_or_odd_weight():
    got = brand_style.from_computed({"family": "-apple-system, BlinkMacSystemFont, sans-serif", "weight": "450", "style": "oblique"}, None)
    assert got["heading"] is None and got["heading_weight"] is None and got["heading_style"] is None
    assert got["body"] is None and got["body_weight"] is None


def test_rendered_style_fills_the_brand_and_keeps_existing_values():
    from crawler import ScraplingCrawler  # noqa: PLC0415
    from schemas import BusinessProfile, BrandProfile  # noqa: PLC0415

    c = ScraplingCrawler.__new__(ScraplingCrawler)
    c._rendered_style = {"heading": {"family": "Oswald, sans-serif", "weight": "700", "style": "normal"}, "body": {"family": "Lato", "weight": "400", "style": "normal"}}
    p = BusinessProfile()
    p.brand = BrandProfile(source_url="https://x.test", confidence=0.6, heading_font="Kept Font")
    c._apply_rendered_style(p, "https://x.test")
    assert p.brand.heading_font == "Kept Font" and p.brand.body_font == "Lato" and p.brand.heading_weight == 700
    c._rendered_style = None
    p2 = BusinessProfile()
    c._apply_rendered_style(p2, "https://x.test")
    assert p2.brand is None
