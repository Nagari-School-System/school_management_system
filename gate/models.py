from django.db import models

from accounts.models import SchoolCard, User
from school.models import AttendanceRecord, StaffAttendance, StudentProfile


class Collector(models.Model):
    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE)
    label = models.CharField(max_length=100)
    active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.student.admission_number} / {self.label}"


class Arrival(models.Model):
    event_id = models.UUIDField(primary_key=True)
    device = models.CharField(max_length=100)
    card = models.ForeignKey(SchoolCard, on_delete=models.PROTECT)
    occurred = models.DateTimeField()
    received = models.DateTimeField(auto_now_add=True)
    student_record = models.ForeignKey(AttendanceRecord, null=True, on_delete=models.PROTECT)
    staff_record = models.ForeignKey(StaffAttendance, null=True, on_delete=models.PROTECT)


class Departure(models.Model):
    record = models.OneToOneField(AttendanceRecord, on_delete=models.PROTECT)
    collector = models.ForeignKey(Collector, on_delete=models.PROTECT)
    approved_by = models.ForeignKey(User, on_delete=models.PROTECT)
    occurred = models.DateTimeField(auto_now_add=True)
    reason = models.CharField(max_length=200)
