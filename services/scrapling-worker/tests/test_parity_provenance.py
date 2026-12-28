"""RNE published_facts rows carry the OHB extracted/inferred label (VO-05 worker parity). Offline."""
import os

from business_extractor import extract_business_profile
from provenance import annotate

HERE = os.path.join(os.path.dirname(__file__), "fixtures")
BASE = "https://x.test/"


def profile(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as fh:
        p = extract_business_profile({BASE: fh.read()}, BASE)
    annotate(p, [])
    return p


def test_microdata_faq_is_extracted_and_class_pair_faq_is_inferred():
    assert [f.basis for f in profile("faq_microdata.html").faqs] == ["extracted"]
    assert {f.basis for f in profile("faq_plain.html").faqs} == {"inferred"}


def test_rating_keeps_its_method_so_a_reader_can_tell_published_from_labelled_text():
    assert profile("rating_text.html").rating_summary.method == "page-text"
    assert profile("rating_microdata.html").rating_summary.method == "microdata"
