"""Expose only the released copy of scores to both family and student views."""
from .models import Grade, ReportCard


def grade_rows(grades):
    return [dict(weight=str(g.assessment.weight), topic=g.assessment.topic.name if g.assessment.topic_id else None, subject=g.assessment.subject.name, assessment=g.assessment.title,
                 score=str(g.score), max_score=str(g.assessment.max_score), term=str(g.assessment.term))
            for g in grades]


def released_grades(student):
    rows = []
    for report in ReportCard.objects.filter(student=student, published=True).order_by("-published_at"):
        revision = report.revisions.order_by("-version").first()
        if revision and "grades" in revision.snapshot:
            rows.extend(revision.snapshot["grades"])
            continue
        # Older cards have no frozen marks. Omit any scores changed after publication.
        cutoff = report.published_at or report.updated_at
        legacy = Grade.objects.filter(student=student, assessment__term=report.term,
                                      updated_at__lte=cutoff).select_related("assessment__subject", "assessment__term")
        rows.extend(grade_rows(legacy))
    return rows
