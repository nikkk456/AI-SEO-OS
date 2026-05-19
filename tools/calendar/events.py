"""
Calendar tool for LLM use.

Returns upcoming public holidays and marketing/seasonal events for a given month.
No API key required — public holidays via the `holidays` package (offline),
marketing events from a hardcoded SEO-relevant calendar.
"""

from dataclasses import dataclass
from datetime import date, timedelta

import holidays as holidays_lib

from core.logging import get_logger

logger = get_logger(__name__)


# ---------------------------------------------------------------------------
# Marketing & seasonal events relevant to SEO content planning
# Format: (month, day) -> event name
# Day=0 means "the whole month matters" (awareness months, seasons, etc.)
# ---------------------------------------------------------------------------
_MARKETING_EVENTS: dict[tuple[int, int], str] = {
    # January
    (1, 1): "New Year's Day",
    (1, 0): "New Year — New Beginnings content season",

    # February
    (2, 14): "Valentine's Day",
    (2, 0): "Black History Month (US)",

    # March
    (3, 8): "International Women's Day",
    (3, 17): "St. Patrick's Day",
    (3, 0): "Women's History Month (US)",

    # April
    (4, 1): "April Fools' Day",
    (4, 22): "Earth Day",
    (4, 0): "Spring content season begins",

    # May
    (5, 1): "International Workers' Day / May Day",
    (5, 4): "Star Wars Day",
    (5, 0): "Asian Pacific American Heritage Month (US)",

    # June
    (6, 5): "World Environment Day",
    (6, 19): "Juneteenth (US)",
    (6, 21): "International Day of Yoga / Summer Solstice",
    (6, 0): "Pride Month",

    # July
    (7, 4): "Independence Day (US)",
    (7, 11): "World Population Day",
    (7, 0): "Summer sale season",

    # August
    (8, 12): "International Youth Day",
    (8, 0): "Back-to-School season",

    # September
    (9, 0): "Back-to-School wrap-up / Fall content season",

    # October
    (10, 31): "Halloween",
    (10, 10): "World Mental Health Day",
    (10, 0): "Breast Cancer Awareness Month / Cybersecurity Awareness Month",

    # November
    (11, 11): "Veterans Day (US) / Singles' Day (11.11)",
    (11, 0): "Black Friday / Cyber Monday season",  # last week

    # December
    (12, 25): "Christmas Day",
    (12, 26): "Boxing Day",
    (12, 31): "New Year's Eve",
    (12, 0): "Holiday shopping season / Year-in-review content season",
}

# Black Friday / Cyber Monday are dynamic (4th Thursday of November + following days)
def _black_friday(year: int) -> date:
    """Return the date of Black Friday for a given year."""
    nov1 = date(year, 11, 1)
    # 4th Thursday
    first_thursday = nov1 + timedelta(days=(3 - nov1.weekday()) % 7)
    return first_thursday + timedelta(weeks=3) + timedelta(days=1)  # Friday after 4th Thursday


# ---------------------------------------------------------------------------
# Data types
# ---------------------------------------------------------------------------

@dataclass
class CalendarEvent:
    name: str
    date: date
    event_type: str          # "holiday" | "marketing" | "awareness"
    country: str | None = None
    description: str | None = None


@dataclass
class MonthlyCalendar:
    year: int
    month: int
    events: list[CalendarEvent]

    @property
    def month_name(self) -> str:
        return date(self.year, self.month, 1).strftime("%B %Y")


# ---------------------------------------------------------------------------
# Tool class
# ---------------------------------------------------------------------------

class CalendarTool:
    """
    Free calendar tool — no API key required.

    Combines:
    - Public/national holidays via the `holidays` Python package (100+ countries, offline)
    - SEO-relevant marketing & seasonal events from a built-in calendar

    Designed for LLM tool calling: use SCHEMA to pass to OpenAI tool_choice,
    use format_for_llm() to inject results into a prompt.
    """

    SCHEMA = {
        "type": "function",
        "function": {
            "name": "get_calendar_events",
            "description": (
                "Get upcoming public holidays and marketing/seasonal events for a given month and year. "
                "Useful for SEO content planning — find what events, holidays, or awareness campaigns "
                "are coming up so content can be timed accordingly."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "year": {
                        "type": "integer",
                        "description": "The year (e.g. 2026).",
                    },
                    "month": {
                        "type": "integer",
                        "description": "The month as a number (1=January, 12=December).",
                    },
                    "country": {
                        "type": "string",
                        "description": (
                            "ISO 3166-1 alpha-2 country code for public holidays "
                            "(e.g. 'US', 'GB', 'IN', 'DE'). Defaults to 'US'."
                        ),
                    },
                },
                "required": ["year", "month"],
            },
        },
    }

    def get_events(
        self,
        year: int,
        month: int,
        country: str = "US",
    ) -> MonthlyCalendar:
        """
        Return all events (public holidays + marketing events) for the given month.

        Args:
            year:    Year (e.g. 2026).
            month:   Month number (1–12).
            country: ISO country code for public holidays (default: 'US').

        Returns:
            MonthlyCalendar with a sorted list of CalendarEvent objects.
        """
        logger.info("calendar_get_events", year=year, month=month, country=country)
        events: list[CalendarEvent] = []

        # --- Public holidays ---
        try:
            country_holidays = holidays_lib.country_holidays(country, years=year)
            for holiday_date, name in country_holidays.items():
                if holiday_date.month == month:
                    events.append(CalendarEvent(
                        name=name,
                        date=holiday_date,
                        event_type="holiday",
                        country=country,
                    ))
        except Exception:
            logger.warning("calendar_holidays_unavailable", country=country, year=year)

        # --- Marketing / seasonal events ---
        # Month-wide awareness events (day=0)
        awareness = _MARKETING_EVENTS.get((month, 0))
        if awareness:
            events.append(CalendarEvent(
                name=awareness,
                date=date(year, month, 1),
                event_type="awareness",
                description="Runs the entire month.",
            ))

        # Specific-day events
        for (ev_month, ev_day), ev_name in _MARKETING_EVENTS.items():
            if ev_month == month and ev_day != 0:
                events.append(CalendarEvent(
                    name=ev_name,
                    date=date(year, month, ev_day),
                    event_type="marketing",
                ))

        # Dynamic: Black Friday + Cyber Monday
        if month == 11:
            bf = _black_friday(year)
            events.append(CalendarEvent(
                name="Black Friday",
                date=bf,
                event_type="marketing",
                description="Biggest shopping day of the year — high commercial intent.",
            ))
            events.append(CalendarEvent(
                name="Cyber Monday",
                date=bf + timedelta(days=3),
                event_type="marketing",
                description="Online sales peak — high ecommerce intent.",
            ))

        events.sort(key=lambda e: e.date)
        return MonthlyCalendar(year=year, month=month, events=events)

    def get_upcoming_events(
        self,
        days_ahead: int = 30,
        country: str = "US",
    ) -> list[CalendarEvent]:
        """
        Return all events in the next N days from today.

        Useful for a 'what's coming up soon?' query without specifying a month.
        """
        today = date.today()
        end = today + timedelta(days=days_ahead)

        all_events: list[CalendarEvent] = []
        # Collect events across potentially two different months
        months_to_check: set[tuple[int, int]] = set()
        current = today
        while current <= end:
            months_to_check.add((current.year, current.month))
            current = (current.replace(day=28) + timedelta(days=4)).replace(day=1)

        for yr, mo in months_to_check:
            calendar = self.get_events(yr, mo, country)
            for ev in calendar.events:
                if today <= ev.date <= end:
                    all_events.append(ev)

        all_events.sort(key=lambda e: e.date)
        return all_events

    def format_for_llm(self, calendar: MonthlyCalendar) -> str:
        """
        Format a MonthlyCalendar into a clean string ready to inject into an LLM prompt.
        """
        if not calendar.events:
            return f"No notable events found for {calendar.month_name}."

        lines = [f"Events and holidays for {calendar.month_name}:\n"]

        for ev in calendar.events:
            tag = f"[{ev.event_type.upper()}]"
            date_str = ev.date.strftime("%B %d")
            line = f"  {date_str} — {ev.name} {tag}"
            if ev.description:
                line += f"\n    Note: {ev.description}"
            lines.append(line)

        return "\n".join(lines)

    def format_upcoming_for_llm(self, events: list[CalendarEvent], days_ahead: int = 30) -> str:
        """Format upcoming events list for LLM injection."""
        if not events:
            return f"No notable events in the next {days_ahead} days."

        lines = [f"Upcoming events in the next {days_ahead} days:\n"]
        for ev in events:
            tag = f"[{ev.event_type.upper()}]"
            date_str = ev.date.strftime("%B %d, %Y")
            line = f"  {date_str} — {ev.name} {tag}"
            if ev.description:
                line += f"\n    Note: {ev.description}"
            lines.append(line)

        return "\n".join(lines)