"use strict";

/**
 * Posta's holiday greetings — which Zambian holidays get one, when it is
 * drafted, and what it says. Pure: no firebase, and `now` is always passed in
 * (tests: emailAgentCore.test.js and emailAgent.test.js).
 *
 * Each holiday gives two GROUP drafts (kind "holiday"), one to all teachers
 * and one to all learners, LEAD_DAYS before it. They wait in
 * /admin/email-drafts like an email an admin wrote to a group, are never sent
 * by Auto (NEVER_AUTO_KINDS in ./emailAgentCore.js), and can no longer be sent
 * once the holiday is over.
 *
 * The days are the public holidays in force since Statutory Instrument 173 of
 * 2026, which made 29 December the National Day of Prayer and Christian
 * Heritage and ended the 18 October holiday. Days that fall together share one
 * greeting (the Easter weekend; Heroes' and Unity Day). Dates are worked out
 * by rule, so no year has to be typed in.
 *
 * The greetings name the day itself and never say which weekday is off work:
 * the Monday after a Sunday holiday is for the government to announce.
 */

const LEAD_DAYS = 3;
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000; // UTC+2 all year
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const GROUPS = ["teachers", "learners"];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];

const utc = (year, month, day) => new Date(Date.UTC(year, month - 1, day));
const plusDays = (date, n) => new Date(date.getTime() + n * MS_PER_DAY);
const iso = (date) => date.toISOString().slice(0, 10);

/** The calendar day in Lusaka, "YYYY-MM-DD". */
function lusakaToday(now) {
  return iso(new Date(now.getTime() + LUSAKA_OFFSET_MS));
}

/** Easter Sunday in the Western calendar (the Meeus/Jones/Butcher rule). */
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return utc(year, Math.floor(n / 31), (n % 31) + 1);
}

/** The first Monday of a month. */
function firstMonday(year, month) {
  const first = utc(year, month, 1);
  return plusDays(first, (8 - first.getUTCDay()) % 7);
}

/** "Friday 1 January" */
function spoken(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

const fixed = (month, day) => (year) => [utc(year, month, day)];

// `days(year)` gives the day, or the first and last day when several days
// share one greeting. `write(when, last)` gets those days spelled out. The
// words must read well on every day from the draft to the holiday itself, so
// they give the date and never "tomorrow" or "this weekend".
const HOLIDAYS = [
  {
    key: "newyear",
    name: "New Year's Day",
    days: fixed(1, 1),
    subject: "Happy New Year from ZedExams",
    write: (when) => ({
      teachers: [
        `A new year begins on ${when}. Thank you for the work you do for your learners, in class and long after the bell.`,
        "We wish you and your family good health, rest and a happy New Year.",
      ],
      learners: [
        `A new year begins on ${when}. Well done for everything you have learned, the easy parts and the hard ones.`,
        "We wish you and your family a happy and healthy New Year.",
      ],
    }),
  },
  {
    key: "womensday",
    name: "International Women's Day",
    days: fixed(3, 8),
    subject: "Happy Women's Day from ZedExams",
    write: (when) => ({
      teachers: [
        `International Women's Day is on ${when}. To every woman who teaches: thank you for your care, your patience and the example you set.`,
        "We wish you, your colleagues and the women in your family a happy Women's Day.",
      ],
      learners: [
        `International Women's Day is on ${when}. It is a good day to say thank you to the women who help you learn: a mother, a grandmother, an aunt, a sister or a teacher.`,
        "We wish you and your family a happy Women's Day.",
      ],
    }),
  },
  {
    key: "youthday",
    name: "Youth Day",
    days: fixed(3, 12),
    subject: "Happy Youth Day from ZedExams",
    write: (when) => ({
      teachers: [
        `Youth Day is on ${when}. Young people find their way with the help of someone who believes in them, and very often that is a teacher.`,
        "Thank you for being that person. We wish you and your learners a happy Youth Day.",
      ],
      learners: [
        `Youth Day is on ${when}, and it is your day. Zambia needs your ideas, your questions and your kindness.`,
        "We wish you a happy and safe Youth Day with your family and friends.",
      ],
    }),
  },
  {
    key: "easter",
    name: "Easter",
    days: (year) => [plusDays(easterSunday(year), -2), plusDays(easterSunday(year), 1)],
    subject: "Happy Easter from ZedExams",
    write: (when, last) => ({
      teachers: [
        `The Easter holiday runs from Good Friday, ${when}, to Easter Monday, ${last}.`,
        "We wish you and your family a peaceful and happy Easter. If you are travelling, please travel safely.",
      ],
      learners: [
        `The Easter holiday runs from Good Friday, ${when}, to Easter Monday, ${last}.`,
        "We wish you and your family a peaceful and happy Easter. Rest well, and stay safe if you are travelling.",
      ],
    }),
  },
  {
    key: "kaundaday",
    name: "Kenneth Kaunda Day",
    days: fixed(4, 28),
    subject: "Remembering Dr Kenneth Kaunda",
    write: (when) => ({
      teachers: [
        `Kenneth Kaunda Day is on ${when}, the birthday of Zambia's first President. Before he led the country, Dr Kaunda was a teacher.`,
        "We remember him with thanks, and we thank you for carrying on that work. We wish you and your family a peaceful day.",
      ],
      learners: [
        `Kenneth Kaunda Day is on ${when}, the birthday of Zambia's first President. Before he led the country, Dr Kaunda was a teacher.`,
        "You could ask someone older at home what they remember about him. We wish you and your family a peaceful day.",
      ],
    }),
  },
  {
    key: "labourday",
    name: "Labour Day",
    days: fixed(5, 1),
    subject: "Happy Labour Day from ZedExams",
    write: (when) => ({
      teachers: [
        `Labour Day is on ${when}. Behind almost every worker there is a teacher, so this day is yours in a special way.`,
        "Thank you for your work. We wish you and your family a happy and restful Labour Day.",
      ],
      learners: [
        `Labour Day is on ${when}. It is a day to thank the people who work hard for us, at home, at school and in our communities.`,
        "We wish you and your family a happy Labour Day.",
      ],
    }),
  },
  {
    key: "africaday",
    name: "Africa Freedom Day",
    days: fixed(5, 25),
    subject: "Happy Africa Freedom Day from ZedExams",
    write: (when) => ({
      teachers: [
        `Africa Freedom Day is on ${when}. We join you in celebrating our continent, its freedom and its many languages and cultures.`,
        "Thank you for helping young Africans know their story. We wish you and your family a happy Africa Freedom Day.",
      ],
      learners: [
        `Africa Freedom Day is on ${when}. It is a day to be proud of our continent, its freedom and its many languages and cultures.`,
        "We wish you and your family a happy Africa Freedom Day.",
      ],
    }),
  },
  {
    key: "heroesunity",
    name: "Heroes' Day and Unity Day",
    days: (year) => [firstMonday(year, 7), plusDays(firstMonday(year, 7), 1)],
    subject: "Heroes' Day and Unity Day",
    write: (when, last) => ({
      teachers: [
        `Heroes' Day is on ${when} and Unity Day is on ${last}. We remember the men and women who gave their lives for Zambia's freedom, and we are thankful for the peace we share as one nation.`,
        "We wish you and your family a peaceful time together.",
      ],
      learners: [
        `Heroes' Day is on ${when} and Unity Day is on ${last}. We remember the men and women who gave their lives for Zambia's freedom, and we are thankful that we live together as one Zambia, one nation.`,
        "We wish you and your family a peaceful time together.",
      ],
    }),
  },
  {
    key: "farmersday",
    name: "Farmers' Day",
    days: (year) => [firstMonday(year, 8)],
    subject: "Happy Farmers' Day from ZedExams",
    write: (when) => ({
      teachers: [
        `Farmers' Day is on ${when}. We thank the farmers who feed our families and our schools, and the many teachers who keep a field or a garden of their own.`,
        "We wish you and your family a happy Farmers' Day.",
      ],
      learners: [
        `Farmers' Day is on ${when}. Somebody planted, weeded and harvested the food on your plate, so it is a good day to say thank you to a farmer.`,
        "We wish you and your family a happy Farmers' Day.",
      ],
    }),
  },
  {
    key: "independence",
    name: "Independence Day",
    days: fixed(10, 24),
    subject: "Happy Independence Day from ZedExams",
    write: (when) => ({
      teachers: [
        `Independence Day is on ${when}. Zambia became a free nation on 24 October 1964, and teachers have helped to build it in every classroom since.`,
        "Thank you for your part in that. We wish you and your family a happy Independence Day.",
      ],
      learners: [
        `Independence Day is on ${when}. Zambia became a free nation on 24 October 1964, and you are part of its future.`,
        "We wish you and your family a happy and safe Independence Day.",
      ],
    }),
  },
  {
    key: "christmas",
    name: "Christmas Day",
    days: fixed(12, 25),
    subject: "Merry Christmas from ZedExams",
    write: (when) => ({
      teachers: [
        `Christmas Day is on ${when}. Thank you for the care you have given your learners this year. We hope you find time to rest with the people you love.`,
        "We wish you and your family a merry and peaceful Christmas.",
      ],
      learners: [
        `Christmas Day is on ${when}. You have worked hard this year, so enjoy this time with the people you love.`,
        "We wish you and your family a merry and safe Christmas.",
      ],
    }),
  },
  {
    key: "prayerday",
    name: "National Day of Prayer and Christian Heritage",
    days: fixed(12, 29),
    subject: "National Day of Prayer and Christian Heritage",
    write: (when) => ({
      teachers: [
        `The National Day of Prayer and Christian Heritage is on ${when}. We join you in being thankful for peace in our country, and in hoping for the good of every school and family.`,
        "We wish you and your family a quiet and peaceful day.",
      ],
      learners: [
        `The National Day of Prayer and Christian Heritage is on ${when}. It is a quiet day to be thankful for our families, our teachers and the peace in our country.`,
        "We wish you and your family a peaceful day.",
      ],
    }),
  },
];

/** Every greeting of a year: {key, name, from, to, draftOn}, days as "YYYY-MM-DD". */
function holidaysIn(year) {
  return HOLIDAYS.map((h) => {
    const days = h.days(year);
    return {key: h.key, name: h.name, from: iso(days[0]), to: iso(days[days.length - 1]),
      draftOn: iso(plusDays(days[0], -LEAD_DAYS))};
  });
}

/**
 * The holidays whose greetings may be drafted today: from LEAD_DAYS before
 * the first day until the last day, so a run that was missed (Posta paused, a
 * failed read) is made up the next morning and never after the holiday.
 */
function holidaysDue(now) {
  const today = lusakaToday(now);
  const year = Number(today.slice(0, 4));
  return [...holidaysIn(year), ...holidaysIn(year + 1)].filter((h) => h.draftOn <= today && today <= h.to);
}

/** Is the holiday over? `to` is its last day; an unreadable one counts as over. */
function isHolidayOver(to, now) {
  return !/^\d{4}-\d{2}-\d{2}$/.test(String(to || "")) || lusakaToday(now) > to;
}

/** One draft per holiday, year and group, so no greeting is ever written twice. */
function holidayDraftId(holiday, group) {
  return `holiday_${holiday.key}_${holiday.from.slice(0, 4)}_${group}`;
}

/** The greeting for a group: {subject, text}. */
function buildHolidayDraft(holiday, group) {
  const h = HOLIDAYS.find((x) => x.key === holiday.key);
  if (!h || !GROUPS.includes(group)) throw new TypeError("no greeting for this holiday and group");
  const body = h.write(spoken(holiday.from), spoken(holiday.to))[group];
  return {
    subject: h.subject,
    text: [group === "teachers" ? "Dear teacher," : "Dear learner,", ...body, "The ZedExams team"].join("\n\n"),
  };
}

module.exports = {LEAD_DAYS, GROUPS, easterSunday, spoken, holidaysIn, holidaysDue, isHolidayOver,
  holidayDraftId, buildHolidayDraft};
