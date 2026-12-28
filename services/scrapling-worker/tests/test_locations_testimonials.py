"""Task 04 (VP-010 locations, VP-011 testimonials): branch records and customer quotes, published values only, backward compatible fields."""
import json
from business_extractor import extract_business_profile

URL = "https://acme.test/"


def ld(*nodes):
    return "".join(f'<script type="application/ld+json">{json.dumps(n)}</script>' for n in nodes)


def page(body="", head=""):
    return f"<html><head>{head}</head><body>{body}</body></html>"


def test_local_business_branch_keeps_parts_hours_map_geo_and_page():
    html = page(head=ld({
        "@context": "https://schema.org", "@type": "LocalBusiness", "name": "Acme Bakery", "telephone": "+1 512 555 0100",
        "address": {"@type": "PostalAddress", "streetAddress": "1 Main St", "addressLocality": "Austin", "addressRegion": "TX", "postalCode": "78701", "addressCountry": "US"},
        "geo": {"@type": "GeoCoordinates", "latitude": 30.2672, "longitude": -97.7431}, "hasMap": "https://maps.google.com/?cid=1", "url": "/locations/downtown",
        "openingHoursSpecification": [{"@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday", "Tuesday"], "opens": "09:00", "closes": "17:00"}],
    }))
    p = extract_business_profile({URL: html}, URL)
    loc = p.locations[0]
    assert (loc["city"], loc["region"], loc["postal_code"], loc["country"]) == ("Austin", "TX", "78701", "US")
    assert loc["map_url"] == "https://maps.google.com/?cid=1" and loc["page_url"] == "https://acme.test/locations/downtown"
    assert (loc["latitude"], loc["longitude"]) == (30.2672, -97.7431)
    assert loc["opening_hours"][0] == {"day": "monday", "open": "09:00", "close": "17:00"}
    assert "timezone" not in loc  # never guessed


def test_department_and_location_places_become_branches_but_event_venues_do_not():
    org = {"@context": "https://schema.org", "@type": "Organization", "name": "Acme", "address": "1 Main St, Austin",
           "department": [{"@type": "LocalBusiness", "name": "Acme North", "address": "9 North Rd, Dallas", "telephone": "+1 214 555 0100", "email": "north@acme.test"}],
           "location": [{"@type": "Place", "name": "Acme Harbour", "address": {"@type": "PostalAddress", "streetAddress": "5 Harbour Way", "addressLocality": "Galveston"}}]}
    event = {"@context": "https://schema.org", "@type": "Event", "name": "Bake sale", "startDate": "2026-12-20", "location": {"@type": "Place", "name": "Town Hall", "address": "7 Civic Sq, Austin"}}
    p = extract_business_profile({URL: page(head=ld(org, event))}, URL)
    names = {l.get("name") for l in p.locations}
    assert {"Acme North", "Acme Harbour"} <= names and "Town Hall" not in names
    assert p.name == "Acme" and p.address == "1 Main St, Austin"  # a branch never replaces the business itself
    north = next(l for l in p.locations if l.get("name") == "Acme North")
    assert north["email"] == "north@acme.test"


def test_same_address_written_two_ways_is_one_branch_and_fills_gaps():
    a = page(head=ld({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Acme", "address": "12 Oak Street, Suite 4, Austin"}))
    b = page(head=ld({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Acme", "address": "12 oak st. ste 4 austin", "telephone": "+1 512 555 0199"}))
    p = extract_business_profile({URL: a, URL + "b": b}, URL)
    assert len(p.locations) == 1 and p.locations[0]["phone"] == "+1 512 555 0199"


def test_address_block_reads_name_map_and_email_and_nothing_is_invented():
    html = page('<section><h3>Round Rock</h3><address>200 Oak Ave, Round Rock, TX 78664 <a href="https://www.google.com/maps/place/x">Directions</a> <a href="mailto:rr@acme.test">mail</a></address></section>')
    p = extract_business_profile({URL: html}, URL)
    loc = p.locations[0]
    assert loc["name"] == "Round Rock" and loc["map_url"].startswith("https://www.google.com/maps") and loc["email"] == "rr@acme.test"
    assert "latitude" not in loc and "opening_hours" not in loc and "timezone" not in loc


def test_review_markup_keeps_role_company_photo_best_rating_and_flags_platform():
    html = page(head=ld({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe", "review": [
        {"@type": "Review", "reviewBody": "Best espresso in town, friendly staff.", "author": {"@type": "Person", "name": "Ana", "jobTitle": "Chef", "worksFor": {"@type": "Organization", "name": "Casa"}, "image": "https://img.test/ana.jpg"},
         "reviewRating": {"@type": "Rating", "ratingValue": "4", "bestRating": "5"}, "datePublished": "2026-03-02"},
        {"@type": "Review", "reviewBody": "Great service every single visit.", "author": "Bo", "publisher": {"@type": "Organization", "name": "Trustpilot"}, "url": "https://www.trustpilot.com/reviews/abc"}]}))
    p = extract_business_profile({URL: html}, URL)
    a, b = p.testimonials[0], p.testimonials[1]
    assert (a.author_role, a.author_company, a.author_image, a.rating, a.best_rating, a.date) == ("Chef", "Casa", "https://img.test/ana.jpg", 4.0, 5.0, "2026-03-02")
    assert a.published_by is None and a.platform is None  # the site's own markup
    assert (b.platform, b.published_by, b.source_name) == ("trustpilot", "third_party", "Trustpilot")


def test_blockquote_in_a_what_customers_say_section_with_role_at_company():
    html = page('<section><h2>What our customers say</h2><figure><blockquote>The whole team made moving day easy and calm.</blockquote>'
                '<figcaption><cite>Jo Park, Owner at Park Florals</cite></figcaption></figure></section>')
    p = extract_business_profile({URL: html}, URL)
    t = p.testimonials[0]
    assert t.text.startswith("The whole team made moving day easy") and t.author == "Jo Park" and (t.author_role, t.author_company) == ("Owner", "Park Florals")


def test_quote_with_no_author_stays_anonymous_and_a_plain_blockquote_elsewhere_is_ignored():
    html = page('<div class="testimonial"><blockquote>Fast, tidy and fairly priced work.</blockquote></div><blockquote>Not a review, just a pull quote about baking.</blockquote>')
    p = extract_business_profile({URL: html}, URL)
    assert len(p.testimonials) == 1 and p.testimonials[0].author is None


def test_old_clients_ignore_the_new_fields_and_old_output_shape_is_kept():
    p = extract_business_profile({URL: page(head=ld({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe", "address": "3 Pine Rd, Austin"}))}, URL)
    d = p.model_dump()
    assert {"location_id", "name", "address", "city", "phone", "source_url", "method", "confidence"} <= set(d["locations"][0])
