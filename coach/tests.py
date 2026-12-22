from datetime import date
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from school.models import (AcademicSession, LearningTopic, LessonNote, ParentProfile, ParentStudent,
    PracticeAttempt, PracticeQuestion, PracticeResponse, PracticeSet, SchoolClass, StaffProfile,
    StudentProfile, Subject, SubjectAssignment, Term)
from .models import Permission


@override_settings(COACH_PILOT=True)
class CoachTests(TestCase):
    def setUp(self):
        group = SchoolClass.objects.create(name="G")
        learner = StudentProfile.objects.create(user=User.objects.create_user(username="learner"),
                                               admission_number="L1", school_class=group)
        parent = ParentProfile.objects.create(user=User.objects.create_user(username="guardian", role="PARENT"))
        self.grant = Permission.objects.create(link=ParentStudent.objects.create(parent=parent, student=learner),
            approved_class=group, eligible=True, consent=True, remaining=2, expires=date(2099, 1, 1))
        subject = Subject.objects.create(name="Math", code="M")
        teacher = StaffProfile.objects.create(user=User.objects.create_user(username="teacher", role="TEACHER"),
                                              staff_number="S")
        topic = LearningTopic.objects.create(subject=subject, name="Addition")
        dates = dict(start_date=date(2026, 1, 1), end_date=date(2026, 12, 1))
        term = Term.objects.create(session=AcademicSession.objects.create(name="Year", **dates), number=1, **dates)
        SubjectAssignment.objects.create(teacher=teacher, subject=subject, school_class=group, term=term)
        self.note = LessonNote.objects.create(topic=topic, term=term, author=teacher, school_class=group,
            content="Count forwards. private@example.com", title="Add", status="APPROVED")
        self.bank = PracticeSet.objects.create(title="Numbers", topic=topic, subject=subject,
            rights_confirmed=True, status="APPROVED")
        question = PracticeQuestion.objects.create(practice_set=self.bank, licensed=True, prompt="2+2",
            answer_key={"answer": "4"}, explanation="Two pairs make four.")
        attempt = PracticeAttempt.objects.create(practice_set=self.bank, student=learner)
        PracticeResponse.objects.create(attempt=attempt, question=question, answer={"answer": "3"})
        self.review = f"/api/coach/review/{question.pk}/{self.note.pk}/"
        self.path = f"/api/coach/{attempt.pk}/{question.pk}/"
        self.teacher = {"HTTP_AUTHORIZATION": f"Bearer {RefreshToken.for_user(teacher.user).access_token}"}
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {RefreshToken.for_user(learner.user).access_token}"

    def ask(self, stage="hint"):
        return self.client.post(self.path + stage + "/")

    def approve(self):
        data = self.client.post(self.review, {}, content_type="application/json", **self.teacher).json()
        self.assertNotIn("private@", data["hint"])
        self.assertTrue(self.client.post(self.review, dict(data, approve=True),
                        content_type="application/json", **self.teacher).json()["approved"])

    def test_review_order_and_quota(self):
        self.assertEqual(self.ask().status_code, 403)
        self.approve()
        self.assertEqual(self.ask("explain").status_code, 403)
        self.assertEqual(self.ask().status_code, 200)
        self.assertEqual(self.ask("explain").status_code, 200)
        self.assertEqual(self.ask().status_code, 403)

    def test_withdrawal_and_exam(self):
        self.approve()
        self.grant.consent = False
        self.grant.save()
        self.assertEqual(self.ask().status_code, 403)
        self.grant.consent = True
        self.grant.save()
        self.bank.kind = "MOCK"
        self.bank.save()
        self.assertEqual(self.ask().status_code, 403)

    def test_unsupported_content_unsafe_output_and_outage(self):
        self.approve()
        with patch("coach.views.local_provider", return_value="unreviewed output"):
            self.assertEqual(self.ask().status_code, 403)
        with patch("coach.views.local_provider", side_effect=TimeoutError):
            self.assertEqual(self.ask().status_code, 503)
        self.note.status = "DRAFT"
        self.note.save()
        self.assertEqual(self.ask().status_code, 403)
        self.grant.refresh_from_db()
        self.assertEqual(self.grant.remaining, 2)
        self.assertEqual(self.client.get("/api/practice/sets/").status_code, 200)
