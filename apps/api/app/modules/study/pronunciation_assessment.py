"""
Extensible pronunciation assessment provider interface.

Inactive by default. Do not enable phoneme / articulation / iʿrāb scoring
until a validated Arabic pronunciation provider is integrated and reviewed.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class PronunciationAssessmentProvider(ABC):
    """Future provider for validated Arabic pronunciation assessment."""

    @property
    @abstractmethod
    def provider_id(self) -> str: ...

    @property
    @abstractmethod
    def capabilities(self) -> dict[str, bool]:
        """Declare which assessment dimensions are validated for production use."""

    @abstractmethod
    async def assess(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        expected_vocalised: str,
        context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """
        Return structured assessment. Implementations must not fabricate scores
        for unsupported dimensions.
        """


SUPPORTED_FUTURE_CAPABILITIES = {
    "phoneme_level": False,
    "arabic_articulation": False,
    "short_vowels": False,
    "shadda_sukoon": False,
    "long_vowels": False,
    "grammatical_endings": False,
    "fluency": False,
    "word_level_feedback": False,
    "phoneme_level_feedback": False,
}


class NullPronunciationAssessmentProvider(PronunciationAssessmentProvider):
    """Placeholder — always reports capabilities inactive."""

    @property
    def provider_id(self) -> str:
        return "null"

    @property
    def capabilities(self) -> dict[str, bool]:
        return dict(SUPPORTED_FUTURE_CAPABILITIES)

    async def assess(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        expected_vocalised: str,
        context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        return {
            "active": False,
            "provider": self.provider_id,
            "capabilities": self.capabilities,
            "detail": "لا يوجد موفّر تقييم نطق مفعّل — استخدم مراجعة المعلم أو تطابق الكلمات فقط",
        }


_ACTIVE: PronunciationAssessmentProvider = NullPronunciationAssessmentProvider()


def get_pronunciation_assessment_provider() -> PronunciationAssessmentProvider:
    return _ACTIVE


def set_pronunciation_assessment_provider(provider: PronunciationAssessmentProvider | None) -> None:
    """Replace active provider only after validation approval."""
    global _ACTIVE
    _ACTIVE = provider or NullPronunciationAssessmentProvider()
