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
    TimetablePeriod, TransportRoute, Vehicle, LearningTopic, PracticeQuestion,
    PracticeSet, ReadingPassage,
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
        subject_specs = [
            ("SMP-MAT", "Mathematics"), ("SMP-ENG", "English Language"), ("SMP-SCI", "Basic Science"),
            ("SMP-BIO", "Biology"), ("SMP-CHM", "Chemistry"), ("SMP-PHY", "Physics"),
            ("SMP-ECO", "Economics"), ("SMP-GOV", "Government"), ("SMP-GEO", "Geography"),
            ("SMP-LIT", "Literature in English"),
        ]
        for code, name in subject_specs:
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
        mathematics = subjects[0]
        topic, _ = LearningTopic.objects.get_or_create(
            subject=mathematics, name=f"{PREFIX}: Number operations",
            defaults={"description": "Original demo topic for the practice workflow."},
        )
        practice_set, _ = PracticeSet.objects.get_or_create(
            title=f"{PREFIX}: JAMB-style and WAEC-style starter questions",
            defaults={
                "subject": mathematics, "topic": topic, "kind": "PRACTICE", "status": "APPROVED",
                "source_reference": "Original demo content; exam-style format only; not an official JAMB or WAEC paper.",
                "rights_confirmed": True, "approved_by": admin, "approved_at": timezone.now(),
            },
        )
        for position, prompt, options, answer, explanation in [
            (1, "JAMB-style: If 3x + 5 = 20, what is the value of x?", ["3", "5", "7", "15"], "5", "Subtract 5 from both sides, then divide 15 by 3."),
            (2, "WAEC-style: A trader buys an item for N800 and sells it for N1,000. What is the percentage profit?", ["20%", "25%", "30%", "80%"], "25%", "Profit is N200; N200 divided by N800 is 0.25, or 25%."),
        ]:
            PracticeQuestion.objects.get_or_create(
                practice_set=practice_set, position=position,
                defaults={"prompt": prompt, "options": options, "answer_key": answer, "explanation": explanation, "points": 1, "licensed": True},
            )
        ReadingPassage.objects.get_or_create(
            subject=mathematics, title=f"{PREFIX}: Reading practice passage",
            defaults={"topic": topic, "body": "Original demo passage: Careful estimation helps a learner check whether a calculated answer is reasonable before submitting it.", "reading_level": "JSS 1", "status": "APPROVED", "rights_confirmed": True, "created_by": teacher_user},
        )
        question_bank = [
            ("Mathematics", "What is 15% of 200?", ["15", "20", "30", "45"], "30", "15/100 multiplied by 200 equals 30."),
            ("Mathematics", "If 2x - 4 = 10, what is x?", ["3", "5", "7", "14"], "7", "Add 4, then divide 14 by 2."),
            ("Mathematics", "What is the area of a rectangle 8 cm by 3 cm?", ["11 cm2", "22 cm2", "24 cm2", "48 cm2"], "24 cm2", "Area is length multiplied by width."),
            ("Mathematics", "Simplify 3/4 + 1/8.", ["4/12", "5/8", "7/8", "1"], "7/8", "Convert 3/4 to 6/8, then add 1/8."),
            ("Mathematics", "What is the next number in 2, 4, 8, 16?", ["18", "24", "30", "32"], "32", "Each term is multiplied by 2."),
            ("English Language", "Choose the word closest in meaning to 'rapid'.", ["slow", "quick", "quiet", "small"], "quick", "Rapid means fast or quick."),
            ("English Language", "Identify the verb in: 'The students revised carefully.'", ["students", "revised", "carefully", "the"], "revised", "Revised is the action word."),
            ("English Language", "Choose the correctly spelt word.", ["accomodate", "acommodate", "accommodate", "acomodate"], "accommodate", "Accommodate has two c's and two m's."),
            ("English Language", "What is the plural of 'analysis'?", ["analysises", "analysis", "analyses", "analysies"], "analyses", "Analyses is the irregular plural form."),
            ("English Language", "The opposite of 'scarce' is ___.", ["rare", "abundant", "little", "empty"], "abundant", "Abundant means available in large quantities."),
            ("Basic Science", "Which organ pumps blood around the body?", ["lung", "heart", "kidney", "liver"], "heart", "The heart pumps blood through the circulatory system."),
            ("Basic Science", "Water changes to vapour by ___.", ["freezing", "melting", "evaporation", "condensation"], "evaporation", "Evaporation is liquid changing to gas."),
            ("Basic Science", "Which is a renewable energy source?", ["coal", "petrol", "solar", "natural gas"], "solar", "Solar energy is replenished by sunlight."),
            ("Basic Science", "Plants make food mainly in their ___.", ["roots", "flowers", "leaves", "seeds"], "leaves", "Leaves contain chlorophyll for photosynthesis."),
            ("Basic Science", "The force that pulls objects toward Earth is ___.", ["friction", "gravity", "pressure", "magnetism"], "gravity", "Gravity attracts objects toward the Earth."),
            ("Biology", "The basic unit of life is the ___.", ["tissue", "organ", "cell", "system"], "cell", "All living organisms are made of cells."),
            ("Biology", "Which blood cells help fight infection?", ["red cells", "white cells", "platelets", "plasma"], "white cells", "White blood cells defend the body against pathogens."),
            ("Biology", "Photosynthesis requires chlorophyll and ___.", ["sound", "sunlight", "salt", "iron"], "sunlight", "Light energy drives photosynthesis."),
            ("Biology", "The organ responsible for gas exchange in humans is the ___.", ["heart", "lung", "stomach", "pancreas"], "lung", "Gas exchange occurs in the alveoli of the lungs."),
            ("Biology", "A group of similar cells performing a function is a ___.", ["tissue", "species", "habitat", "population"], "tissue", "Similar cells form tissues."),
            ("Chemistry", "What is the chemical symbol for oxygen?", ["Ox", "O", "Og", "C"], "O", "O is the symbol for oxygen."),
            ("Chemistry", "A substance with pH 3 is ___.", ["acidic", "neutral", "alkaline", "metallic"], "acidic", "Values below 7 are acidic."),
            ("Chemistry", "The change from solid directly to gas is ___.", ["melting", "sublimation", "boiling", "freezing"], "sublimation", "Sublimation skips the liquid state."),
            ("Chemistry", "Which particle has a negative charge?", ["proton", "neutron", "electron", "nucleus"], "electron", "Electrons carry negative charge."),
            ("Chemistry", "Water is made from hydrogen and ___.", ["nitrogen", "oxygen", "carbon", "chlorine"], "oxygen", "Water is H2O."),
            ("Physics", "The SI unit of force is the ___.", ["joule", "watt", "newton", "pascal"], "newton", "Force is measured in newtons."),
            ("Physics", "Speed is calculated as distance divided by ___.", ["mass", "time", "force", "energy"], "time", "Speed equals distance over time."),
            ("Physics", "Which device measures electric current?", ["voltmeter", "ammeter", "barometer", "thermometer"], "ammeter", "An ammeter measures current."),
            ("Physics", "Energy stored in a raised object is ___.", ["kinetic", "chemical", "gravitational potential", "sound"], "gravitational potential", "Height gives an object gravitational potential energy."),
            ("Physics", "Light travels fastest through ___.", ["glass", "water", "air", "vacuum"], "vacuum", "Light has its maximum speed in a vacuum."),
            ("Economics", "The basic economic problem is ___.", ["abundance", "scarcity", "inflation", "taxation"], "scarcity", "Resources are limited while wants are unlimited."),
            ("Economics", "A rise in the general price level is called ___.", ["deflation", "inflation", "recession", "subsidy"], "inflation", "Inflation is a sustained rise in average prices."),
            ("Economics", "The reward for labour is usually called ___.", ["rent", "wages", "interest", "profit"], "wages", "Wages are payment for labour."),
            ("Economics", "When demand rises and supply stays constant, price tends to ___.", ["fall", "rise", "vanish", "remain zero"], "rise", "Higher demand places upward pressure on price."),
            ("Economics", "A market with one seller is a ___.", ["monopoly", "duopoly", "oligopoly", "perfect market"], "monopoly", "A monopoly has a single dominant seller."),
            ("Government", "The arm of government that interprets laws is the ___.", ["executive", "legislature", "judiciary", "civil service"], "judiciary", "Courts and judges interpret laws."),
            ("Government", "A constitution is best described as ___.", ["a tax list", "the fundamental law of a state", "a party slogan", "a court fine"], "the fundamental law of a state", "It establishes governing principles and institutions."),
            ("Government", "The right to vote is known as ___.", ["franchise", "immunity", "diplomacy", "sovereignty"], "franchise", "Franchise means the right to vote."),
            ("Government", "A legislature with two chambers is ___.", ["unicameral", "bicameral", "unitary", "federal"], "bicameral", "Bi means two; a bicameral legislature has two chambers."),
            ("Government", "The Nigerian national legislature is called the ___.", ["National Assembly", "Federal Court", "Council of State", "Cabinet"], "National Assembly", "The Senate and House of Representatives form the National Assembly."),
            ("Geography", "Lines joining places of equal height are called ___.", ["isobars", "contours", "latitudes", "longitudes"], "contours", "Contour lines join points of equal elevation."),
            ("Geography", "The largest ocean is the ___.", ["Atlantic", "Indian", "Pacific", "Arctic"], "Pacific", "The Pacific Ocean is the largest."),
            ("Geography", "The process by which rocks are broken down is ___.", ["weathering", "folding", "eruption", "deposition"], "weathering", "Weathering breaks rocks down at or near the surface."),
            ("Geography", "A map scale shows the relationship between map distance and ___.", ["rainfall", "ground distance", "temperature", "population"], "ground distance", "Scale compares map measurements with real distances."),
            ("Geography", "The movement of people from one place to another is ___.", ["migration", "rotation", "erosion", "irrigation"], "migration", "Migration is movement of people between locations."),
            ("Literature in English", "A comparison using 'like' or 'as' is a ___.", ["metaphor", "simile", "irony", "pun"], "simile", "A simile makes an explicit comparison using like or as."),
            ("Literature in English", "The main character in a story is the ___.", ["antagonist", "protagonist", "narrator", "chorus"], "protagonist", "The protagonist is the central character."),
            ("Literature in English", "A poem's pattern of stressed and unstressed beats is its ___.", ["plot", "meter", "setting", "theme"], "meter", "Meter describes rhythmic pattern in verse."),
            ("Literature in English", "The central idea of a literary work is its ___.", ["theme", "stage", "scene", "rhyme"], "theme", "Theme is the central idea or message."),
            ("Literature in English", "A play is primarily written to be ___.", ["measured", "performed", "calculated", "classified"], "performed", "Drama is created for performance before an audience."),
        ]
        subject_lookup = {subject.name: subject for subject in subjects}
        for subject_name in [name for _, name in subject_specs]:
            subject = subject_lookup[subject_name]
            subject_topic, _ = LearningTopic.objects.get_or_create(
                subject=subject, name=f"{PREFIX}: Exam-style fundamentals",
                defaults={"description": "Original demo topic; not copied from an official examination."},
            )
            exam_set, _ = PracticeSet.objects.get_or_create(
                title=f"{PREFIX}: {subject_name} exam-style practice",
                defaults={
                    "subject": subject, "topic": subject_topic, "kind": "PRACTICE", "status": "APPROVED",
                    "source_reference": "Original demo content; JAMB/WAEC-style format only; not an official paper.",
                    "rights_confirmed": True, "approved_by": admin, "approved_at": timezone.now(),
                },
            )
            for position, (question_subject, prompt, options, answer, explanation) in enumerate(
                [item for item in question_bank if item[0] == subject_name], start=1
            ):
                PracticeQuestion.objects.get_or_create(
                    practice_set=exam_set, position=position,
                    defaults={"prompt": prompt, "options": options, "answer_key": answer, "explanation": explanation, "points": 1, "licensed": True},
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
