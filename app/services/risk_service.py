
"""
Sonic Verify - Risk Assessment Service

Provides phone reputation, contextual risk assessment,
voice-cloning risk assessment, and voice summaries.
"""

import re
from dataclasses import dataclass

from app import config
from app.schemas.analysis import (
    RiskAssessment,
    RiskBreakdown,
    ScoreComponent,
)


DISCLAIMER = (
    "Risk assessments are indicators only and do not "
    "confirm that a caller is fraudulent."
)


@dataclass
class RiskResult:
    assessment: RiskAssessment
    context_risk: float
    recommendation: str


def get_number_risk_level(report_count: int) -> str:
    """Determine phone-number reputation from community reports."""

    if not isinstance(report_count, int) or isinstance(report_count, bool):
        raise TypeError("Report count must be an integer.")

    if report_count < 0:
        raise ValueError("Report count cannot be negative.")

    if report_count == 0:
        return "UNKNOWN"
    if report_count == 1:
        return "LOW"
    if report_count <= 3:
        return "MEDIUM"
    return "HIGH"


def _has_sensitive_identity(identity_claim: str) -> bool:
    """Check configured sensitive identity keywords."""

    keywords = getattr(config, "SENSITIVE_IDENTITY_KEYWORDS", [])

    # Include common role variants.
    keywords = list(keywords) + ["banker"]

    text = identity_claim.lower()

    return any(
        re.search(r"(?<!\w)" + re.escape(word.lower()) + r"(?!\w)", text)
        for word in keywords
    )


def calculate_context_risk(
    financial_request: bool = False,
    identity_claim: str = "",
) -> float:
    """Return contextual risk between 0.0 and 1.0."""

    if not isinstance(financial_request, bool):
        raise TypeError("financial_request must be a boolean.")

    if not isinstance(identity_claim, str):
        raise TypeError("identity_claim must be a string.")

    score = 0.0

    if financial_request:
        score += 0.60

    if _has_sensitive_identity(identity_claim):
        score += 0.40

    return min(score, 1.0)


def voice_summary(synthetic_probability) -> str:
    """Explain the model output without claiming certainty."""

    if synthetic_probability is None:
        return (
            "Voice analysis is unavailable. "
            "The authenticity of this audio could not be assessed."
        )

    probability = float(synthetic_probability)

    if not 0.0 <= probability <= 1.0:
        raise ValueError("Synthetic probability must be between 0 and 1.")

    percentage = probability * 100

    if probability >= 0.65:
        interpretation = "elevated"
    elif probability >= 0.35:
        interpretation = "uncertain"
    else:
        interpretation = "low"

    return (
        f"The model estimates a {percentage:.1f}% synthetic-voice "
        f"probability, indicating {interpretation} synthetic-voice risk. "
        "This is a model estimate, not proof of voice cloning."
    )


def assess_risk(
    synthetic_probability=None,
    financial_request: bool = False,
    identity_claim: str = "",
) -> RiskResult:
    """
    Combine available voice evidence and contextual signals.

    Voice weight: 70%
    Context weight: 30%

    When voice detection is unavailable, context is assessed separately
    and the overall score receives a conservative uncertainty floor.
    """

    if synthetic_probability is not None:
        if isinstance(synthetic_probability, bool):
            raise TypeError("Synthetic probability must be numeric.")

        synthetic_probability = float(synthetic_probability)

        if not 0.0 <= synthetic_probability <= 1.0:
            raise ValueError(
                "Synthetic probability must be between 0 and 1."
            )

    context = calculate_context_risk(
        financial_request=financial_request,
        identity_claim=identity_claim,
    )

    voice_available = synthetic_probability is not None

    if voice_available:
        voice_weight = 0.70
        context_weight = 0.30

        voice_contribution = synthetic_probability * voice_weight
        context_contribution = context * context_weight

        final_score = voice_contribution + context_contribution

        voice_component = ScoreComponent(
            risk=synthetic_probability,
            weight=voice_weight,
            contribution=voice_contribution,
        )

        context_component = ScoreComponent(
            risk=context,
            weight=context_weight,
            contribution=context_contribution,
        )

    else:
        voice_component = ScoreComponent(
            risk=None,
            weight=0.0,
            contribution=0.0,
        )

        context_weight = 1.0

        context_component = ScoreComponent(
            risk=context,
            weight=context_weight,
            contribution=context,
        )

        # Do not interpret missing model output as proof of safety.
        uncertainty_floor = float(config.RISK_LEVEL_UNCERTAIN_MIN)
        final_score = max(context, uncertainty_floor)

    final_score = round(min(max(final_score, 0.0), 1.0), 4)

    if final_score >= config.RISK_LEVEL_HIGH_MIN:
        risk_level = "HIGH"
    elif final_score >= config.RISK_LEVEL_UNCERTAIN_MIN:
        risk_level = "UNCERTAIN"
    else:
        risk_level = "LOW"

    reasons = []

    if voice_available:
        reasons.append(
            "Voice-cloning model output was included in the assessment."
        )
    else:
        reasons.append(
            "Voice detection was unavailable; the result is uncertain."
        )

    if financial_request:
        reasons.append("A financial request was indicated.")

    if _has_sensitive_identity(identity_claim):
        reasons.append(
            "A sensitive identity claim was indicated."
        )

    if not financial_request and not identity_claim.strip():
        reasons.append("No additional contextual risk signals were provided.")

    if not voice_available:
        reasons.append(
            "A minimum uncertainty score was applied because voice "
            "authenticity could not be assessed."
        )

    if risk_level == "HIGH":
        recommendation = (
            "Do not rely on this call alone. Independently verify the "
            "caller's identity through a trusted contact channel."
        )
    elif risk_level == "UNCERTAIN":
        recommendation = (
            "Treat this result cautiously. Verify the caller's identity "
            "independently before taking action."
        )
    else:
        recommendation = (
            "No elevated risk was identified by the available signals. "
            "This does not guarantee that the caller is genuine."
        )

    assessment = RiskAssessment(
        risk_score=final_score,
        risk_level=risk_level,
        summary=(
            "Risk assessment based on available voice and contextual "
            "signals. This result is indicative, not conclusive."
        ),
        voice_analysis_used=voice_available,
        reasons=reasons,
        breakdown=RiskBreakdown(
            voice=voice_component,
            number=ScoreComponent(
                risk=None,
                weight=0.0,
                contribution=0.0,
            ),
            context=context_component,
        ),
    )

    return RiskResult(
        assessment=assessment,
        context_risk=context,
        recommendation=recommendation,
    )
