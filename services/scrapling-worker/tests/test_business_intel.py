"""What the extractor must say about a local business from a realistic site: who it is, how to reach it, where it works, who runs it."""
import json

from business_extractor import extract_business_profile

URL = "https://acme.example/"
LD = {
    "@context": "https://schema.org", "@type": "Plumber", "name": "Acme Plumbing", "url": URL,
    "description": "Family-owned plumbers serving Tampa since 1987.",
    "telephone": "+1 813 555 0100", "email": "hello@acme.example", "foundingDate": "1987",
    "address": {"@type": "PostalAddress", "streetAddress": "1 Main St", "addressLocality": "Tampa", "addressRegion": "FL", "postalCode": "33602"},
    "openingHoursSpecification": [{"dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "opens": "08:00", "closes": "17:00"}],
    "sameAs": ["https://www.facebook.com/acmeplumbing", "https://www.instagram.com/acmeplumbing", "https://www.linkedin.com/company/acme",
               "https://x.com/acme", "https://www.youtube.com/@acme", "https://www.tiktok.com/@acme"],
    "founder": {"@type": "Person", "name": "John Smith", "jobTitle": "Owner"},
    "employee": [{"@type": "Person", "name": "Anna Lee", "jobTitle": "Lead technician"}],
    "knowsAbout": ["Drain cleaning", "Water heaters"],
    "areaServed": ["Tampa", "St. Petersburg"],
}
HOME = (f'<html><head><title>Acme Plumbing | Tampa plumbers</title><meta name="description" content="Plumbers in Tampa.">'
        f'<script type="application/ld+json">{json.dumps(LD)}</script></head><body><h1>Tampa plumbers you can trust</h1>'
        f'<p>Why choose us: 24/7 emergency service, upfront pricing, licensed and insured.</p>'
        f'<p>We are a family-owned company with a 100% satisfaction guarantee.</p></body></html>')
profile = lambda pages=None: extract_business_profile(pages or {URL: HOME}, URL)


def test_name_and_the_kind_of_business_come_from_the_structured_data():
    p = profile()
    assert p.name == "Acme Plumbing"
    assert p.category == "Plumber"          # the most specific type the page states, not a guess


def test_a_generic_type_is_not_reported_as_the_kind_of_business():
    ld = {**LD, "@type": "LocalBusiness"}
    p = profile({URL: HOME.replace(json.dumps(LD), json.dumps(ld))})
    assert p.category is None


def test_the_business_own_description_is_used_before_the_first_paragraph_of_the_page():
    assert profile().about_text == "Family-owned plumbers serving Tampa since 1987."


def test_contact_details_keep_where_and_how_they_were_found():
    p = profile()
    assert (p.phone.value, p.phone.method) == ("+1 813 555 0100", "json-ld")
    assert (p.email.value, p.email.method) == ("hello@acme.example", "json-ld")
    assert p.address == "1 Main St, Tampa, FL, 33602" and p.city == "Tampa"


def test_opening_hours_are_listed_per_day():
    hours = {h.day: (h.open, h.close) for h in profile().opening_hours}
    assert hours["monday"] == ("08:00", "17:00") and hours["friday"] == ("08:00", "17:00") and "saturday" not in hours


def test_every_published_social_profile_is_kept_by_network():
    assert profile().social_profiles == {
        "facebook": "https://www.facebook.com/acmeplumbing", "instagram": "https://www.instagram.com/acmeplumbing",
        "linkedin": "https://www.linkedin.com/company/acme", "x": "https://x.com/acme",
        "youtube": "https://www.youtube.com/@acme", "tiktok": "https://www.tiktok.com/@acme",
    }


def test_the_owner_and_the_team_are_found_with_their_roles():
    people = {x.name: x.role for x in profile().people}
    assert people == {"John Smith": "Owner", "Anna Lee": "Lead technician"}


def test_history_specialties_and_the_area_served_are_kept_word_for_word():
    p = profile()
    assert [h.text for h in p.history][0] == "Founded in 1987"          # the structured date first, then the family sentence the page itself wrote
    points = {sp.kind: sp.text for sp in p.selling_points if sp.kind in ("specialty", "service_area")}
    assert points == {"specialty": "Drain cleaning, Water heaters", "service_area": "Serves Tampa, St. Petersburg"}


def test_what_sets_the_business_apart_is_typed_and_cited():
    kinds = {sp.kind for sp in profile().selling_points}
    assert {"credential", "guarantee"} <= kinds                      # one sentence gives one kind; "family-owned" is read as history
    assert all(sp.source_url == URL for sp in profile().selling_points)


def test_two_branches_become_two_locations_each_with_its_own_phone():
    two = [
        {"@type": "Plumber", "name": "Acme Plumbing Tampa", "telephone": "813-555-0100",
         "address": {"streetAddress": "1 Main St", "addressLocality": "Tampa", "addressRegion": "FL"}},
        {"@type": "Plumber", "name": "Acme Plumbing Orlando", "telephone": "407-555-0199",
         "address": {"streetAddress": "9 Lake Rd", "addressLocality": "Orlando", "addressRegion": "FL"}},
    ]
    html = f'<html><head><script type="application/ld+json">{json.dumps(two)}</script></head><body></body></html>'
    p = extract_business_profile({URL: html}, URL)
    assert p.multi_location is True
    assert {(loc["city"], loc["phone"]) for loc in p.locations} == {("Tampa", "813-555-0100"), ("Orlando", "407-555-0199")}


def test_a_page_with_no_such_facts_gives_blanks_and_never_invented_values():
    p = extract_business_profile({URL: "<html><body><p>Hello.</p></body></html>"}, URL)
    assert (p.category, p.phone, p.email, p.address, p.people, p.history) == (None, None, None, None, [], [])
    assert p.opening_hours == [] and p.social_profiles == {}


def test_a_trade_type_with_only_a_name_is_still_read_as_the_business():
    ld = {"@type": "Plumber", "name": "Acme Plumbing", "slogan": "We fix it right"}
    html = f'<html><head><script type="application/ld+json">{json.dumps(ld)}</script></head><body></body></html>'
    p = extract_business_profile({URL: html}, URL)
    assert (p.name, p.category) == ("Acme Plumbing", "Plumber")
    assert p.brand.slogan == "We fix it right"


def test_the_pages_own_summary_is_the_description_before_whatever_paragraph_comes_first():
    html = ('<html><head><meta name="description" content="Family plumbers serving Tampa since 1998."></head><body>'
            '<p>Spring special: 20% off drain cleaning with code SPRING20, new customers only. Limited time offer today.</p></body></html>')
    p = extract_business_profile({"https://x.test/": html}, "https://x.test/")
    assert p.about_text == "Family plumbers serving Tampa since 1998." and p.about_source_url == "https://x.test/"


def test_without_a_summary_the_first_paragraphs_are_the_description_as_before():
    html = "<html><body><p>We are a family run plumbing company serving the whole of the city and the surrounding towns.</p></body></html>"
    p = extract_business_profile({"https://x.test/": html}, "https://x.test/")
    assert p.about_text.startswith("We are a family run plumbing company")
