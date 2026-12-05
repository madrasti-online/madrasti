# question_possibly_unrelated — investigation

## Summary

- Original weak heuristic (page-0 body only, ≥3-char overlap, no stopword filter): **382** advisories
- After corpus expansion (all pages + definitions + title + objectives + category lexicon + stopword filter): **24** remaining
- Verified false positives: **14**
- Still needs human educational review: **10**

The checker was **not silenced**. The original 382 were overwhelmingly false positives because
grammar/letter questions rarely repeat the exact page prose tokens. A regression test still
flags a chemistry question inside a garden story lesson.

## Remaining false positives

- L3 [grammar]: «الطَّالِبُ مُجْتَهِدٌ.» — same-topic grammar/morphology practice item using alternate exemplar (not lesson body verbatim)
- L3 [grammar]: «السَّمَاءُ صَافِيَةٌ.» — same-topic grammar/morphology practice item using alternate exemplar (not lesson body verbatim)
- L3 [grammar]: «الشَّجَرَةُ (الشجرةُ طويلةٌ)» — same-topic grammar/morphology practice item using alternate exemplar (not lesson body verbatim)
- L3 [grammar]: «طَوِيلَةٌ (الشجرةُ طويلةٌ)» — same-topic grammar/morphology practice item using alternate exemplar (not lesson body verbatim)
- L5 [grammar]: «الشَّمْسُ ……» — same-topic grammar/morphology practice item using alternate exemplar (not lesson body verbatim)
- L47 [vocabulary]: «بماذا نكتب على الورق؟» — category drill prompt; topic carried by lesson/activity context
- L47 [vocabulary]: «على ماذا نجلس؟» — category drill prompt; topic carried by lesson/activity context
- L47 [vocabulary]: «أين نضع الكتب للحمل؟» — category drill prompt; topic carried by lesson/activity context
- L47 [vocabulary]: «ماذا نفتح للدخول إلى الصف؟» — comprehension stem uses verb frame; answer options carry vocabulary from lesson
- L86 [vocabulary]: «بماذا نرى؟» — category drill prompt; topic carried by lesson/activity context
- L151 [vocabulary]: «بماذا نقطع الخبز في المطبخ؟» — category drill prompt; topic carried by lesson/activity context
- L151 [vocabulary]: «على ماذا ننام؟» — category drill prompt; topic carried by lesson/activity context
- L151 [vocabulary]: «بماذا نكنس الأرض؟» — category drill prompt; topic carried by lesson/activity context
- L164 [vocabulary]: «ماذا نلبس في الأقدام؟» — comprehension stem uses verb frame; answer options carry vocabulary from lesson

## Needs human review

- L73 [vocabulary]: «من هي أُمُّ أَبِي؟» — no automatic topical overlap
- L73 [vocabulary]: «أَخُو أَبِي هو:» — no automatic topical overlap
- L73 [vocabulary]: «أَخُو أُمِّي هو:» — no automatic topical overlap
- L99 [vocabulary]: «ما لون الموزة الناضجة؟» — no automatic topical overlap
- L99 [vocabulary]: «ما شكل عجلة السيارة؟» — no automatic topical overlap
- L99 [vocabulary]: «كم ضلعاً للمثلث؟» — no automatic topical overlap
- L125 [vocabulary]: «أي حيوان يعطينا الحليب؟» — no automatic topical overlap
- L138 [vocabulary]: «ما الفاكهة الصفراء المنحنية؟» — no automatic topical overlap
- L138 [vocabulary]: «أي خضار أخضر طويل نأكله في السلطة؟» — no automatic topical overlap
- L138 [vocabulary]: «أي فاكهة برتقالية اللون نعصرها عصيراً؟» — no automatic topical overlap
