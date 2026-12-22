from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from accounts.test_helpers import fixture_code
from .models import (
    AcademicSession, Assessment, AttendanceRecord, Grade, InventoryItem, LeaveType, LibraryBook,
    LibraryLoan, Notification, ParentProfile, ParentStudent, PracticeAttempt, PracticeQuestion,
    PracticeSet, SchoolClass, StaffPerformanceRecord, StaffProfile, StudentProfile, Subject,
    Term, TransportRoute, LearningTopic, SubjectAssignment,
)


class SilverAcceptance(TestCase):
    def setUp(self):
        self.group = SchoolClass.objects.create(name="Test")
        self.children = [StudentProfile.objects.create(
            user=User.objects.create_user(username=f"learner{i}"), school_class=self.group,
            admission_number=f"A{i}") for i in range(3)]
        self.parent = ParentProfile.objects.create(user=User.objects.create_user(username="parent", role="PARENT"))
        for child in self.children[:2]:
            ParentStudent.objects.create(student=child, parent=self.parent)
        self.child = self.children[0]
        self.subject = Subject.objects.create(name="English", code="ENG")
        self.staff = StaffProfile.objects.create(staff_number="S1",
            user=User.objects.create_user(username="teacher", role="TEACHER"))
        self.today = timezone.localdate()

    def auth(self, user):
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {RefreshToken.for_user(user).access_token}"

    def post(self, path, **data):
        return self.client.post("/api/" + path, data, content_type="application/json")

    def test_family_scope_and_published_results(self):
        dates = dict(start_date=self.today, end_date=self.today + timedelta(days=90))
        term = Term.objects.create(session=AcademicSession.objects.create(name="Test", **dates), number=1, **dates)
        assessment = Assessment.objects.create(term=term, school_class=self.group, subject=self.subject,
                                               title="Quiz", max_score=20)
        grade = Grade.objects.create(assessment=assessment, student=self.child, score=15, teacher_comment="PRIVATE")
        record = AttendanceRecord.objects.create(student=self.child, date=self.today, notes="PRIVATE")
        def children():
            response = self.client.get("/api/family/portal/")
            self.assertNotContains(response, "PRIVATE")
            return response.json()["children"]
        self.auth(self.parent.user)
        self.assertEqual([c["id"] for c in children()], [c.pk for c in self.children[:2]])
        self.assertEqual(children()[0]["grades"], [])
        self.assertNotContains(self.client.get("/api/attendance/"), "PRIVATE")
        self.auth(self.staff.user)
        self.assertEqual(self.client.get("/api/family/portal/").status_code, 403)
        lead = User.objects.create_user(username="lead", role="PRINCIPAL", password="test")
        jwt = self.post("token/", username="lead", password="test", otp=fixture_code(lead)).json()["access"]
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + jwt
        for _ in range(2):
            self.assertEqual(self.post("attendance/review/", record_id=record.pk, status="LATE",
                                       notes="PRIVATE").status_code, 200)
        self.assertEqual(Notification.objects.filter(recipient=self.parent.user, title="Attendance updated").count(), 1)
        report = self.post("academics/report-cards/publish/", student_id=self.child.pk, term_id=term.pk)
        self.assertEqual(report.json()["overall_average"], "75.00")
        grade.score = 18
        grade.save()
        self.auth(self.parent.user)
        self.assertEqual(children()[0]["grades"][0]["score"], "15.00")
        self.auth(self.child.user)
        self.assertEqual(self.client.get(f"/api/students/{self.child.pk}/portal/").json()["grades"][0]["score"], "15.00")
        self.auth(self.parent.user)
        self.parent.students.remove(self.child)
        self.assertEqual([c["id"] for c in children()], [self.children[1].pk])

    def test_practice_lifecycle(self):
        self.auth(self.child.user)
        bank = PracticeSet.objects.create(subject=self.subject, title="sample", rights_confirmed=True)
        question = PracticeQuestion.objects.create(practice_set=bank, prompt="A?", answer_key="yes",
                                                   licensed=True, explanation="Explanation")
        PracticeQuestion.objects.create(practice_set=bank, prompt="private", answer_key="no", position=2)
        def start():
            return self.post("practice/attempts/", set_id=bank.pk)
        self.assertEqual(start().status_code, 404)
        bank.status = "APPROVED"
        bank.save()
        attempt = start().json()
        self.assertEqual(len(attempt["questions"]), 1)
        self.assertNotIn("explanation", attempt["questions"][0])
        self.assertNotIn("answer_key", attempt["questions"][0])
        path = f"practice/attempts/{attempt['id']}/"
        saved = self.client.patch("/api/" + path, {"question_id": question.pk, "answer": "yes"},
                                  content_type="application/json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(start().json()["questions"][0]["answer"], "yes")
        self.assertEqual(self.post(path + "submit/").json()["score"], 1)
        self.assertEqual(self.post(path + "submit/").status_code, 409)
        bank.status = "ARCHIVED"
        bank.save()
        self.assertEqual(self.client.get("/api/" + path).status_code, 403)
        bank.status = "APPROVED"
        bank.save()
        question.answer_key = "no"
        question.save()
        self.assertEqual(self.client.get("/api/" + path).json()["score"], 1)
        bank.kind, bank.duration_minutes = "MOCK", 1
        bank.save()
        timed = start().json()
        PracticeAttempt.objects.filter(pk=timed["id"]).update(expires_at=timezone.now()-timedelta(minutes=1))
        response = self.post(f"practice/attempts/{timed['id']}/submit/")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["attempt"]["status"], "TIMED_OUT")

    def test_assigned_class_summary_and_empty_history(self):
        self.auth(self.child.user)
        self.assertEqual(self.client.get("/api/practice/weekly-plan/").json()["focus_topics"], [])
        self.auth(self.staff.user)
        url = f"/api/practice/teacher-summary/?class_id={self.group.pk}"
        self.assertEqual(self.client.get(url).status_code, 403)
        dates = dict(start_date=self.today, end_date=self.today + timedelta(days=90))
        term = Term.objects.create(session=AcademicSession.objects.create(name="Test", **dates), number=1, **dates)
        assignment = SubjectAssignment.objects.create(teacher=self.staff, term=term, subject=self.subject,
                                                       school_class=self.group)
        for subject in (self.subject, Subject.objects.create(name="Other", code="OTH")):
            topic = LearningTopic.objects.create(name="Revision", subject=subject)
            Assessment.objects.create(term=term, subject=subject, topic=topic, title="Quiz", max_score=10,
                                      school_class=self.group)
        rows = self.client.get(url).json()["topics"]
        self.assertEqual([row["subject"] for row in rows], ["English"])
        assignment.delete()
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_operations(self):
        self.auth(self.staff.user)
        detail = f"/api/operations/students/{self.child.pk}/sensitive/"
        self.assertEqual(self.client.get(detail).status_code, 403)
        self.auth(User.objects.create_user(username="hr", role="HR"))
        self.assertEqual(self.client.get(detail).status_code, 403)
        leave = dict(staff_id=self.staff.pk, leave_type_id=LeaveType.objects.create(name="Annual").pk,
                     start_date=str(self.today), end_date=str(self.today))
        self.assertEqual(self.post("operations/leave/", **leave).status_code, 201)
        self.assertEqual(self.post("operations/leave/", **leave).status_code, 409)
        item = InventoryItem.objects.create(name="Test", sku="K", quantity=1)
        self.assertEqual(self.post("operations/inventory/transaction/", item_id=item.pk,
                                   quantity=2, transaction_type="OUT").status_code, 409)
        book = LibraryBook.objects.create(isbn="X", title="Example", author="Test", copies=2, available_copies=0)
        loan = LibraryLoan.objects.create(borrower=self.child.user, book=book, borrowed_at=timezone.now(),
                                          due_date=self.today)
        for _ in range(2):
            self.assertEqual(self.post(f"operations/library/{loan.pk}/return/").status_code, 200)
        book.refresh_from_db()
        self.assertEqual(book.available_copies, 1)
        for route in ("A", "B"):
            result = self.post(f"operations/transport/{self.child.pk}/",
                               route_id=TransportRoute.objects.create(name=route).pk)
            self.assertEqual(result.json()["route"], route)
        review = StaffPerformanceRecord.objects.create(staff=self.staff, period=self.today, rating=4)
        dashboard = self.client.get("/api/operations/").json()
        self.assertNotIn("transport", dashboard)
        workspace = self.client.get("/api/operations/?workspace=1").json()
        self.assertEqual(len(workspace["transport"]), 3)
        self.assertEqual(len(workspace["routes"]), 2)
        self.assertEqual(dashboard["performance"][0]["id"], review.pk)
        self.assertEqual(dashboard["library"][0]["status"], "RETURNED")
        self.assertEqual(dashboard["inventory"][0]["quantity"], 1)
        self.assertEqual(len(dashboard["leave"]), 1)

    def test_moderation_and_frozen_pdf(self):
        import sys
        from .academic_services import revision_html
        from .models import ReportCardRevision, AuditLog
        dates = dict(start_date=self.today, end_date=self.today + timedelta(days=90))
        term = Term.objects.create(session=AcademicSession.objects.create(name="Spring", **dates), number=1, **dates)
        topic = LearningTopic.objects.create(subject=self.subject, name="Writing")
        SubjectAssignment.objects.create(subject=self.subject, term=term, school_class=self.group, teacher=self.staff)
        self.auth(self.staff.user)
        note = self.post("academics/lesson-notes/", topic_id=topic.pk, class_id=self.group.pk,
                         term_id=term.pk, scheme_week=4, title="Writing", content="Outline")
        path = "academics/report-cards/publish/"
        def release(**options):
            return self.post(path, student_id=self.child.pk, term_id=term.pk, **options)
        self.assertEqual(release().status_code, 403)
        lead = User.objects.create_user(username="reviewer", role="PRINCIPAL", password="test")
        jwt = self.post("token/", username="reviewer", password="test", otp=fixture_code(lead)).json()["access"]
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + jwt
        args = dict(term=term, school_class=self.group, subject=self.subject, topic=topic, max_score=20)
        first = Assessment.objects.create(**args, title="CA", weight=25)
        second = Assessment.objects.create(**args, title="Exam", weight=75)
        self.assertEqual(release().status_code, 409)
        self.assertEqual(self.post(f"academics/lesson-notes/{note.json()['id']}/approve/").status_code, 200)
        Grade.objects.create(assessment=first, student=self.child, score=10)
        self.assertEqual(release().json()["missing_assessment_ids"], [second.pk])
        grade = Grade.objects.create(assessment=second, student=self.child, score=20)
        self.assertEqual(release(preview=True).json()["average"], "87.50")
        self.assertFalse(ReportCardRevision.objects.exists())
        reviewed = release(preview=True).json()["grades"]
        self.assertEqual(release(reviewed_grades=reviewed).status_code, 200)
        grade.score = 12
        grade.save()
        self.assertEqual(release().status_code, 409)
        self.assertEqual(release(reviewed_grades=reviewed, correction_reason="Stale").status_code, 409)
        original = revision_html(ReportCardRevision.objects.get())
        self.assertIn("20.00 / 20.00", original)
        self.assertNotIn("Position", original)
        self.assertEqual(release(include_rank=True, correction_reason="Recount").json()["overall_average"], "57.50")
        self.assertIn("Position among released reports 1", revision_html(ReportCardRevision.objects.first()))
        self.assertTrue(AuditLog.objects.filter(model_name="ReportCard", details__event="corrected").exists())
        url = f"/api/academics/report-cards/{self.child.pk}/{term.pk}/pdf/"
        self.auth(self.children[2].user)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.auth(self.parent.user)
        if sys.platform != "win32":
            self.assertTrue(self.client.get(url).content.startswith(b"%PDF"))
