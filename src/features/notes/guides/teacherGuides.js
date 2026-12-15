/**
 * Teacher's Guides, keyed by the seedKey of the learner note they go with.
 *
 * A guide is teacher-only reading that sits beside a published learner note
 * on /teacher/notes-guides: a plan for each period (what to say, questions
 * with answers, an activity with its answers, an exit question), background
 * facts, Zambian examples, common mix-ups and every answer to the note's
 * checks and practice quiz.
 *
 * The shape is checked by guideCore.validateGuide (guideCore.spec.js runs it
 * over every entry here). Content is written in our own words; facts follow
 * the learner note the guide is keyed to, so the two never disagree.
 *
 * A note with no entry here shows "Guide coming" on the teacher page.
 */

import sci_a from './data/sci_a.js'
import sci_b from './data/sci_b.js'
import soc_a from './data/soc_a.js'
import soc_b from './data/soc_b.js'
import soc_c from './data/soc_c.js'
import eng_a from './data/eng_a.js'
import eng_b from './data/eng_b.js'
import eng_c from './data/eng_c.js'
import math from './data/math.js'

const WRITTEN_GUIDES = {
  g7sci_ss_1_1: {
  "noteKey": "g7sci_ss_1_1",
  "title": "1.1 What is Democracy?",
  "grade": "7",
  "subject": "Social Studies",
  "term": 1,
  "topic": "Topic 1 Governance",
  "minutesPerPeriod": 40,
  "outcomes": [
    "Say what democracy means and how citizens take part.",
    "Tell direct democracy from indirect democracy, with an example of each.",
    "Name the six characteristics of democracy and who can vote in Zambia.",
    "Explain rights and responsibilities, and say where a child can get help."
  ],
  "bigIdeas": [
    "Power belongs to the people, who choose their leaders and can change them peacefully.",
    "Every right comes with a responsibility.",
    "Every child has the right to be safe and to learn."
  ],
  "keyWords": [
    "democracy",
    "citizen",
    "direct",
    "indirect",
    "constituency",
    "accountable",
    "opposition",
    "human rights",
    "discrimination",
    "child labour"
  ],
  "needs": [
    "Slips of paper and a box for the class vote",
    "D and I cards (Period 1)",
    "Chore and child labour cards (Period 3)",
    "The learner note on a projector or phone, if you have one"
  ],
  "periods": [
    {
      "label": "Period 1",
      "title": "Rule by the people",
      "background": [
        "The word democracy comes from two Greek words: demos, the people, and kratos, power or rule. So it means power belongs to the people.",
        "In a democracy, leaders get their power from the people through elections. If the people are unhappy, they can change their leaders peacefully at the next election.",
        "Direct democracy works in small groups, like a village meeting, a club or a class. Everyone affected takes part in the decision.",
        "Indirect (representative) democracy is used for big groups. Zambians elect a president, MPs, mayors or council chairpersons and councillors, who make most decisions for them.",
        "A referendum, where every voter answers yes or no on one question, is a form of direct democracy inside a representative country.",
        "Citizens take part between elections too: following the news, discussing issues, meeting their councillor or MP, paying taxes that pay for schools and clinics, and standing for office."
      ],
      "say": [
        "Today we are going to find out who should make decisions in a country, and why.",
        "When all of you voted, you decided for yourselves. That is like direct democracy.",
        "When three people decided for you, you had to trust them. In a country we choose people to decide for us, and we can change them at the next election."
      ],
      "steps": [
        {
          "when": "Start",
          "mins": "5 min",
          "what": "Ask who should decide what the class does on Friday afternoon. First let everyone vote by show of hands. Then let three learners decide for everyone. Ask which way felt fairer, and why."
        },
        {
          "when": "Teach",
          "mins": "15 min",
          "what": "Democracy means rule by the people. Go through the ways citizens take part: voting, finding out, discussing, attending meetings, paying taxes and standing for office. Then compare direct and indirect democracy with the table in the note. Zambia is mainly indirect, because millions of people cannot all meet to make each law."
        },
        {
          "when": "Do",
          "mins": "15 min",
          "what": "Direct or indirect? Read each situation below. Groups hold up a D card or an I card."
        },
        {
          "when": "Check",
          "mins": "5 min",
          "what": "Exit question, answered on a scrap of paper or out loud."
        }
      ],
      "ask": [
        {
          "q": "What does \"rule by the people\" mean?",
          "a": "The people choose their leaders and take part in decisions."
        },
        {
          "q": "Why can’t all Zambians meet to make every law?",
          "a": "There are too many people, living too far apart, and it would take too long."
        },
        {
          "q": "Who are some of the people we elect in Zambia?",
          "a": "The president, MPs, mayors or council chairpersons, and councillors."
        },
        {
          "q": "How can someone too young to vote still take part?",
          "a": "By discussing issues, following the news, voting in school elections and going to meetings."
        }
      ],
      "activity": {
        "title": "Direct or indirect?",
        "rows": [
          {
            "q": "All the adults in a village meet and decide where to dig a new borehole.",
            "a": "Direct"
          },
          {
            "q": "Voters in a constituency choose an MP to make laws for them.",
            "a": "Indirect"
          },
          {
            "q": "The class elects a monitor who speaks for them at a staff meeting.",
            "a": "Indirect"
          },
          {
            "q": "Every pupil votes by show of hands on the colour of the sports day T-shirts.",
            "a": "Direct"
          },
          {
            "q": "People in a ward elect a councillor, who decides on market fees.",
            "a": "Indirect"
          },
          {
            "q": "Every registered voter answers yes or no on a change to the law.",
            "a": "Direct"
          }
        ]
      },
      "exit": {
        "q": "Name one way a learner your age can take part in democracy.",
        "a": "Any one: voting in a class or school election, discussing issues, finding out about issues on radio or TV, or going to a school or community meeting."
      },
      "reteach": "Go back to the Friday vote from the start. Everyone voting was direct. Three learners deciding for all was like indirect.",
      "help": "Give pairs the two pictures from the note and ask which one shows people deciding for themselves.",
      "stretch": "Why can’t Zambia use direct democracy for every law? (There are too many people to meet, and it would take too long.)"
    },
    {
      "label": "Period 2",
      "title": "Elections and leaders",
      "background": [
        "Rule of law: the law applies to everyone, leaders included, and courts settle disputes fairly. Freedom: people can speak, meet, join groups and follow any religion without fear, within the law.",
        "Free and fair elections: held on time, with a secret ballot, no bribes or threats, and an honest count. Individual rights: each person’s rights are protected, even if they disagree with the leaders.",
        "Cooperation and compromise: people with different views work together and each gives a little to reach agreement. Majority rule and minority rights: more than half decides, but the smaller group keeps all its rights.",
        "To vote you must be 18 or older, a Zambian citizen with a green NRC, and registered on the voters’ roll. The Electoral Commission of Zambia registers voters and runs elections.",
        "General elections happen every five years. On the same day voters choose the president, their MP, their mayor or council chairperson and their councillor.",
        "Since the 2026 election, Parliament has 226 MPs elected in constituencies, plus 40 seats for women, youth and people with disabilities. The party with the most support forms the government. The others are the opposition, who question the government and offer other ideas."
      ],
      "say": [
        "An election is not only about voting. It is about voting freely, in secret, and counting the votes honestly.",
        "Losing an election does not mean losing your rights. The losing side can still speak, and try again next time.",
        "Leaders must explain what they do with our money and our trust. We call that being accountable."
      ],
      "steps": [
        {
          "when": "Start",
          "mins": "5 min",
          "what": "Three quick questions from Period 1 (Quick check 1 to 3 in the note)."
        },
        {
          "when": "Teach",
          "mins": "15 min",
          "what": "The six characteristics of democracy, one line each. Then who can vote in Zambia, and the four steps of an election: register, campaign, vote, count. End with MPs, constituencies, parties and the opposition."
        },
        {
          "when": "Do",
          "mins": "15 min",
          "what": "Hold a class captain election. Two or three candidates speak for one minute each. Everyone votes in secret on slips of paper. Two learners count the votes in front of the class."
        },
        {
          "when": "Check",
          "mins": "5 min",
          "what": "Exit question."
        }
      ],
      "ask": [
        {
          "q": "Why are votes counted in front of people?",
          "a": "So everyone can trust the result, and cheating is harder."
        },
        {
          "q": "What is a constituency?",
          "a": "An area whose voters elect one MP."
        },
        {
          "q": "What does the opposition do?",
          "a": "It questions the government and offers other ideas."
        },
        {
          "q": "What could happen if leaders were above the law?",
          "a": "They could do what they liked and treat people unfairly, and nobody could stop them."
        }
      ],
      "activity": {
        "title": "After the vote, which characteristic did each moment show?",
        "rows": [
          {
            "q": "Votes were cast in secret and counted in front of everyone.",
            "a": "Free and fair elections"
          },
          {
            "q": "Candidates said what they would do, and nobody stopped them.",
            "a": "Freedom"
          },
          {
            "q": "The winner leads, and the losing side can still speak up.",
            "a": "Majority rule, minority rights"
          },
          {
            "q": "The class agrees to work with the new captain.",
            "a": "Cooperation and compromise"
          },
          {
            "q": "The class rules apply to the captain too.",
            "a": "Rule of law"
          }
        ]
      },
      "exit": {
        "q": "What three things must you be to vote in Zambia?",
        "a": "18 or older; a Zambian citizen with a green NRC; registered on the voters’ roll."
      },
      "reteach": "Write the six names on the board first, then match one moment from the class election to each.",
      "help": "Matching cards: each characteristic on one card and its meaning on another.",
      "stretch": "Why does a secret vote matter? (Nobody can force you, or punish you for how you voted.)"
    },
    {
      "label": "Period 3",
      "title": "Rights, fairness and keeping children safe",
      "background": [
        "Human rights are the basic freedoms every person has, whoever they are. The United Nations agreed the Universal Declaration of Human Rights on 10 December 1948, after the Second World War. Zambia’s constitution protects these rights in its Bill of Rights.",
        "Every right comes with a responsibility. The right to learn comes with coming to school and doing the work. The right to speak comes with letting others speak.",
        "Discrimination is treating someone unfairly because of who they are, such as their sex, tribe, religion or disability. For women and girls it can show in who makes decisions at home, who gets jobs and fair pay, and who goes to school.",
        "Zambia has written law (statutory law, made by Parliament) and customary law (community rules kept for a long time). When they disagree, the written law wins. No one under 18 may marry, and this includes customary marriage.",
        "Child abuse is anything that harms a child’s body, feelings, health or safety: neglect, beating, sexual abuse, child labour, trafficking and early marriage. A child can get help from a trusted adult, ChildLine Zambia on 116 (free) or the Victim Support Unit at a police station.",
        "Child labour is work that harms a child or keeps them from school. Poverty is the main cause. Light chores after school are not child labour."
      ],
      "say": [
        "Every one of you has rights, and every one of you has the right to be safe.",
        "If anyone ever hurts you, it is not your fault, and it is not a secret you have to keep. You can tell me, another adult you trust, or call 116 for free.",
        "Helping at home is good. Work that hurts you or stops you coming to school is not okay."
      ],
      "steps": [
        {
          "when": "Start",
          "mins": "5 min",
          "what": "Right or responsibility? Call out pairs: the right to speak, and letting others speak; the right to learn, and coming to school on time."
        },
        {
          "when": "Teach",
          "mins": "15 min",
          "what": "Human rights belong to everyone (the UN agreed them in 1948), and each comes with a responsibility. Then unfair treatment of women and girls, written law against customary law, the marriage age of 18, child abuse and child labour. Read \"Teach this part with care\" first."
        },
        {
          "when": "Do",
          "mins": "15 min",
          "what": "Chore or child labour? Groups sort the cards, then each group explains one choice."
        },
        {
          "when": "Check",
          "mins": "5 min",
          "what": "Exit question."
        }
      ],
      "ask": [
        {
          "q": "Name one right and the responsibility that goes with it.",
          "a": "For example: the right to learn, and coming to school and doing homework."
        },
        {
          "q": "What is discrimination? Give an example.",
          "a": "Unfair treatment of someone because of who they are, such as sending boys to school but keeping girls at home."
        },
        {
          "q": "If written law and custom disagree, which one wins?",
          "a": "The written law."
        },
        {
          "q": "What is the difference between a chore and child labour?",
          "a": "A chore is light and doesn’t stop you learning. Child labour harms you or keeps you out of school."
        }
      ],
      "activity": {
        "title": "Chore or child labour?",
        "rows": [
          {
            "q": "A girl sweeps the yard before school.",
            "a": "Chore"
          },
          {
            "q": "A boy sells sweets at the bus stop all day instead of going to school.",
            "a": "Child labour"
          },
          {
            "q": "A child washes the plates after supper.",
            "a": "Chore"
          },
          {
            "q": "A 12-year-old herds cattle every school day and never comes to class.",
            "a": "Child labour"
          },
          {
            "q": "Children work on a farm for pay during school term.",
            "a": "Child labour"
          }
        ]
      },
      "exit": {
        "q": "Who can a child tell if someone is hurting them?",
        "a": "A trusted adult (parent, teacher, head teacher, nurse or church leader), ChildLine Zambia on 116 for free, or the Victim Support Unit at a police station."
      },
      "reteach": "Ask one question for each card: does the work harm the child, or stop them from learning? If yes, it is child labour.",
      "help": "Read each card aloud and give only two choices to point at.",
      "stretch": "Why do some families keep a child out of school, and what could help? (Open answer: look for money worries, and ideas like bursaries or school feeding.)",
      "care": [
        "Some learners may be living with abuse or doing heavy work at home. Talk about it in general and never point at a learner.",
        "If a learner tells you something, listen, believe them, stay calm and thank them for telling you.",
        "Don’t promise to keep it secret. Explain that you will tell someone who can help.",
        "Report it the same day to the head teacher or guidance teacher. Give the class ChildLine 116 and the Victim Support Unit."
      ]
    }
  ],
  "examples": [
    "Class captain and school prefect elections, as a small general election.",
    "A ward councillor and the council deciding where a new market or borehole goes.",
    "The Electoral Commission of Zambia runs general elections every five years.",
    "Parliament has 226 elected MPs since 2026, plus 40 seats for women, youth and people with disabilities.",
    "Radio phone-in programmes, where people discuss the issues of the day."
  ],
  "mixups": [
    {
      "wrong": "Voting is always direct democracy.",
      "right": "Voting for someone who then decides for you is indirect."
    },
    {
      "wrong": "Majority rule means the winners can do anything.",
      "right": "The law still protects everyone, including the losing side."
    },
    {
      "wrong": "Any work at home is child labour.",
      "right": "Light chores that don’t harm a child or stop them learning are fine."
    },
    {
      "wrong": "A secret from an adult must be kept.",
      "right": "A secret that hurts you or makes you afraid should be told."
    },
    {
      "wrong": "Girls can marry at 16.",
      "right": "Older books say so, but the law now says 18 for everyone."
    }
  ],
  "answers": {
    "quiz": [
      {
        "letter": "B",
        "text": "rule by the people"
      },
      {
        "letter": "B",
        "text": "participatory democracy"
      },
      {
        "letter": "B",
        "text": "indirect democracy"
      },
      {
        "letter": "B",
        "text": "the rule of law"
      },
      {
        "letter": "B",
        "text": "18 years old"
      },
      {
        "letter": "C",
        "text": "every five years"
      },
      {
        "letter": "B",
        "text": "the opposition"
      },
      {
        "letter": "A",
        "text": "1948"
      },
      {
        "letter": "B",
        "text": "discrimination"
      },
      {
        "letter": "A",
        "text": "child labour"
      },
      {
        "letter": "C",
        "text": "18"
      },
      {
        "letter": "A",
        "text": "116"
      }
    ],
    "sectionChecks": [
      "The opposition checks the government; people may hold different views.",
      "Selling sweets all day instead of school is child labour.",
      "Direct democracy is also called participatory democracy.",
      "\"No one is above the law\" is the rule of law.",
      "A registered 19-year-old citizen with a green NRC can vote.",
      "Keeping a girl home to cook is discrimination."
    ],
    "quickChecks": [
      "Rule by the people; citizens take part in running the country.",
      "Make decisions, give views in public, obey the laws they make (any two).",
      "Citizens elect representatives to decide for them.",
      "Any five of the six characteristics.",
      "Right to vote or speak; responsibility to obey the law and respect others.",
      "Vote, find out, discuss, attend meetings, pay taxes, stand for office.",
      "Any four ways a government respects human rights, from the note.",
      "Written law from Parliament against long-held community rules; written law wins.",
      "Any three reasons girls miss school, from the note.",
      "Harm to a child’s body, feelings, health or safety; at home or at school.",
      "Any three forms: neglect, physical abuse, child labour, early marriage and others.",
      "Work that harms a child under 18 or keeps them from school; two types.",
      "A trusted adult, ChildLine 116 or the Victim Support Unit."
    ]
  }
},
  ...sci_a,
  ...sci_b,
  ...soc_a,
  ...soc_b,
  ...soc_c,
  ...eng_a,
  ...eng_b,
  ...eng_c,
  ...math,
}

/**
 * Guides written for notes that are not in the reader format yet. Learners
 * cannot open those notes (the import skips them), so the Notes & Guides page
 * lists each as a teacher-only topic, with the bundle's first version of the
 * note from data/heldNotes.json (npm run sync:held-guide-notes). They are
 * checked for shape and quiz answers by guideCore.spec.js, and move into
 * TEACHER_GUIDES the day their note is converted: the spec fails for any key
 * listed here whose note has become a reader note, to say so.
 */
const HELD_KEYS = new Set([
  'g7sci_n_tips',
  'g7sci_n_5_1',
  'g7sci_n_5_2',
  'g7sci_n_5_3',
  'g7sci_n_5_4',
  'g7sci_n_5_5',
  'g7sci_n_5_6',
  'g7sci_ss_2_1',
  'g7sci_ss_2_2',
  'g7sci_ss_3_1',
  'g7sci_ss_3_2',
  'g7sci_ss_3_3',
  'g7sci_ss_3_4',
  'g7sci_ss_3_5',
  'g7sci_ss_3_6',
  'g7sci_ss_4_1',
  'g7sci_ss_4_2',
  'g7sci_ss_5_1',
  'g7sci_ss_5_2',
  'g7sci_ss_5_3',
  'g7sci_ss_5_4',
  'g7sci_ss_5_5',
  'g7sci_ss_6_1',
  'g7sci_ss_6_2',
  'g7sci_ss_6_3',
  'g7sci_ss_6_4',
  'g7sci_ss_6_5',
])

const split = (wantHeld) => Object.freeze(Object.fromEntries(
  Object.entries(WRITTEN_GUIDES).filter(([key]) => HELD_KEYS.has(key) === wantHeld),
))

export const TEACHER_GUIDES = split(false)
export const HELD_GUIDES = split(true)
