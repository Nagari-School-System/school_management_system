from django.contrib import admin

from .models import (
    AcademicSession, Announcement, Assessment, AttendanceConfig, AttendanceRecord, AuditLog, BackupRecord,
    DisciplinaryIncident, Enrollment, ExamCandidate, ExamPaper, Examination, FeeStructure,
    Grade, InventoryItem, Invoice, InvoiceItem, LeaveRequest, LeaveType, LibraryBook,
    LibraryLoan, MedicalRecord, Message, Notification, ParentProfile, ParentStudent,
    Payment, PayrollRecord, ReportCard, Room, SchoolClass, StaffProfile, StudentProfile,
    StaffAttendance, StockTransaction, Subject, SubjectAssignment, SystemSetting, Term,
    TeacherUnavailablePeriod, TimetableEntry, TimetablePeriod,
    TransportRoute, StudentTransport, Vehicle,
)


@admin.register(AcademicSession)
class AcademicSessionAdmin(admin.ModelAdmin):
    list_display = ("name", "start_date", "end_date", "is_active")
    list_filter = ("is_active",)


@admin.register(Term)
class TermAdmin(admin.ModelAdmin):
    list_display = ("name", "session", "start_date", "end_date")
    list_filter = ("number", "session")


@admin.register(SchoolClass)
class SchoolClassAdmin(admin.ModelAdmin):
    list_display = ("name", "arm", "level")
    search_fields = ("name", "arm", "level")


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ("code", "name")
    search_fields = ("code", "name")


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = ("admission_number", "user", "school_class")
    search_fields = ("admission_number", "user__username", "user__first_name", "user__last_name")
    list_filter = ("school_class",)


@admin.register(StaffProfile)
class StaffProfileAdmin(admin.ModelAdmin):
    list_display = ("staff_number", "user", "job_title", "department")
    search_fields = ("staff_number", "user__username", "user__first_name", "user__last_name")


@admin.register(TimetablePeriod)
class TimetablePeriodAdmin(admin.ModelAdmin):
    list_display = ("number", "label", "period_type", "start_time", "end_time")
    list_editable = ("label", "period_type", "start_time", "end_time")
    list_filter = ("period_type",)
    ordering = ("number",)


@admin.register(TeacherUnavailablePeriod)
class TeacherUnavailablePeriodAdmin(admin.ModelAdmin):
    list_display = ("teacher", "weekday", "period")
    list_filter = ("weekday", "period")
    search_fields = ("teacher__staff_number", "teacher__user__first_name", "teacher__user__last_name")


@admin.register(TimetableEntry)
class TimetableEntryAdmin(admin.ModelAdmin):
    list_display = ("term", "weekday", "period", "start_time", "end_time", "school_class", "subject", "teacher", "room")
    list_filter = ("term", "weekday", "school_class", "teacher", "room")
    search_fields = ("school_class__name", "subject__name", "teacher__staff_number", "room__name")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "actor", "action", "model_name", "object_id")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


# Keep every operational module manageable from the existing Django admin.
for _model in (
    Enrollment, AttendanceConfig, AttendanceRecord, StaffAttendance, SubjectAssignment, Assessment, Grade, ReportCard,
    Room, Examination, ExamPaper, ExamCandidate, FeeStructure, Invoice,
    InvoiceItem, ParentProfile, ParentStudent, Announcement, Message, LeaveType,
    LeaveRequest, PayrollRecord, Notification, LibraryBook, LibraryLoan, Vehicle,
    TransportRoute, StudentTransport, InventoryItem, StockTransaction, DisciplinaryIncident,
    MedicalRecord, BackupRecord, SystemSetting,
):
    admin.site.register(_model)


@admin.register(Payment)
class ReceiptAdmin(AuditLogAdmin):
    list_display = ("reference", "invoice", "amount", "paid_at")
