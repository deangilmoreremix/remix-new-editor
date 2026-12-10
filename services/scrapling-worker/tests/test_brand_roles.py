from brand_style import roles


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
