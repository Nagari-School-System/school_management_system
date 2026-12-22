from django.test import TestCase
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.models import User
from accounts.test_helpers import fixture_code
from .models import AcademicSession, Enrollment, ParentProfile, SchoolClass, StudentProfile, Term


class AdmissionTests(TestCase):
    def setUp(self):
        self.learner = User.objects.create_user(username="learner")
        self.guardian = ParentProfile.objects.create(user=User.objects.create_user(username="family", role="PARENT"))
        lead = User.objects.create_user(username="lead", role="PRINCIPAL", password="example")
        token = self.client.post("/api/token/", dict(username="lead", password="example", otp=fixture_code(lead)))
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token.json()["access"]
        self.url = "/api/admissions/"
        dates = dict(start="2026-01-01", end="2026-03-31")
        self.post("setup", kind="session", name="year", **dates)
        self.session = AcademicSession.objects.get()
        self.post("setup", kind="term", number=1, session=self.session.pk, **dates)
        self.post("setup", kind="class", name="Grade", code="A")
        self.post("setup", kind="subject", name="Science", code="SCI")
        self.group = SchoolClass.objects.get()
        self.term = Term.objects.get()
        self.header = "admission,student,guardian,session,term,class"
        self.row = f"A,learner,family,{self.session.pk},{self.term.pk},{self.group.pk}"

    def post(self, action, **kwargs):
        return self.client.post(self.url, dict(action=action, **kwargs), content_type="application/json")

    def test_row_errors(self):
        errors = self.post("preview", csv="\n".join([self.header, self.row, self.row])).json()["errors"]
        self.assertIn("Row 3", errors[0])
        errors = self.post("preview", csv=self.header+"\nA,learner,family,999,1,1").json()["errors"]
        self.assertIn("Row 2", errors[0])
        self.assertFalse(StudentProfile.objects.exists())

    def test_approval_retry_transfer_and_archive(self):
        csv = self.header+"\n"+self.row
        proof = self.post("preview", csv=csv).json()["proof"]
        self.assertFalse(Enrollment.objects.exists())
        for _ in range(2):
            self.assertEqual(self.post("approve", csv=csv, proof=proof).status_code, 200)
        self.assertEqual(Enrollment.objects.count(), 1)
        student = self.guardian.students.get()
        group = SchoolClass.objects.create(name="Grade", arm="B")
        result = self.post("transfer", student=student.pk, session=self.session.pk, term=self.term.pk, group=group.pk)
        self.assertEqual(result.status_code, 200)
        history = self.client.get(self.url).json()["students"][0]["history"]
        self.assertIn("Prior class · " + str(self.group), history)
        old_token = RefreshToken.for_user(self.learner).access_token
        self.assertEqual(self.post("archive", student=student.pk).status_code, 200)
        self.assertFalse(self.guardian.students.exists())
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {old_token}"
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)
