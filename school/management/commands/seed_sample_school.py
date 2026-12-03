"""Idempotent sample records for the existing test student account."""
from datetime import date, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from school.models import (
    AcademicSession, Announcement, Assessment, AttendanceRecord, DisciplinaryIncident,
    Enrollment, ExamCandidate, ExamPaper, Examination, FeeStructure, Grade,
    InventoryItem, Invoice, InvoiceItem, LeaveRequest, LeaveType, LibraryBook,
    LibraryLoan, MedicalRecord, Message, Notification, Payment, PayrollRecord,
    ReportCard, Room, StaffAttendance, StaffProfile, StockTransaction,
    StudentTransport, Subject, SubjectAssignment, Term, TimetableEntry,
    TimetablePeriod, TransportRoute, Vehicle,
)

PREFIX = "SAMPLE"
YEAR = 2026


class Command(BaseCommand):
    help = "Create clearly labelled, repeatable sample school records for test.student."

    def add_arguments(self, parser):
        parser.add_argument("--student", default="test.student")

    @transaction.atomic
    def handle(self, *args, **options):
        user = get_user_model().objects.filter(username=options["student"], role="STUDENT").first()
        if not user or not hasattr(user, "student_profile"):
            raise CommandError("Create a student account and StudentProfile before seeding sample records.")
        student = user.student_profile
        school_class = student.school_class
        admin = get_user_model().objects.filter(role="SUPER_ADMIN").first()
        session, _ = AcademicSession.objects.get_or_create(
            name=f"{PREFIX} 2026/2027",
            defaults={"start_date": date(YEAR, 9, 1), "end_date": date(YEAR + 1, 7, 31), "is_active": False},
        )
        term, _ = Term.objects.get_or_create(
            session=session, number=1,
            defaults={"start_date": date(YEAR, 9, 1), "end_date": date(YEAR, 12, 18)},
        )
        Enrollment.objects.get_or_create(student=student, term=term, defaults={"school_class": school_class})
        teacher_user, created = get_user_model().objects.get_or_create(
            username="sample.teacher", defaults={"first_name": "Sample", "last_name": "Teacher", "role": "TEACHER"}
        )
        if created:
            teacher_user.set_unusable_password()
            teacher_user.save(update_fields=["password"])
        teacher, _ = StaffProfile.objects.get_or_create(
            user=teacher_user, defaults={"staff_number": "SAMPLE-STAFF-001", "job_title": "Teacher"}
        )
        room, _ = Room.objects.get_or_create(name="SAMPLE Classroom", defaults={"capacity": 30})
        subjects = []
        for code, name in [("SMP-MAT", "Mathematics"), ("SMP-ENG", "English Language"), ("SMP-SCI", "Basic Science")]:
            subject, _ = Subject.objects.get_or_create(code=code, defaults={"name": name})
            subjects.append(subject)
            SubjectAssignment.objects.get_or_create(
                teacher=teacher, subject=subject, school_class=school_class, term=term,
                defaults={"periods_per_week": 2},
            )
        periods = list(TimetablePeriod.objects.filter(period_type="TEACHING").order_by("number")[:3])
        if not periods:
            raise CommandError("No teaching periods configured; set them in Django admin first.")
        for weekday in range(1, 6):
            for index, period in enumerate(periods):
                subject = subjects[(weekday + index - 1) % len(subjects)]
                TimetableEntry.objects.get_or_create(
                    term=term, weekday=weekday, period=period, school_class=school_class,
                    defaults={
                        "subject": subject, "teacher": teacher, "room": room,
                        "start_time": period.start_time, "end_time": period.end_time,
                    },
                )
        for days_ago in range(1, 11):
            day = timezone.localdate() - timedelta(days=days_ago)
            if day.weekday() < 5:
                AttendanceRecord.objects.get_or_create(
                    student=student, date=day,
                    defaults={"status": "LATE" if days_ago == 4 else "PRESENT", "notes": "Sample attendance"},
                )
        for subject, score in zip(subjects, [Decimal("82"), Decimal("76"), Decimal("88")]):
            assessment, _ = Assessment.objects.get_or_create(
                title=f"{PREFIX} class assessment", subject=subject, school_class=school_class, term=term,
                defaults={"max_score": Decimal("100"), "date": date(YEAR, 11, 20)},
            )
            Grade.objects.get_or_create(
                assessment=assessment, student=student,
                defaults={"score": score, "teacher_comment": "Sample grade"},
            )
        ReportCard.objects.get_or_create(
            student=student, term=term,
            defaults={
                "published": True, "status": "PUBLISHED", "overall_average": Decimal("82.00"),
                "teacher_comment": "Sample report card for portal review.",
            },
        )
        exam, _ = Examination.objects.get_or_create(
            name=f"{PREFIX} First Term Examination", term=term,
            defaults={"start_date": date(YEAR, 12, 14), "end_date": date(YEAR, 12, 18)},
        )
        for index, subject in enumerate(subjects):
            paper, _ = ExamPaper.objects.get_or_create(
                examination=exam, subject=subject,
                defaults={
                    "exam_date": date(YEAR, 12, 14 + index), "start_time": time(9, 0),
                    "duration_minutes": 90, "room": room,
                },
            )
            ExamCandidate.objects.get_or_create(
                paper=paper, student=student,
                defaults={"room": room, "row": 1, "column": index + 1, "seat_number": index + 1},
            )
        FeeStructure.objects.get_or_create(
            name=f"{PREFIX} Tuition", term=term, defaults={"amount": Decimal("45000.00")}
        )
        invoice, _ = Invoice.objects.get_or_create(
            number="SAMPLE-INV-001",
            defaults={
                "student": student, "term": term, "due_date": date(YEAR, 12, 20),
                "status": "PARTIAL", "total": Decimal("45000.00"),
            },
        )
        InvoiceItem.objects.get_or_create(
            invoice=invoice, description="SAMPLE Tuition", defaults={"amount": Decimal("45000.00")}
        )
        Payment.objects.get_or_create(
            reference="SAMPLE-PAY-001",
            defaults={
                "invoice": invoice, "amount": Decimal("15000.00"), "method": "BANK",
                "paid_at": timezone.now(), "received_by": admin,
            },
        )
        for title, body in [
            ("SAMPLE: First term timetable", "The sample timetable is available under Schedule & exams."),
            ("SAMPLE: Examination seating", "Sample exam papers and seat assignments are available under Schedule & exams."),
        ]:
            Announcement.objects.get_or_create(
                title=title, defaults={
                    "body": body, "audience": "STUDENTS",
                    "published_at": timezone.now(), "published_by": admin,
                },
            )
        Notification.objects.get_or_create(
            recipient=user, title="SAMPLE: School records ready",
            defaults={"body": "Review the sample timetable, exams, and fee records in the portal."},
        )
        book, _ = LibraryBook.objects.get_or_create(
            isbn="SAMPLE-ISBN-001",
            defaults={"title": "SAMPLE Library Book", "author": "Nagari", "copies": 2, "available_copies": 1},
        )
        LibraryLoan.objects.get_or_create(
            book=book, borrower=user,
            defaults={"borrowed_at": timezone.now(), "due_date": timezone.localdate() + timedelta(days=14)},
        )
        vehicle, _ = Vehicle.objects.get_or_create(
            registration_number="SAMPLE-BUS-001", defaults={"driver_name": "Sample Driver"}
        )
        route, _ = TransportRoute.objects.get_or_create(
            name="SAMPLE School Route",
            defaults={"vehicle": vehicle, "stops": ["Sample Stop"], "fee": Decimal("5000.00")},
        )
        StudentTransport.objects.get_or_create(
            student=student, defaults={"route": route, "pickup_stop": "Sample Stop"}
        )
        StaffAttendance.objects.get_or_create(
            staff=teacher, date=timezone.localdate(),
            defaults={"status": "PRESENT", "clock_in": time(7, 30), "device_id": "SAMPLE"},
        )
        leave_type, _ = LeaveType.objects.get_or_create(name="SAMPLE Annual Leave", defaults={"max_days": 10})
        LeaveRequest.objects.get_or_create(
            staff=teacher, leave_type=leave_type, start_date=date(YEAR + 1, 1, 11),
            defaults={"end_date": date(YEAR + 1, 1, 12), "reason": "Sample leave request"},
        )
        PayrollRecord.objects.get_or_create(
            staff=teacher, period=date(YEAR, 12, 1),
            defaults={"gross_amount": Decimal("150000.00"), "deductions": Decimal("10000.00"), "paid": False},
        )
        item, _ = InventoryItem.objects.get_or_create(
            sku="SAMPLE-BOOK-001",
            defaults={"name": "SAMPLE Exercise Books", "category": "Stationery", "quantity": 20, "reorder_level": 5},
        )
        StockTransaction.objects.get_or_create(
            item=item, transaction_type="IN", note="SAMPLE initial stock",
            defaults={"quantity": 20, "recorded_by": admin},
        )
        Message.objects.get_or_create(
            sender=teacher_user, recipient=user, subject="SAMPLE School message",
            defaults={"body": "This is a sample message for portal testing."},
        )
        DisciplinaryIncident.objects.get_or_create(
            student=student, incident_date=date(YEAR, 11, 12), category="SAMPLE record",
            defaults={"description": "Sample record for admin testing only.", "resolved": True, "reported_by": admin},
        )
        MedicalRecord.objects.get_or_create(
            student=student, visit_date=date(YEAR, 11, 13), complaint="SAMPLE record",
            defaults={"diagnosis": "Sample only", "recorded_by": admin},
        )
        self.stdout.write(self.style.SUCCESS(
            f"Sample records ready for {student.admission_number}: student and admin modules."
        ))
