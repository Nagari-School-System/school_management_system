# Portal design

The [Nagari Student Portal design in Google Stitch](https://stitch.google.com/projects/7950032757698123500) is the visual reference for the student overview, records, schedule, fees, announcements, sign in, and mobile screens. The earlier [Figma exploration](https://www.figma.com/design/6CVbnVOW0CplFWrWembn4L) remains available for history.

The interface follows a school journal: a compact masthead, horizontal navigation, clear tables and ruled sections. The timetable leads the overview; fee balance, attendance, examinations and notices are supporting information. Financial pages show school records and do not offer payment actions.

The palette uses deep forest `#0B3528`, leaf green `#19704D`, muted brass `#C7A351`, warm ivory `#F7F6F0`, paper `#FCFBF7`, ink `#181D19` and line `#D4D1C5`. Crimson Pro is used for editorial headings, PT Sans for interface text, and Spline Sans Mono for times. Corners stay close to square, with thin rules and minimal shadows.

`frontend/src/journal.css` contains the implementation. Student pages get the journal shell; the staff workspace keeps its existing navigation. The public sign in and access screens share the new typography and colour system. Data remains supplied by the live API.
