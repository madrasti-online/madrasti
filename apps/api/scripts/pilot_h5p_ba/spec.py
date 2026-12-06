"""Content specification for the H5P pilot lesson «حَرْفُ الْبَاءِ».

All Arabic strings below are taken verbatim from the pilot brief. Strings marked
``# UI`` are interface labels that were NOT in the brief (button captions etc.) and must
go through linguistic review before the pilot leaves private status.
"""
from __future__ import annotations

PILOT_EXTERNAL_ID = "MAD-AR-PILOT-H5P-BA-01"
PILOT_SLUG = "pilot-letter-ba-interactive-01"  # NOTE: must not contain "h5p" (tech-demo slug filter)
PILOT_TITLE = "حَرْفُ الْبَاءِ"
PACKAGE_DIR = "pilot-letter-ba"
PACKAGE_URL_PATH = f"/h5p-content/{PACKAGE_DIR}/h5p.json"

# the existing central-library lessons the final button opens (resolved by external_id)
LINKED_LIBRARY_EXTERNAL_IDS = ["MAD-AR-0001", "MAD-AR-0064"]
PRIMARY_LINKED_EXTERNAL_ID = "MAD-AR-0001"

SLIDES = {
    1: {"title": "التَّعَرُّفُ إِلَى الْحَرْفِ"},
    2: {"title": "أَشْكَالُ الْحَرْفِ"},
    3: {"title": "الْحَرَكَاتُ الْقَصِيرَةُ"},
    4: {"title": "كَلِمَاتٌ مُصَوَّرَةٌ"},
    5: {"title": "كِتَابَةُ الْحَرْفِ"},
    6: {"title": "هَيَّا نُجَرِّبُ!"},
}

S1_LETTER = "ب"
S1_NAME = "حَرْفُ الْبَاءِ"
S1_EXPLANATION = "لِحَرْفِ الْبَاءِ نُقْطَةٌ وَاحِدَةٌ تَحْتَهُ."
S1_AUDIO_PLACEHOLDER = "التَّسْجِيلُ الصَّوْتِيُّ سَيُضَافُ بَعْدَ الِاعْتِمَادِ."  # UI

# Slide 2 — (position label, form, example word, which ب occurrence is highlighted, accent)
# The form glyphs use tatweel (U+0640) exactly as the brief wrote them: بـ / ـبـ / ـب / ب.
S2_FORMS = [
    {"key": "initial", "label": "أَوَّلُ الْكَلِمَةِ", "form": "بـ", "word": "بَابٌ", "which": "first", "accent": "#E8590C"},
    {"key": "medial", "label": "وَسَطُ الْكَلِمَةِ", "form": "ـبـ", "word": "حَبْلٌ", "which": "first", "accent": "#7048E8"},
    {"key": "final_joined", "label": "آخِرُ الْكَلِمَةِ مُتَّصِلًا", "form": "ـب", "word": "كِتَابٌ", "which": "last", "accent": "#1C7ED6"},
    {"key": "final_isolated", "label": "مُنْفَصِلًا", "form": "ب", "word": "أَدَبٌ", "which": "last", "accent": "#2F9E44"},
]

# Slide 3
S3_CARDS = [
    {"key": "fatha", "front": "بَ", "back": "الْفَتْحَةُ", "accent": "#E8590C"},
    {"key": "kasra", "front": "بِ", "back": "الْكَسْرَةُ", "accent": "#7048E8"},
    {"key": "damma", "front": "بُ", "back": "الضَّمَّةُ", "accent": "#1C7ED6"},
]
S3_TURN = "اقْلِبِ الْبِطَاقَةَ"  # UI

# Slide 4  (asset = Fluent Emoji file stem, see build_package.ASSETS)
S4_WORDS = [
    {"key": "door", "word": "بَابٌ", "asset": "door.svg", "alt": "باب", "accent": "#E8590C"},
    {"key": "duck", "word": "بَطَّةٌ", "asset": "duck.svg", "alt": "بطة", "accent": "#F59F00"},
    {"key": "orange", "word": "بُرْتُقَالَةٌ", "asset": "tangerine.svg", "alt": "برتقالة", "accent": "#2F9E44"},
]

# Slide 5
S5_TEXT = "أَكْتُبُ حَرْفَ الْبَاءِ، ثُمَّ أَضَعُ نُقْطَةً وَاحِدَةً تَحْتَهُ."
S5_ALT = "رَسْمٌ مُتَحَرِّكٌ لِكِتَابَةِ حَرْفِ الْبَاءِ: يَبْدَأُ الْقَلَمُ مِنَ الْيَمِينِ إِلَى الْيَسَارِ ثُمَّ تُوضَعُ النُّقْطَةُ تَحْتَ الْحَرْفِ."  # UI (alt text)

# Slide 6
S6_QUESTION = "أَيُّ كَلِمَةٍ تَبْدَأُ بِحَرْفِ الْبَاءِ؟"
S6_OPTIONS = [("تُفَّاحَةٌ", False), ("بَطَّةٌ", True), ("سَمَكَةٌ", False)]
S6_CORRECT = "أَحْسَنْتَ! إِجَابَةٌ صَحِيحَةٌ."
S6_INCORRECT = "حَاوِلْ مَرَّةً أُخْرَى."
S6_CTA = "ابْدَأِ التَّدْرِيبَ"

# ---- UI strings (not in the brief) -------------------------------------------------------
UI_RETRY = "أَعِدِ الْمُحَاوَلَةَ"
UI_PREV = "السَّابِقَةُ"
UI_NEXT = "التَّالِيَةُ"

# Human-recording slots. Nothing here is ever synthesised: a slot only becomes audible when an
# approved human clip is supplied to the build (see build_package.py --audio-manifest).
AUDIO_SLOTS = [
    {"slot": "s1-intro", "text": f"{S1_NAME}. {S1_EXPLANATION}", "mode": "continuous", "note": "اسم الحرف ثم الجملة التوضيحية"},
    {"slot": "s3-fatha", "text": "بَ", "mode": "isolated", "note": "الحرف مع الفتحة"},
    {"slot": "s3-kasra", "text": "بِ", "mode": "isolated", "note": "الحرف مع الكسرة"},
    {"slot": "s3-damma", "text": "بُ", "mode": "isolated", "note": "الحرف مع الضمة"},
]

# Recorder instructions (the designated human recorder is «محمود» — no TTS, ever).
RECORDER_NAME_AR = "محمود"
RECORDER_NOTE_CONTINUOUS = (
    "تسجيل بشري بصوت الأستاذ محمود. اقرأ النص كما هو مكتوب بتشكيله الكامل، "
    "بلا زيادة ولا حذف، وبوقفة قصيرة عند النقطة. لا يُستعمل صوت اصطناعي."
)
RECORDER_NOTE_ISOLATED = (
    "تسجيل بشري بصوت الأستاذ محمود. انطق الحرف مع حركته القصيرة فقط كما هو مكتوب، "
    "دون مدّ ودون إضافة حرف آخر، ثم اسكت. لا يُستعمل صوت اصطناعي."
)

