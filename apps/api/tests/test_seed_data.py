import json
from pathlib import Path

from scripts.seed_db import _build_desired_aliases

DATA_PATH = Path(__file__).resolve().parent.parent / "app" / "data" / "curated_animals.json"

VALID_ENTITY_TYPES = {
    "extant_animal",
    "extinct_animal",
    "mythical_creature",
    "generic_group",
}
VALID_STATUSES = {"LC", "NT", "VU", "EN", "CR", "EW", "EX", "DOMESTIC", "MYTHICAL", "UNKNOWN"}


def test_curated_animals_dataset_integrity() -> None:
    entries = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    assert 80 <= len(entries) <= 120

    slugs: set[str] = set()
    sci_names: set[str] = set()
    vn_endemic_count = 0
    generic_count = 0
    extinct_count = 0
    mythical_count = 0

    for entry in entries:
        slug = entry["slug"]
        assert slug not in slugs, f"Trùng slug: {slug}"
        slugs.add(slug)

        sci = entry.get("scientific_name")
        if sci:
            sci_low = sci.lower()
            assert sci_low not in sci_names, f"Trùng scientific_name: {sci}"
            sci_names.add(sci_low)

        assert entry["entity_type"] in VALID_ENTITY_TYPES
        assert entry["conservation_status"] in VALID_STATUSES
        assert entry["short_description_vi"]
        assert entry["fun_fact_vi"]

        if entry.get("is_vietnam_endemic"):
            vn_endemic_count += 1
        if entry["entity_type"] == "generic_group":
            generic_count += 1
            assert entry.get("related_slugs"), f"Nhóm chung {slug} thiếu related_slugs"
        if entry["entity_type"] == "extinct_animal":
            extinct_count += 1
        if entry["entity_type"] == "mythical_creature":
            mythical_count += 1

        media_list = entry.get("media") or []
        assert len(media_list) >= 1, f"{slug} thiếu ảnh media"
        for m in media_list:
            assert m["url"].startswith("https://")
            assert m["author"]
            assert m["license"]
            assert m["source_name"]
            assert m["source_page_url"]

    assert vn_endemic_count >= 8
    assert generic_count >= 5
    assert extinct_count >= 5
    assert mythical_count >= 3

    for entry in entries:
        for rel_slug in entry.get("related_slugs") or []:
            assert rel_slug in slugs, f"related_slug không tồn tại: {rel_slug}"


def test_build_desired_aliases_deduplicates_and_strips_prefixes() -> None:
    sample = {
        "canonical_name_vi": "Lợn nhà",
        "english_name": "Domestic pig",
        "scientific_name": "Sus scrofa domesticus",
        "aliases": [
            {"text": "Lợn", "lang": "vi", "region": "north"},
            {"text": "Con heo", "lang": "vi", "region": "south"},
        ],
    }
    aliases = _build_desired_aliases(sample)
    norm_pairs = {(a["alias_normalized"], a["region"]) for a in aliases}
    assert ("lon nha", "standard") in norm_pairs
    assert ("lon", "north") in norm_pairs
    assert ("con heo", "south") in norm_pairs
    assert ("heo", "standard") in norm_pairs
    assert ("domestic pig", "standard") in norm_pairs
