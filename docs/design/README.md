# Portal design

The [editable Figma file](https://www.figma.com/design/6CVbnVOW0CplFWrWembn4L) contains the student dashboard and sign-in designs. It uses Nagari's forest green and gold with pale green page surfaces, white elevated cards, and restrained highlights. Manrope is used for headings and DM Sans for body text.

The dashboard gives the day's timetable the largest card. The current term, upcoming exam, fee balance, notices, and attendance sit beside or below it. The sign-in page pairs a dark brand panel with a focused, light form card. The responsive implementation keeps the same hierarchy on smaller screens.

The corresponding code is in `frontend/src/visual-refresh.css`, `frontend/src/features/auth/`, and `frontend/src/features/dashboard/`. The access page keeps the same type and colours and explains how school-managed accounts are issued.
