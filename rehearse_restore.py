"""Disposable staging rehearsal. Never reads or restores the configured school database."""
import os
import secrets
import sqlite3
import tempfile
from pathlib import Path
from time import perf_counter

from cryptography.fernet import Fernet

os.environ.update(DJANGO_SETTINGS_MODULE="core.settings", DATABASE_URL="", DB_ENGINE="django.db.backends.sqlite3",
                  PYTHON_DOTENV_DISABLED="1", SECRET_KEY=secrets.token_urlsafe(48), ALLOWED_HOSTS="testserver",
                  COACH_PILOT="0", GATE_RELEASE_ENABLED="0", TWILIO_ACCOUNT_SID="", SENDGRID_API_KEY="")


def report(path):
    with sqlite3.connect(path) as db:
        tables = sorted(name for name, in db.execute("SELECT name FROM sqlite_master WHERE type='table'"))
        counts = {name: db.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0] for name in tables}
        grades = db.execute("SELECT assessment_id, sum(score) FROM school_grade GROUP BY assessment_id").fetchall()
        fees = db.execute("""SELECT i.id, i.total, sum(p.amount) FROM school_invoice i
            LEFT JOIN school_payment p ON p.invoice_id=i.id
            LEFT JOIN fees_adjustment a ON a.reversal_of_id=p.id WHERE a.id IS NULL GROUP BY i.id""").fetchall()
        assert grades and fees and db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
    db.close()
    return counts, grades, fees


def run(folder):
    source = folder / "synthetic.sqlite3"
    target = folder / "restored.sqlite3"
    os.environ["DB_NAME"] = str(source)
    import django
    django.setup()
    from django.core.management import call_command
    from django.db import connection
    from django.test import Client
    from accounts.models import User
    from accounts.test_helpers import fixture_code
    from school.models import ParentStudent, ParentProfile, StudentProfile, SchoolClass

    if connection.vendor != "sqlite" or Path(connection.settings_dict["NAME"]) != source:
        raise RuntimeError("Expected disposable SQLite staging database")
    call_command("migrate", interactive=False, verbosity=0)
    password = secrets.token_urlsafe(20)
    learner = User.objects.create_user(username="test.student", password=password)
    profile = StudentProfile.objects.create(user=learner, admission_number="TEST-A",
                                             school_class=SchoolClass.objects.create(name="Synthetic"))
    roles = {"STUDENT": learner}
    for role in ("SUPER_ADMIN", "PRINCIPAL", "HR", "PARENT", "ACCOUNTANT", "TEACHER"):
        roles[role] = User.objects.create_user(username=role.lower(), role=role, password=password)
    ParentStudent.objects.create(parent=ParentProfile.objects.create(user=roles["PARENT"]), student=profile)
    call_command("seed_sample_school", verbosity=0)
    roles["TEACHER"] = User.objects.get(username="sample.teacher")
    roles["TEACHER"].set_password(password)
    roles["TEACHER"].save()
    routes = {
        "SUPER_ADMIN": ("terms/", "classes/"),
        "PRINCIPAL": ("attendance/review/", "finance/invoices/"),
        "ACCOUNTANT": ("finance/arrears/", "finance/invoices/"),
        "TEACHER": ("attendance/review/", "academics/assessments/"),
        "PARENT": ("family/portal/", "finance/invoices/"),
        "HR": ("operations/", "announcements/"),
        "STUDENT": (f"students/{profile.pk}/portal/", "practice/sets/"),
    }
    from django.contrib.auth.hashers import make_password
    recovery = {}
    for role in ("SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"):
        recovery[role] = "R-" + secrets.token_urlsafe(20)
        roles[role].recovery_hash = make_password(recovery[role])
        roles[role].save()
    def walkthrough(restored=False):
        for role, paths in routes.items():
            client = Client()
            user = roles[role]
            code = recovery.get(role, "") if restored else (fixture_code(user) if role in recovery else "")
            token = client.post("/api/token/", {"username": user.username, "password": password, "otp": code})
            assert token.status_code == 200, role
            for path in paths:
                response = client.get("/api/" + path, HTTP_AUTHORIZATION="Bearer " + token.json()["access"])
                assert response.status_code == 200, (role, path, response.status_code)
        connection.close()
    walkthrough()
    before = report(source)
    cipher = Fernet(Fernet.generate_key())
    archive = folder / "snapshot.enc"
    archive.write_bytes(cipher.encrypt(source.read_bytes()))
    start = perf_counter()
    target.write_bytes(cipher.decrypt(archive.read_bytes()))
    after = report(target)
    assert before == after
    elapsed = perf_counter() - start
    connection.settings_dict["NAME"] = str(target)
    walkthrough(restored=True)
    print(f"Verified {len(after[0])} table counts, {len(after[1])} grade groups, {len(after[2])} fee rows.")
    print(f"Restore and data checks {elapsed:.3f}s. Including seven role checks {perf_counter()-start:.3f}s.")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Rehearsal requires assertions")
    with tempfile.TemporaryDirectory() as temp:
        try:
            run(Path(temp))
        finally:
            from django.db import connections
            connections.close_all()
