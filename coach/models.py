from django.db import models
from school.models import ParentStudent, LessonNote, PracticeQuestion, PracticeResponse, SchoolClass, StaffProfile


class Permission(models.Model):
    link = models.OneToOneField(ParentStudent, on_delete=models.CASCADE)
    approved_class = models.ForeignKey(SchoolClass, on_delete=models.CASCADE)
    eligible = models.BooleanField(default=False)
    consent = models.BooleanField(default=False)
    expires = models.DateField()
    remaining = models.PositiveIntegerField(default=0)


class Sample(models.Model):
    question = models.ForeignKey(PracticeQuestion, on_delete=models.CASCADE)
    note = models.ForeignKey(LessonNote, on_delete=models.CASCADE)
    reviewer = models.ForeignKey(StaffProfile, on_delete=models.CASCADE)
    hint = models.TextField()
    explanation = models.TextField()
    reviewed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["question", "note"], name="reviewed_sample")]


class Hint(models.Model):
    response = models.OneToOneField(PracticeResponse, on_delete=models.CASCADE)
    sample = models.ForeignKey(Sample, on_delete=models.CASCADE, related_name="shows")
    shown = models.DateTimeField(auto_now=True)
