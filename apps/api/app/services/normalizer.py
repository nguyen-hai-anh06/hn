import re
import unicodedata

# Các cụm danh từ mà chữ đầu là thành phần cố hữu của tên, không được lược bỏ.
PROTECTED_PREFIX_TERMS: frozenset[str] = frozenset(
    {
        "con trung",
        "con nguoi",
        "con chau",
        "con roi",
        "chu tich",
        "chu nhat",
        "loai nguoi",
    }
)

_CLASSIFIER_PREFIX_RE = re.compile(r"^(?:con|loai|chu|be)\s+(.+)$")
_WHITESPACE_RE = re.compile(r"\s+")
_EDGE_PUNCT_CHARS = r"\s.,!?;:\"'`~()\[\]{}<>/\\|@#$%^&*+="
_PUNCT_EDGE_RE = re.compile(rf"^[{_EDGE_PUNCT_CHARS}]+|[{_EDGE_PUNCT_CHARS}]+$")
_NON_SLUG_RE = re.compile(r"[^a-z0-9]+")


def strip_vietnamese_accents(text: str) -> str:
    """Chuyển đổi chuỗi Tiếng Việt sang dạng không dấu (giữ nguyên cấu trúc chữ thường)."""
    nfc = unicodedata.normalize("NFC", text)
    replaced = nfc.replace("đ", "d").replace("Đ", "d")
    decomposed = unicodedata.normalize("NFD", replaced)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def normalize_text(text: str) -> str:
    """Chuẩn hóa chuỗi: NFC, bỏ dấu tiếng Việt, thường hóa, gom khoảng trắng."""
    if not text:
        return ""
    cleaned = _PUNCT_EDGE_RE.sub("", text.strip())
    if not cleaned:
        return ""
    no_accents = strip_vietnamese_accents(cleaned).lower()
    return _WHITESPACE_RE.sub(" ", no_accents).strip()


def normalize_query(text: str) -> str:
    """Chuẩn hóa truy vấn tìm kiếm và lược tiền tố phân loại phổ biến một cách an toàn."""
    normalized = normalize_text(text)
    if not normalized or normalized in PROTECTED_PREFIX_TERMS:
        return normalized

    match = _CLASSIFIER_PREFIX_RE.match(normalized)
    if match:
        remainder = match.group(1).strip()
        if len(remainder) >= 2:
            return remainder
    return normalized


def to_ascii_slug(text: str) -> str:
    """Tạo slug kebab-case ASCII ổn định từ tên loài vật."""
    normalized = normalize_text(text)
    slug = _NON_SLUG_RE.sub("-", normalized).strip("-")
    return slug
