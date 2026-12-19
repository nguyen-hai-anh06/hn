import pytest

from app.services.normalizer import normalize_query, normalize_text, to_ascii_slug


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Cá Lóc Đồng", "ca loc dong"),
        ("  Đười   ươi  ", "duoi uoi"),
        ("Côn trùng", "con trung"),
        ("Phượng hoàng!", "phuong hoang"),
        ("SAO LA", "sao la"),
        ("   ", ""),
    ],
)
def test_normalize_text(raw: str, expected: str) -> None:
    assert normalize_text(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("con heo", "heo"),
        ("Con Sao La", "sao la"),
        ("loài Voi Ma Mút", "voi ma mut"),
        ("chú mèo mướp", "meo muop"),
        ("bé cá hề", "ca he"),
        ("  cá   quả  ", "ca qua"),
        ("côn trùng", "con trung"),
        ("con côn trùng", "con trung"),
        ("con cá", "ca"),
        ("con", "con"),
        ("con a", "con a"),
        ("Đà điểu", "da dieu"),
    ],
)
def test_normalize_query_handles_prefixes_and_exceptions(raw: str, expected: str) -> None:
    assert normalize_query(raw) == expected


def test_normalize_text_handles_nfd_unicode() -> None:
    # 'Cá lóc' dạng NFD tổ hợp dấu rời
    nfd_input = "Ca\u0301 lo\u0301c"
    assert normalize_query(nfd_input) == "ca loc"


def test_to_ascii_slug() -> None:
    assert to_ascii_slug("Voọc chà vá chân nâu") == "vooc-cha-va-chan-nau"
    assert to_ascii_slug("Đồi mồi") == "doi-moi"
    assert to_ascii_slug("Rùa Hoàn Kiếm") == "rua-hoan-kiem"
