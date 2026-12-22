from django.contrib import admin
from .models import Collector


@admin.register(Collector)
class CollectorAdmin(admin.ModelAdmin):
    list_display = ("id", "student", "label", "active")
    search_fields = ("student__admission_number",)
