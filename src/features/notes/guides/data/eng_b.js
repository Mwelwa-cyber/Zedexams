// Teacher's Guides, English batch B (1.8, 2.1 to 2.6, 3.1). Facts follow the learner notes.
const steps = (start, teach, doit, check) => [
  { when: 'Start', mins: '5 min', what: start },
  { when: 'Teach', mins: '15 min', what: teach },
  { when: 'Do', mins: '15 min', what: doit },
  { when: 'Check', mins: '5 min', what: check },
]
const g = {}

g.g7eng_n_1_8 = {
  noteKey: 'g7eng_n_1_8',
  title: '1.8 Tenses and Sentence Structure',
  grade: '7',
  subject: 'English',
  minutesPerPeriod: 40,
  outcomes: [
    'Use the simple present, simple past and simple future correctly.',
    'Use the continuous and perfect tenses and say when each one fits.',
    'Make the verb agree with its subject, even when other words come in between.',
    'Build simple and compound sentences in the right word order.',
  ],
  bigIdeas: [
    'The tense of the verb tells the reader when something happens.',
    'Time words such as yesterday, now, already and tomorrow are clues to the tense.',
    'The verb must agree with its real subject.',
    'Keep one tense through a story.',
  ],
  keyWords: ['tense', 'verb', 'subject', 'continuous', 'perfect', 'agreement', 'compound sentence', 'past participle', 'irregular'],
  needs: [
    'Board and chalk',
    'Word cards or torn paper for the verb cards (Period 1)',
    'Slips of paper for the sentence-building game (Period 3)',
    'Exercise books for the quick checks',
  ],
  periods: [
    {
      label: 'Period 1',
      title: 'The three simple tenses and irregular verbs',
      background: [
        'Tense is the form of a verb that shows when something happens. The note gives three main times: past, present and future.',
        'Simple present is for habits and facts: Chipo walks to school every day. The sun rises in the east. With he, she, it or one person, add -s or -es: she plays, he washes.',
        'Simple past is for finished actions: Chipo walked to school yesterday. Most verbs add -ed.',
        'Simple future uses will: Chipo will walk to school tomorrow.',
        'Irregular verbs change in their own way and must be learnt by heart. The note gives: go, went, gone; eat, ate, eaten; write, wrote, written; bring, brought, brought; see, saw, seen; take, took, taken; swim, swam, swum.',
        'The usual mistake is to add -ed to an irregular verb: “goed” and “buyed”. Go and buy are irregular: went and bought.',
      ],
      say: [
        'Today we will see how a verb changes to tell us when something happens.',
        'Say one sentence about nshima yesterday, one about now and one about tomorrow. Listen to how the verb changes.',
        'Some verbs change in their own way. We learn those by heart.',
      ],
      steps: steps(
        'Ask three learners to say one sentence each about eating nshima: yesterday, now and tomorrow. Write the three verbs on the board and ask what changed.',
        'Go through the table: simple present for habits and facts, simple past for finished actions, simple future with will. Show the -s and -es rule. Then teach the irregular table and read the mistake box: “goed” and “buyed” are wrong.',
        'Verb cards. Each group gets the present form of a verb on a card. They write the past and the past participle on the back, then use the past form in a sentence. Check with the table in the note.',
        'Exit question on a scrap of paper.'
      ),
      ask: [
        { q: 'Which tense do we use for habits and facts?', a: 'The simple present: Chipo walks to school every day. The sun rises in the east.' },
        { q: 'What is wrong with “Yesterday we goed to the market”?', a: 'Go is irregular. The past is went: “Yesterday we went to the market.”' },
        { q: 'How do we make the simple future?', a: 'will + the verb: Chipo will walk to school tomorrow.' },
        { q: 'What do we add to the verb with she, he or it in the simple present?', a: '-s or -es: she plays, he washes.' },
      ],
      activity: {
        title: 'Verb cards: past and past participle',
        rows: [
          { q: 'go', a: 'went, gone' },
          { q: 'eat', a: 'ate, eaten' },
          { q: 'write', a: 'wrote, written' },
          { q: 'bring', a: 'brought, brought' },
          { q: 'see', a: 'saw, seen' },
          { q: 'take', a: 'took, taken' },
          { q: 'swim', a: 'swam, swum' },
        ],
      },
      exit: {
        q: 'Complete: Last week, Bwalya …… a letter to his uncle. (write)',
        a: 'wrote. Last week shows the action is finished, so we use the simple past.',
      },
      reteach: 'Draw a line on the board with yesterday, today and tomorrow. Write one sentence under each with the same verb, for example walked, walks, will walk.',
      help: 'Give the learner the irregular table and let them match each present verb to its past form before they write a sentence.',
      stretch: 'Write three sentences about your morning, one in each simple tense. (Model answer: I woke up at six. I walk to school every day. Tomorrow I will wake up early.)',
    },
    {
      label: 'Period 2',
      title: 'Continuous and perfect tenses',
      background: [
        'A continuous tense shows an action that is going on at a certain time. It uses a helping verb and a verb ending in -ing.',
        'Present continuous: am, is or are + -ing. Mother is cooking now. Past continuous: was or were + -ing. We were playing when it started to rain. Future continuous: will be + -ing. At ten o’clock, I will be writing my test.',
        'A perfect tense uses has, have or had with the past participle, which is the third column in the irregular table.',
        'Present perfect: has or have + past participle. I have eaten my lunch. It is finished and it links to now. Past perfect: had + past participle. The bus had left when we reached the station. The bus left first. Future perfect: will have + past participle. By Friday, we will have finished the book.',
        'Time words are clues. Yesterday and last week go with the simple past. Already, just, ever and yet often go with the present perfect. “Look!” and “Listen!” tell us something is happening now.',
        'Common mistake: “I have went to Livingstone.” After have, use the past participle: “I have gone” or “I have been”.',
      ],
      say: [
        'Some actions are still going on. Some are finished. The verb shows which.',
        'Look for the clue word. Already means present perfect. Look! means it is happening now.',
        'After have, has or had, we need the third column of the verb table.',
      ],
      steps: steps(
        'Quick check from Period 1: write the past of go, eat, bring, see and swim. (went, ate, brought, saw, swam)',
        'Teach the continuous tenses first with the three patterns, using actions the class can see. Then the perfect tenses, always with the past participle. Finish with the key idea: yesterday and last week point to the simple past; already, just, ever and yet often point to the present perfect.',
        'Clue-word sort. Write the sentences below on the board. Groups choose the correct form from the brackets and say which clue word helped.',
        'Exit question.'
      ),
      ask: [
        { q: 'What pattern does the present continuous use?', a: 'am, is or are + a verb ending in -ing.' },
        { q: 'What does a perfect tense use?', a: 'has, have or had (or will have) with the past participle.' },
        { q: 'Why do we say “The bus had left when we reached the station”?', a: 'The bus left first, and we reached the station after that, so we use the past perfect.' },
        { q: 'Correct: “I have went to Livingstone.”', a: 'I have gone to Livingstone. (or: I have been to Livingstone.)' },
      ],
      activity: {
        title: 'Choose the tense from the clue word',
        rows: [
          { q: 'Look! The children (play / are playing) football on the field.', a: 'are playing (Look! means now)' },
          { q: 'Last week, we (visited / have visited) Grandma.', a: 'visited (last week is a finished time)' },
          { q: 'We (have finished / finish) our homework already.', a: 'have finished (already goes with the present perfect)' },
          { q: 'We (were eating / eat) supper when the lights went off.', a: 'were eating (an action going on when another happened)' },
          { q: 'When we reached the station, the train (had left / has left).', a: 'had left (the train left first)' },
          { q: 'By Friday, we (will have finished / finished) the book.', a: 'will have finished' },
        ],
      },
      exit: {
        q: 'Change into the present continuous: Mutale reads a book.',
        a: 'Mutale is reading a book.',
      },
      reteach: 'Act out an action in front of the class, such as writing on the board, and ask for the sentence with is + -ing. Then stop and ask for the sentence with has + past participle.',
      help: 'Give the learner the three patterns on a card: am/is/are + -ing, was/were + -ing, has/have/had + past participle.',
      stretch: 'Write two sentences with the same verb: one in the past continuous and one in the past perfect, and say how the meaning is different. (Model answer: We were eating when he came: eating was going on. We had eaten when he came: the eating was already finished.)',
    },
    {
      label: 'Period 3',
      title: 'Agreement and building sentences',
      background: [
        'The verb must agree with its subject. One person or thing takes a singular verb; two or more take a plural verb: The girl sings. The girls sing. My brother is tall. My brothers are tall. He has a bicycle. They have bicycles.',
        'Words that come between the subject and the verb can mislead. In “The box of mangoes is heavy”, the subject is box, not mangoes. In “The leader of the boys carries a whistle”, the subject is leader.',
        'Each of the learners has a new book. Each means one at a time, so it takes the singular.',
        'An English sentence usually follows the order: subject + verb + the rest. The note shows subject, verb, object, then more (when, where or how): Mwila fed the chickens in the morning.',
        'A compound sentence joins two simple sentences with and, but, or or so: Mwila fed the chickens, and her brother milked the cow.',
        'Keep the same tense through a story. If you start in the past, stay in the past.',
      ],
      say: [
        'First find the real subject, then choose the verb.',
        'A sentence usually goes: who, did what, then the rest.',
        'In a story, if you begin in the past, stay in the past.',
      ],
      steps: steps(
        'Write “The box of mangoes … heavy” on the board. Ask what the subject is and which verb fits.',
        'Teach agreement with the four pairs from the table, then the traps between subject and verb, and each of. Then the order subject + verb + the rest, and how and, but, or and so join two simple sentences. Read the story tip last.',
        'Sentence building. Write words on slips of paper, one set per group. Groups arrange them into a sentence, then join two sentences with and, but, or or so. Check the answers below.',
        'Exit question.'
      ),
      ask: [
        { q: 'In “The bag of oranges is heavy”, what is the subject?', a: 'The bag (one thing), so the verb is is.' },
        { q: 'What is the usual order of words in an English sentence?', a: 'Subject, then the verb, then the rest.' },
        { q: 'What is a compound sentence?', a: 'Two simple sentences joined by and, but, or or so.' },
        { q: 'Why is “Every morning to school walks Chanda” wrong?', a: 'The subject must come before the verb: “Chanda walks to school every morning.”' },
      ],
      activity: {
        title: 'Agreement and sentence building',
        rows: [
          { q: 'The leader of the boys (carry / carries) a whistle.', a: 'carries' },
          { q: 'Each of the learners (has / have) a new book.', a: 'has' },
          { q: 'The colour of the flowers (is / are) bright.', a: 'is' },
          { q: 'Put in order: school / walks / Chanda / to / every morning', a: 'Chanda walks to school every morning.' },
          { q: 'Join with and: Mwila sang. Her friends danced.', a: 'Mwila sang, and her friends danced.' },
          { q: 'Join with so: It rained. We stayed inside.', a: 'It rained, so we stayed inside.' },
        ],
      },
      exit: {
        q: 'Correct: “The pupils has went home.”',
        a: 'The pupils have gone home.',
      },
      reteach: 'Cross out the words between the subject and the verb, then read the sentence again with only the subject and verb.',
      help: 'Give the learner the four singular and plural pairs from the table and let them copy the pattern.',
      stretch: 'Write a compound sentence about your weekend and underline the joining word. (Model answer: I helped my father in the garden, and my sister cooked.)',
    },
  ],
  examples: [
    'Chipo walks to school every day. (simple present)',
    'We went to the market and bought tomatoes. (simple past, irregular verbs)',
    'Mother is cooking now. (present continuous)',
    'The bus had left when we reached the station. (past perfect)',
    'The box of mangoes is heavy. (agreement)',
  ],
  mixups: [
    { wrong: 'Yesterday we goed to the market and buyed tomatoes.', right: 'Go and buy are irregular: “Yesterday we went to the market and bought tomatoes.”' },
    { wrong: 'I have went to Livingstone.', right: 'After have, use the past participle: “I have gone” or “I have been”.' },
    { wrong: 'The bag of oranges are heavy. (the verb agrees with oranges)', right: 'The subject is the bag, so: “The bag of oranges is heavy.”' },
    { wrong: 'Every morning to school walks Chanda.', right: 'Subject first, then verb: “Chanda walks to school every morning.”' },
    { wrong: 'We start the story in the past and finish in the present.', right: 'Keep one tense all through a story.' },
  ],
  answers: {
    quiz: [
      { letter: 'B', text: 'rode' },
      { letter: 'B', text: 'rises' },
      { letter: 'C', text: 'is knocking' },
      { letter: 'A', text: 'were eating' },
      { letter: 'C', text: 'done' },
      { letter: 'B', text: 'had' },
      { letter: 'B', text: 'The boys are playing.' },
      { letter: 'B', text: 'is' },
      { letter: 'C', text: 'will write' },
      { letter: 'B', text: 'Mwila sang, and her friends danced.' },
    ],
    sectionChecks: [
      'will travel: tomorrow is in the future.',
      'had: the film started before I arrived (past perfect).',
      'carries: the subject is the leader, one person.',
    ],
    quickChecks: [
      'went, ate, brought, saw, swam.',
      'Mutale is reading a book.',
      'The pupils have gone home.',
      'Model answer: On Saturday I helped my father in the garden. We were digging when it began to rain. I have finished all my homework. Next Saturday I will visit my cousins.',
    ],
  },
}

g.g7eng_n_2_1 = {
  noteKey: 'g7eng_n_2_1',
  title: '2.1 Debate',
  grade: '7',
  subject: 'English',
  minutesPerPeriod: 40,
  outcomes: [
    'Explain what a debate is and how it is organised.',
    'Name the people in a debate and say what each one does.',
    'Use the formalities: proposing, opposing, point of order and point of information.',
    'Tell facts from opinions and argue a case politely.',
  ],
  bigIdeas: [
    'A debate is a contest of reasons, and judges decide which side argued better.',
    'Every person in a debate has a job, and the chairperson keeps order.',
    'Disagree with the idea, never insult the person.',
  ],
  keyWords: ['debate', 'motion', 'proposer', 'opposer', 'chairperson', 'timekeeper', 'rebuttal', 'point of order', 'point of information', 'fact', 'opinion'],
  needs: [
    'Bell or a stick and tin for the timekeeper',
    'Role cards: chairperson, timekeeper, proposers, opposers, judges (Period 1)',
    'Slips of paper for marks (Period 3)',
    'Chalk and board for the motion',
  ],
  periods: [
    {
      label: 'Period 1',
      title: 'The motion and the people in a debate',
      background: [
        'A debate is a formal discussion where two sides argue for and against an idea. Judges decide which side gave the better reasons.',
        'Every debate is about a motion, a full statement that one side supports and the other rejects. Motions usually begin “This house believes that …”, where “this house” means everyone present.',
        'The note’s examples: mobile phones allowed in schools, more solar power in Zambia, a free lunch in every school, banning plastic bags, local foods better than imported foods. Choose motions about issues that matter to the whole country, such as health, education, the environment and food.',
        'The chairperson opens the debate, introduces the motion, calls each speaker and keeps order. The timekeeper times each speech and rings a bell when time is nearly up and when it is over.',
        'Proposers speak for the motion. Opposers speak against it. Judges listen, give marks and announce the winning side. The audience (the floor) listens and may ask questions if the chairperson allows.',
        'Speakers talk to the chairperson, not to the other team: “Madam Chairperson, my opponent says …”.',
      ],
      say: [
        'A debate is like a match played with words.',
        'A topic is not a motion. A motion is a whole statement that people can agree or disagree with.',
        'We always speak to the chairperson, not straight at the other team.',
      ],
      steps: steps(
        'Ask: should learners be allowed to bring mobile phones to school? Take one reason for and one reason against from the class.',
        'Explain what a debate is. Show how a motion starts with “This house believes that …” and write two motions on the board. Go through the table of people and what each does. Teach the tip about talking to the chairperson.',
        'Motion or not? Write the lines below on the board and groups decide. Then give out role cards for the next lesson.',
        'Exit question.'
      ),
      ask: [
        { q: 'What is a motion?', a: 'The statement a debate argues about, which one side supports and the other rejects.' },
        { q: 'Who argues against the motion?', a: 'The opposers.' },
        { q: 'What does the timekeeper do?', a: 'Times each speech and rings a bell when time is nearly up and when it is over.' },
        { q: 'Who do speakers talk to?', a: 'The chairperson, not the other team.' },
      ],
      activity: {
        title: 'Is it a motion?',
        rows: [
          { q: 'Solar power in Zambia.', a: 'Not a motion. It is only a topic, not a statement.' },
          { q: 'This house believes that Zambia should use more solar power.', a: 'A motion.' },
          { q: 'What is solar power?', a: 'Not a motion. It is a question.' },
          { q: 'This house believes that plastic bags should be banned.', a: 'A motion.' },
          { q: 'This house believes that local foods are better than imported foods.', a: 'A motion.' },
        ],
      },
      exit: {
        q: 'Name the team that supports the motion and the person who keeps order.',
        a: 'The proposers support the motion. The chairperson keeps order.',
      },
      reteach: 'Write a topic on the board, such as plastic bags, and ask the class to turn it into a motion that begins “This house believes that …”.',
      help: 'Give the learner a card with the six people and one job each, and let them match the cards.',
      stretch: 'Write a motion about food or health that the whole country would care about. (Model answer: This house believes that every school should give learners a free lunch.)',
    },
    {
      label: 'Period 2',
      title: 'How a debate runs and the polite ways to interrupt',
      background: [
        'The order in the note: the chairperson opens, then the first proposer, the first opposer, the second proposer and second opposer, questions from the floor, summing up, and the judges decide.',
        'In the summing up, one speaker from each side gives a short rebuttal and summary. The opposers usually go first and the proposers last.',
        'A good speech has a clear opening, two or three strong points and a short ending. In a rebuttal, say what the other side claimed, then show why it is weak.',
        'A sample opening in the note: “Madam Chairperson, honourable judges, my fellow debaters, ladies and gentlemen, good afternoon. My name is … and I am the first proposer of the motion that …”.',
        'You may interrupt a speaker in only two polite ways. A point of order goes to the chairperson when a rule is broken, for example a speaker is rude or over time: “Point of order, Madam Chairperson.” The chairperson decides.',
        'A point of information is a short fact or question offered during someone’s speech: “On a point of information.” The speaker may accept it or turn it down: “No, thank you.”',
      ],
      say: [
        'A debate follows rules, so everyone gets a fair turn.',
        'If someone breaks a rule, we say point of order. If we want to add a short fact, we say on a point of information.',
        'We never shout out. We stand and ask politely.',
      ],
      steps: steps(
        'Ask who spoke first in the last lesson’s imaginary debate, the proposer or the opposer. Use the flow in the note to check.',
        'Go through the seven steps of a debate in order. Show a sample opening. Then teach proposing and opposing phrases, point of order and point of information with the table, and the mistake box about shouting “That’s a lie!”.',
        'Which phrase? Read each situation below. Groups say the polite phrase that should be used.',
        'Exit question.'
      ),
      ask: [
        { q: 'Who speaks first in the summing up, the opposers or the proposers?', a: 'The opposers usually go first and the proposers last.' },
        { q: 'When do you use a point of order?', a: 'When a rule is broken, for example a speaker is rude or over time.' },
        { q: 'What is a point of information?', a: 'A short fact or question offered during someone’s speech. The speaker may accept it or say “No, thank you.”' },
        { q: 'What should you say instead of “That’s a lie!”?', a: '“On a point of information, Madam Chairperson.” Then wait to be allowed to speak.' },
      ],
      activity: {
        title: 'Which phrase?',
        rows: [
          { q: 'A speaker is still talking after the bell.', a: 'Point of order, Madam Chairperson.' },
          { q: 'You want to add a short fact while the other team is speaking.', a: 'On a point of information.' },
          { q: 'A speaker uses rude words about the other team.', a: 'Point of order, Madam Chairperson.' },
          { q: 'You support the motion and are about to speak.', a: 'I stand here to propose the motion that …' },
          { q: 'You reject the motion and are about to speak.', a: 'I stand here to oppose the motion that …' },
        ],
      },
      exit: {
        q: 'Why does a speaker say “No, thank you” to a point of information?',
        a: 'The speaker is allowed to turn it down and carry on with their own speech.',
      },
      reteach: 'Act out two short scenes: a speaker going over time, then someone with a fact to add. Ask the class which phrase belongs to each.',
      help: 'Write the two phrases on cards, “Point of order” and “On a point of information”, and let the learner hold up the right one.',
      stretch: 'Write one sentence of rebuttal that starts “My opponent claimed that … but …”. (Model answer: My opponent claimed that phones distract learners, but learners can switch them off in class.)',
    },
    {
      label: 'Period 3',
      title: 'Facts, opinions, polite language and judging',
      background: [
        'A fact can be checked and proved. An opinion is what someone thinks. Strong debaters support their opinions with facts.',
        'From the note: “Zambia gets plenty of sunshine for most of the year” is a fact; “Solar power is the best kind of power” is an opinion. “Plastic bags can block drains and cause flooding” is a fact; “Plastic bags are ugly” is an opinion. “Kapenta is a good source of protein” is a fact; “Kapenta tastes better than chicken” is an opinion.',
        'Signal words for opinions: I think, I believe, in my opinion, I feel. Signal words for facts: records show, it is known that, according to.',
        'Polite phrases from the note: to disagree, “I beg to differ.” To add a point, “Furthermore …”. To give evidence, “For example …” or “According to …”. To answer the other side, “My opponent claimed that … but …”. To end, “For these reasons, I urge you to support the motion.”',
        'Attack the idea, never the person. Instead of “My opponent is stupid”, say “With respect, my opponent’s point is weak, because …”.',
        'Judges mark content, rebuttal, delivery, manners and time.',
      ],
      say: [
        'We can disagree strongly and still be polite.',
        'An opinion becomes a strong argument when we add a fact.',
        'Judges listen for good reasons, answers to the other side, a clear voice, polite words and finishing on time.',
      ],
      steps: steps(
        'Read three statements aloud and ask the class to say “fact” or “opinion”: Lusaka is the capital city of Zambia. I believe school holidays should be longer. Zambia has ten provinces.',
        'Teach fact and opinion with the table and signal words. Then teach polite and persuasive phrases. Finish with the five things the judges mark.',
        'Mini debate. Motion: This house believes that every school should give learners a free lunch. Two groups each give two points with one fact. A third group acts as judges and marks content, manners and time. Then do the fact and opinion sort below.',
        'Exit question.'
      ),
      ask: [
        { q: 'How can you turn an opinion into a stronger argument?', a: 'Add a fact to support it.' },
        { q: 'Give two signal words for an opinion.', a: 'Any two: I think, I believe, in my opinion, I feel.' },
        { q: 'What is the polite way to say you disagree?', a: '“I beg to differ.” or “With respect, my opponent is mistaken.”' },
        { q: 'Name three things a judge marks.', a: 'Any three: content, rebuttal, delivery, manners, time.' },
      ],
      activity: {
        title: 'Fact or opinion?',
        rows: [
          { q: 'The Zambezi is the longest river in Zambia.', a: 'Fact (it can be checked in an atlas)' },
          { q: 'Football is the most exciting sport.', a: 'Opinion' },
          { q: 'Victoria Falls is on the Zambezi River.', a: 'Fact' },
          { q: 'Lunch at school is boring.', a: 'Opinion' },
          { q: 'Solar power is good for Zambia. (Add a fact.)', a: 'Model answer: Solar power is good for Zambia because the country gets plenty of sunshine for most of the year.' },
        ],
      },
      exit: {
        q: 'Say “My opponent is stupid” again in a polite way.',
        a: 'With respect, my opponent’s point is weak, because … (model answer)',
      },
      reteach: 'Ask for one thing the class can check in a book or atlas and one thing people can disagree about. Write them in two columns, fact and opinion.',
      help: 'Give the learner the signal words on a card and ask them to underline them in each sentence.',
      stretch: 'Give one point for and one against the motion about free lunch. (Model answer: For, hungry learners cannot concentrate. Against, it costs a lot of money that could buy books and desks.)',
      care: [
        'Some learners may come to school hungry. Talk about hunger in general terms and do not ask who goes without food.',
        'If a learner tells you they often have no meals, listen kindly, thank them and tell the head teacher or guidance teacher that day so the school can help.',
      ],
    },
  ],
  examples: [
    'A class debate on whether mobile phones should be allowed in schools.',
    'A debate at school on whether plastic bags should be banned.',
    'A school assembly where the head teacher is the chairperson.',
    'A council meeting where people argue about where a new borehole should go.',
    'A radio phone-in where callers give facts and opinions about a local issue.',
  ],
  mixups: [
    { wrong: 'A motion is a topic such as “Solar power in Zambia”.', right: 'A motion is a full statement, such as “This house believes that Zambia should use more solar power.”' },
    { wrong: 'Shout “That’s a lie!” when the other team is speaking.', right: 'Say “On a point of information, Madam Chairperson” and wait to be allowed to speak.' },
    { wrong: 'Use a point of order to add a fact.', right: 'A point of order is for a broken rule. A point of information adds a fact or question.' },
    { wrong: 'My opponent is stupid and does not know anything.', right: 'Never insult a person. Say “With respect, my opponent’s point is weak, because …”.' },
    { wrong: 'An opinion is the same as a fact if many people agree.', right: 'A fact can be checked and proved. An opinion is what someone thinks.' },
  ],
  answers: {
    quiz: [
      { letter: 'B', text: 'motion' },
      { letter: 'C', text: 'proposers' },
      { letter: 'B', text: 'The chairperson' },
      { letter: 'B', text: '“Point of order, Madam Chairperson.”' },
      { letter: 'B', text: 'Zambia is in southern Africa.' },
      { letter: 'C', text: 'In my opinion' },
      { letter: 'B', text: 'a rebuttal' },
      { letter: 'B', text: '“I beg to differ.”' },
      { letter: 'B', text: 'point of information' },
      { letter: 'B', text: 'This house believes that Zambia should use more solar power.' },
    ],
    sectionChecks: [
      'The chairperson controls the debate and calls each speaker.',
      'I believe school holidays should be longer. (an opinion)',
      '“On a point of information.” (adds a short fact)',
    ],
    quickChecks: [
      'A proposer argues for the motion. An opposer argues against it.',
      'Model answer: “Madam Chairperson, honourable judges, ladies and gentlemen, I stand here to oppose the motion that plastic bags should be banned.”',
      'Model answer: Solar power is good for Zambia because the country gets plenty of sunshine for most of the year.',
      'Model answer. For: hungry learners cannot concentrate; a free meal keeps more children in school. Against: it costs a lot of money; that money could buy books and desks.',
    ],
  },
}

