from django.db import models
from school.models import Examination, StaffProfile


class Window(models.Model):
    exam = models.ForeignKey(Examination, on_delete=models.CASCADE)
    day = models.DateField()
    start = models.TimeField()
    end = models.TimeField()
    available = models.ManyToManyField(StaffProfile)

    def __str__(self):
        return f"{self.exam} {self.day} {self.start}"


class Publication(models.Model):
    exam = models.ForeignKey(Examination, on_delete=models.PROTECT)
    version = models.PositiveIntegerField()
    papers = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["exam", "version"], name="exam_version")]
