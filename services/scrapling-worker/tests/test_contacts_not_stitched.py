"""Regression guard: a contact email, phone or social link is only ever a real value written on the page (a mailto: / tel: link, structured
data, or an address element), never text stitched together across neighbouring elements ("contact" + address + "postal" must not become
contactiana@iana.orgpostal). The studios' own page-text reader (businessEnrichment/extract.ts) had that defect; this keeps the worker's
contact fields honest too. Fixtures use made-up *.example addresses; nothing here touches the network."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from business_extractor import extract_business_profile  # noqa: E402

URL = "https://acme.example/"


def page(body):
    return f"<html><body>{body}</body></html>"


def emails(body):
    return [c.value for c in extract_business_profile({URL: page(body)}, URL).contact_points if c.kind == "email"]


def phones(body):
    return [c.value for c in extract_business_profile({URL: page(body)}, URL).contact_points if c.kind == "phone"]


def test_text_in_sibling_elements_is_never_run_into_one_address():
    assert emails("<span>contact</span><span>iana@acme.example</span><span>postal</span>") == []
    assert emails("<div>contact</div><div>iana@acme.example</div><div>postal</div>") == []


def test_a_mailto_link_is_taken_as_written_and_a_stitched_one_is_dropped():
    assert emails('<a href="mailto:Hello@Acme.example?subject=Hi">write</a>') == ["hello@acme.example"]
    assert emails('<a href="mailto:contactiana@iana.orgpostal">x</a>') == []


def test_obfuscated_text_is_not_turned_into_an_address():
    assert emails("<p>Write to name [at] acme.example today</p>") == []
    assert emails("<p>Write to name (at) acme (dot) example</p>") == []


def test_duplicate_and_case_variants_collapse_to_one_in_page_order():
    body = '<a href="mailto:Info@Acme.example">a</a><a href="mailto:info@acme.example">b</a><a href="mailto:sales@acme.example">c</a><a href="mailto:INFO@ACME.EXAMPLE">d</a>'
    assert emails(body) == ["info@acme.example", "sales@acme.example"]


def test_a_normal_footer_address_and_phone_link_come_through():
    body = '<footer><a href="mailto:hello@acme.example">Email us</a><a href="tel:+12125550100">Call</a></footer>'
    assert emails(body) == ["hello@acme.example"]
    assert len(phones(body)) == 1


def test_digits_in_separate_elements_do_not_become_a_phone_number():
    assert phones("<p>Call</p><p>212</p><p>555</p><p>0100</p>") == []
