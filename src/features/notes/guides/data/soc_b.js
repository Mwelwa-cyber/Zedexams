/**
 * Teacher's Guides, batch soc_b: Social Studies 3.3 to 3.6, 4.1, 4.2, 5.1, 5.2.
 * Facts follow the learner notes these guides are keyed to.
 */

const steps = (start, teach, doit, check) => [
  { when: 'Start', mins: '5 min', what: start },
  { when: 'Teach', mins: '15 min', what: teach },
  { when: 'Do', mins: '15 min', what: doit },
  { when: 'Check', mins: '5 min', what: check },
]

export default {
  g7sci_ss_3_3: {
    noteKey: 'g7sci_ss_3_3',
    title: '3.3 Food Shortages',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'List the causes of food shortages, natural and human.',
      'Explain food security and malnutrition.',
      'Say why a cash crop does not always mean more food in the country.',
      'Suggest ways to make sure there is enough food, including irrigation.',
    ],
    bigIdeas: [
      'Some causes of food shortage are natural (drought, floods) and some are caused by people.',
      'Food security means enough food for everyone, now and in the future.',
      'Good farming, irrigation, storage and markets all help.',
    ],
    keyWords: [
      'food shortage',
      'food security',
      'malnutrition',
      'cash crop',
      'drought',
      'irrigation',
      'overgrazing',
      'deforestation',
      'soil erosion',
      'overpopulation',
    ],
    needs: [
      'Board and chalk',
      'Two sets of slips of paper: one set of causes, one set of ways to help',
      'A plastic bottle with holes (to show irrigation), if you have one',
      'The learner note on a phone or projector, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Why food runs short',
        background: [
          'A food shortage is when there is not enough food for the people who need it. The note gives two kinds of cause: natural ones, like the weather, and ones caused by people.',
          'Natural causes: droughts (a long period with little or no rain), floods and other natural disasters. Climate change is also listed.',
          'Causes from people: overpopulation (food is produced more slowly than people are born), deforestation and overgrazing that turn farmland into desert, soil erosion and poor farming methods.',
          'Wars make people flee, so land is left unfarmed. Diseases mean sick people cannot work. Growing cash crops instead of food means food has to be imported, which costs more.',
          'Be careful with the word “overpopulation”. Say it means food is grown more slowly than people are born. Do not say that people or families are the problem.',
        ],
        say: [
          'Today we are going to find out why some places do not have enough food.',
          'Some causes come from the weather and some come from what people do.',
          'When we know the cause, we can start to think of a cure.',
        ],
        steps: steps(
          'Ask: what would happen if the rains failed for a whole year? Take three answers. Then ask why some countries have to buy food from other countries.',
          'Say what a food shortage is. Teach the causes in two groups on the board: Natural (drought, floods, disasters, climate change) and Caused by people (overpopulation, deforestation, overgrazing, soil erosion, poor farming, wars, diseases, cash crops). Keep the note’s picture of the main causes open.',
          'Natural or people? Give each group a set of cause slips. They sort the slips into two piles, then read out one slip from each pile and say why it goes there.',
          'Exit question, on a scrap of paper or out loud.',
        ),
        ask: [
          {
            q: 'What is a food shortage?',
            a: 'When there is not enough food for the people who need it.',
          },
          {
            q: 'What is a drought?',
            a: 'A long period with little or no rain.',
          },
          {
            q: 'How can overgrazing cause a food shortage?',
            a: 'Too many animals eat the grass and the farmland turns into desert, so less food can be grown.',
          },
          {
            q: 'How can a war cause a food shortage?',
            a: 'People flee their homes and the land is left unfarmed.',
          },
        ],
        activity: {
          title: 'Natural cause or cause from people?',
          rows: [
            { q: 'A drought that lasts a whole season', a: 'Natural' },
            { q: 'Cutting down trees and leaving the soil bare (deforestation)', a: 'Caused by people' },
            { q: 'Floods that wash away a maize field', a: 'Natural' },
            { q: 'Farmers sick with a disease cannot work in their fields', a: 'Disease (sick people cannot work), not a weather cause' },
            { q: 'Too many cattle eat all the grass (overgrazing)', a: 'Caused by people' },
            { q: 'A war makes farmers leave their land', a: 'Caused by people' },
          ],
        },
        exit: {
          q: 'Name two causes of food shortages, one natural and one caused by people.',
          a: 'Natural: drought or floods (or other disasters). By people: for example overpopulation, deforestation, overgrazing, poor farming or war.',
        },
        reteach: 'Draw two columns on the board. Write “weather” over one and “people” over the other. Put each cause in a column, one at a time, and ask learners to vote on where it goes.',
        help: 'Give pairs only four slips to sort: drought, floods, overgrazing and war. Let them point at the pile, then say why.',
        stretch: 'Why can growing a lot of one crop for sale still leave a country short of food? (Cash crops are grown to sell, not to eat, so the country may still have to import food.)',
        care: [
          'Some learners may know hunger at home. Talk about food shortages in general and never ask who in the class has gone without.',
          'Do not use “starving children” as a picture. Keep the focus on causes and what can be done.',
          'If a learner tells you they often have no food at home, thank them for telling you, and tell the head teacher or guidance teacher the same day so the school can help (for example through any school feeding or support).',
        ],
      },
      {
        label: 'Period 2',
        title: 'Food security and how to help',
        background: [
          'Food security means making sure there is enough food for everyone now and in the future.',
          'Too little good food causes malnutrition: illness caused by not getting enough good food. People become weak and cannot work or learn well.',
          'The note says governments can help by promoting good farming, supplying seeds and fertilisers, irrigating dry areas, improving storage and creating markets for crops.',
          'Irrigation is bringing water to fields through canals or pipes. It lets farmers grow food even in the dry season instead of waiting for the rains. The note calls it one of the best ways to fight food shortages.',
          'A cash crop is a crop grown to sell for money rather than to eat. It is not wrong to grow one. The problem comes when it replaces food crops and the country must import food, which costs more.',
        ],
        say: [
          'A country has food security when everyone has enough to eat today and will still have enough tomorrow.',
          'If people do not eat enough good food, they are weak. They cannot work well, and they cannot learn well.',
          'There is a lot we can do. Let us find the cures that go with the causes.',
        ],
        steps: steps(
          'Quick check from Period 1: Quick check 1 and 2 in the note.',
          'Teach food security and malnutrition. Then teach the ways to help: good farming, seeds and fertilisers, irrigation, better storage and markets. Show irrigation with a bottle with holes dripping onto the ground, if you have one, or draw a canal beside a field. Finish with cash crops and the mistake in the note.',
          'Match the cure to the problem. Give each group the cause slips again and a set of cure slips. They pair each cause with a cure and read their pairs out. Check against the table below.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What does food security mean?',
            a: 'Making sure there is enough food for everyone now and in the future.',
          },
          {
            q: 'What is malnutrition?',
            a: 'Illness caused by not getting enough good food.',
          },
          {
            q: 'How does irrigation help a farmer?',
            a: 'It brings water to the fields, so crops can grow even when there is little rain.',
          },
          {
            q: 'Why can a country with many cash crops still be short of food?',
            a: 'Cash crops are grown to sell, not to eat, so the country may still have to import food, which costs more.',
          },
        ],
        activity: {
          title: 'Match the cure to the problem',
          rows: [
            { q: 'Crops fail because the rains stop for months', a: 'Irrigate dry areas' },
            { q: 'Soil is poor and farmers get small harvests', a: 'Good farming methods, with seeds and fertilisers supplied' },
            { q: 'Maize rots because there is nowhere to keep it', a: 'Improve storage' },
            { q: 'Farmers grow a good crop but nobody buys it', a: 'Create markets for crops' },
            { q: 'Farmland turns to desert because of too many animals', a: 'Stop overgrazing and farm the land carefully' },
          ],
        },
        exit: {
          q: 'State two ways a country can make sure there is enough food for the future.',
          a: 'Any two: good farming with seeds and fertilisers supplied; irrigate dry areas; improve storage; make sure there is a market for crops.',
        },
        reteach: 'Start with one picture: a dry field. Ask what this farmer needs. Build the list of cures one at a time, always from a real problem.',
        help: 'Give each pair one cure card and one problem card. Ask: does this cure fix this problem? Yes or no.',
        stretch: 'Why does the note call irrigation “one of the best ways” to fight food shortages? (It lets farmers grow food in the dry season, so they do not depend only on the rains.)',
        care: [
          'Hunger and not having enough to eat are real for some families. Keep the talk about what a country can do, not about whose family has little.',
          'If a learner seems tired, weak or hungry in class, speak to them privately and tell the head teacher or guidance teacher the same day.',
        ],
      },
    ],
    examples: [
      'A drought in the farming season, when maize in the field dries out.',
      'A farmer who irrigates a vegetable garden from a nearby stream or borehole in the dry season.',
      'A farmer who stores harvested maize safely so it does not rot or get eaten by pests.',
      'Farmers growing cotton to sell and still needing to buy maize meal for nshima.',
      'A village market where farmers can sell their crops.',
    ],
    mixups: [
      {
        wrong: 'Growing cash crops always increases a country’s food supply.',
        right: 'Cash crops are grown to sell, not to eat, so a country may still have to import food.',
      },
      {
        wrong: 'Food shortages only come from bad weather.',
        right: 'Weather is one cause. People cause shortages too: overgrazing, deforestation, poor farming and war.',
      },
      {
        wrong: 'Malnutrition means having no food at all.',
        right: 'It is illness caused by not getting enough good food.',
      },
      {
        wrong: 'Food security only means having food today.',
        right: 'It means enough food now and in the future.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'food security' },
        { letter: 'A', text: 'malnutrition' },
        { letter: 'B', text: 'cash crop' },
        { letter: 'A', text: 'Drought and floods' },
        { letter: 'A', text: 'overgrazing' },
        { letter: 'A', text: 'Irrigating dry areas and using good farming' },
        { letter: 'B', text: 'drought' },
      ],
      sectionChecks: [],
      quickChecks: [
        'Making sure there is enough food to feed the people now and in the future.',
        'Any two: overpopulation, drought or floods, deforestation, overgrazing, soil erosion, poor farming, wars, diseases, cash crops.',
        'It brings water to fields so crops can grow even when there is little rain.',
      ],
    },
  },

  g7sci_ss_3_4: {
    noteKey: 'g7sci_ss_3_4',
    title: '3.4 HIV and AIDS',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Say what HIV and AIDS stand for and why it is a global challenge.',
      'Describe how HIV and AIDS affects food production and the economy.',
      'Explain why it is everyone’s concern, not only the sick person’s.',
      'Say what ARV medicines do.',
    ],
    bigIdeas: [
      'HIV and AIDS is more than a health problem. It affects food, families and the whole economy.',
      'People living with HIV can stay healthy and keep working by taking ARV medicines.',
      'It is a challenge for the whole country, so it is everyone’s concern.',
    ],
    keyWords: [
      'HIV',
      'AIDS',
      'ARVs',
      'economy',
      'food security',
      'global challenge',
      'skilled workers',
      'community',
    ],
    needs: [
      'Board and chalk',
      'Cards or slips for the cause-and-effect chain',
      'The learner note on a phone or projector, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'A challenge for the whole country',
        background: [
          'HIV is the virus that causes AIDS (Acquired Immune Deficiency Syndrome). AIDS weakens the body’s defences against disease.',
          'The note calls HIV and AIDS one of the world’s great challenges. It affects health, food security and the economy of a whole country.',
          'People who are sick with AIDS cannot work as hard, so less food is produced. Families may leave their small farms when members fall ill, which threatens food security.',
          'Money and time are spent caring for the sick instead of on development. Workplaces lose skilled workers, which slows the economy.',
          'The economy is how a country produces, sells and uses goods, services and money.',
          'The note adds good news: people living with HIV can now stay healthy and keep working for many years by taking ARV (antiretroviral) medicines, which are given free at government clinics in Zambia. Say this clearly, so learners do not leave thinking that people with HIV cannot live and work.',
        ],
        say: [
          'Today we are looking at how an illness can affect a whole community and a whole country.',
          'HIV and AIDS is a health matter, and it is also about food, families and money.',
          'People living with HIV can stay well and keep working with the right medicine. They deserve our respect and care.',
        ],
        steps: steps(
          'Ask the two questions in the note: how can illness in a community affect how much food is grown? Why is HIV and AIDS a challenge for the whole country, not just the sick person? Take two or three ideas, without asking anyone about their own family.',
          'Say that HIV is the virus that causes AIDS. Build the chain on the board: sick workers, less food grown, families leave their farms, money and time spent on care, skilled workers lost, slower economy. Then teach ARVs: they keep people living with HIV healthy so they can keep working and living normally. Read “Teach this part with care” below first.',
          'Build the chain. Give pairs the chain cards in the wrong order. They put them in order, then read the chain aloud. Then each pair adds one way a community can show care and respect to someone who is ill.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What do HIV and AIDS stand for?',
            a: 'HIV is the virus that causes AIDS. AIDS stands for Acquired Immune Deficiency Syndrome.',
          },
          {
            q: 'How does HIV and AIDS affect food production?',
            a: 'Sick people cannot work as hard, so less food is grown, and families may leave their farms.',
          },
          {
            q: 'How does it harm the economy?',
            a: 'The workplace loses skilled workers, which slows the economy, and money and time go to caring for the sick.',
          },
          {
            q: 'What do ARV medicines do?',
            a: 'They keep people living with HIV healthy, so they can keep working and living normally.',
          },
        ],
        activity: {
          title: 'Put the chain in order',
          rows: [
            { q: 'Step 1: Farmers fall ill with AIDS.', a: 'First step' },
            { q: 'Step 2: The sick farmers cannot work as hard.', a: 'Second step' },
            { q: 'Step 3: Less food is produced.', a: 'Third step' },
            { q: 'Step 4: Some families leave their small farms.', a: 'Fourth step: food security is threatened' },
            { q: 'Step 5: What helps people stay well and keep working?', a: 'ARV medicines, free at government clinics' },
          ],
        },
        exit: {
          q: 'Explain how HIV and AIDS can reduce a country’s food supply.',
          a: 'People who are sick cannot farm properly, families may leave their small farms, and there are fewer healthy workers, so less food is produced.',
        },
        reteach: 'Draw the chain as a row of five boxes on the board, with an arrow between each. Put one idea in each box, one at a time, and read the whole chain aloud together.',
        help: 'Give pairs a ready-ordered strip of the chain and let them read it aloud, then say what the first and last boxes are.',
        stretch: 'Why is it wrong to say that HIV and AIDS affects only the person who is sick? (It affects the whole community: food production, families and the economy all suffer.)',
        care: [
          'Some learners may live with HIV in their family, or may have lost a family member. Talk in general terms and never ask anyone to share.',
          'Do not use words that blame or label people. Say “people living with HIV”. Make clear that people are treated with respect and care.',
          'Always give the good news: ARV medicines, free at government clinics, help people stay healthy and keep working.',
          'If a learner tells you something about their home or health, listen, stay calm and thank them. Do not promise to keep it secret. Tell the head teacher or guidance teacher the same day so the right help is found.',
          'Remind the class that ChildLine Zambia is free on 116, and that a trusted adult or the clinic can help.',
        ],
      },
    ],
    examples: [
      'A farmer too weak to work in the field, so the maize harvest is smaller.',
      'A family that leaves its small farm to live closer to relatives who can help.',
      'A workplace that has lost a skilled worker, such as a mechanic or a nurse.',
      'A government clinic that gives ARV medicines free of charge.',
      'A community that cares for and respects those who are ill.',
    ],
    mixups: [
      {
        wrong: 'HIV and AIDS only affects the person who is sick.',
        right: 'It affects the whole community: food production, families and the economy all suffer.',
      },
      {
        wrong: 'HIV and AIDS is only a health problem.',
        right: 'It is a health problem, and it also affects food security and the economy.',
      },
      {
        wrong: 'A person living with HIV cannot work.',
        right: 'With ARV medicines, people can stay healthy and keep working for many years.',
      },
      {
        wrong: 'HIV and AIDS are the same thing.',
        right: 'HIV is the virus. AIDS is the condition that weakens the body’s defences against disease.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'B', text: 'a virus called HIV' },
        { letter: 'A', text: 'Sick people cannot farm, so less food is grown' },
        { letter: 'B', text: 'global challenge' },
        { letter: 'A', text: 'economy' },
        { letter: 'A', text: 'slows down' },
        { letter: 'A', text: 'leave their small farms' },
      ],
      sectionChecks: [],
      quickChecks: [
        'Sick people cannot work as hard, so less food is grown; families may leave their farms.',
        'They keep people living with HIV healthy so they can continue to work and live normally.',
      ],
    },
  },

  g7sci_ss_3_5: {
    noteKey: 'g7sci_ss_3_5',
    title: '3.5 Pollution',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Name the four forms of pollution: air, water, soil and noise.',
      'Say where each form comes from.',
      'Describe the effects of pollution, including acid rain and fish dying.',
      'Suggest ways to reduce pollution.',
    ],
    bigIdeas: [
      'Pollution is harmful substances making the environment dirty and unhealthy.',
      'Most pollution comes from burning fossil fuels and dumping waste.',
      'The cures are cleaner fuels, less waste and careful disposal.',
    ],
    keyWords: [
      'pollution',
      'air pollution',
      'water pollution',
      'soil pollution',
      'noise pollution',
      'acid rain',
      'sewage',
      'fossil fuels',
      'algae',
      'global warming',
    ],
    needs: [
      'Board and chalk',
      'Four sheets of paper, one headed with each form of pollution',
      'Slips with sources of pollution written on them',
      'A clear glass or bottle of water and a spoon of soil, if you have them',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'The four forms of pollution',
        background: [
          'Pollution is harmful substances that make the environment dirty and unhealthy. Most of it comes from the way people live and work.',
          'Air pollution comes from burning fossil fuels in power stations, factories and cars. Fossil fuels are coal, oil and natural gas, which formed over millions of years.',
          'Soil pollution comes from rubbish, human waste, pesticides and soil erosion.',
          'Noise pollution comes from vehicles, machinery, aircraft and loud music.',
          'Water pollution comes from factory waste, sewage (human body waste), oil spills and fertilisers.',
          'The mistake in the note: pollution is not only from factories. It also comes from cars, homes (cleaning chemicals), farms (pesticides) and noise.',
        ],
        say: [
          'Look around you. What rubbish, smoke or noise can you see or hear around our school?',
          'Pollution has four forms: air, water, soil and noise.',
          'Most of it comes from things people do, so people can also change it.',
        ],
        steps: steps(
          'Ask the two questions in the note: what rubbish or smoke do you see around your area? What harm do you think it does? Take three answers.',
          'Say what pollution is. Draw four boxes on the board: air, soil, noise, water. Fill each one with its sources from the note. Show the picture of the four forms and where they come from. Explain what fossil fuels are, and what sewage is.',
          'Sort the sources. Put the four headed sheets on the floor or wall. Groups take slips and place each one on the right sheet, then read out one slip and say why.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What is pollution?',
            a: 'Harmful substances that make the environment dirty and unhealthy.',
          },
          {
            q: 'Name the four main forms of pollution.',
            a: 'Air, soil (land), noise and water pollution.',
          },
          {
            q: 'What are fossil fuels?',
            a: 'Coal, oil and natural gas that formed over millions of years.',
          },
          {
            q: 'Is pollution only caused by factories?',
            a: 'No. It also comes from cars, homes, farms and noise.',
          },
        ],
        activity: {
          title: 'Which form of pollution is it?',
          rows: [
            { q: 'Smoke from a factory chimney', a: 'Air pollution' },
            { q: 'Oil spilled into a river', a: 'Water pollution' },
            { q: 'A loud engine or loud music near a house', a: 'Noise pollution' },
            { q: 'Rubbish dumped on open ground', a: 'Soil pollution' },
            { q: 'Sewage that flows into a stream', a: 'Water pollution' },
            { q: 'Pesticides sprayed on a field and left in the soil', a: 'Soil pollution' },
          ],
        },
        exit: {
          q: 'Name the four main forms of pollution.',
          a: 'Air, soil (land), noise and water pollution.',
        },
        reteach: 'Take one form at a time. Ask: where does it come from? What do we see, smell or hear? Put one example in the box before moving on.',
        help: 'Give pairs only two boxes (air and noise) and four slips to sort first. Add soil and water once they are confident.',
        stretch: 'Why is the idea that “only factories cause pollution” wrong? (Pollution also comes from cars, homes, farms and noise.)',
      },
      {
        label: 'Period 2',
        title: 'Effects and solutions',
        background: [
          'Air pollution damages lungs and eyes and causes acid rain. Acid rain is rain made acidic by gases from factories and vehicles that mix with moisture in the air. It kills trees and eats into rocks and buildings.',
          'Water pollution causes diseases like cholera and harms fish and seabirds.',
          'Pollution also adds to global warming.',
          'The note’s picture of fertiliser in a lake: fertiliser washes in and feeds tiny green algae. The algae spread fast and use up the water’s oxygen, so the fish suffocate and die. It shows how one kind of pollution can harm a whole food chain.',
          'Solutions in the note: burn fewer fossil fuels, manage waste and use cleaner methods. For cars: use public transport, walk or cycle, keep engines well serviced and use cleaner fuels.',
        ],
        say: [
          'Pollution does not only look dirty. It makes people ill and kills living things.',
          'One small thing, like fertiliser washing into a lake, can end up killing the fish.',
          'We can do something about it. Walking, cycling and using the bin all help.',
        ],
        steps: steps(
          'Quick check from Period 1: ask for the four forms, then ask for one source of each.',
          'Teach the effects: lungs and eyes, acid rain, cholera, harm to fish and seabirds, and global warming. Draw the fertiliser story as a short chain on the board: fertiliser, algae grow, oxygen used up, fish die. Then teach the solutions, with the exam question about cars.',
          'Cause and effect cards. Groups match each cause card to its effect card, then write one thing a person can do to reduce it.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What is acid rain, and what does it do?',
            a: 'Rain made acidic by gases from factories and vehicles. It kills trees and eats into rocks and buildings.',
          },
          {
            q: 'Why do fish die when fertiliser washes into a lake?',
            a: 'It feeds algae that use up the oxygen in the water, so the fish cannot breathe.',
          },
          {
            q: 'Which disease does water pollution cause?',
            a: 'Cholera (the note names this example).',
          },
          {
            q: 'Give three ways to reduce pollution from cars.',
            a: 'Any three: use public transport, walk or cycle, keep engines well serviced, use cleaner fuels.',
          },
        ],
        activity: {
          title: 'Match the cause to the effect',
          rows: [
            { q: 'Gases from factories and vehicles mix with moisture in the air', a: 'Acid rain, which kills trees and damages buildings' },
            { q: 'Fertiliser washes into a lake and feeds algae', a: 'The algae use up the oxygen and the fish die' },
            { q: 'Sewage and factory waste in a river', a: 'Water pollution, and diseases like cholera' },
            { q: 'Smoke from burning fossil fuels in the air', a: 'Damaged lungs and eyes, and global warming' },
            { q: 'Too many people driving to work alone', a: 'Reduce it by public transport, walking or cycling' },
          ],
        },
        exit: {
          q: 'List three ways we can reduce pollution from cars.',
          a: 'Any three: use public transport; walk or cycle; keep engines well serviced; use cleaner fuels.',
        },
        reteach: 'Draw the lake story as four boxes with arrows and read it aloud together. Then do the same with the air pollution story: gases, mix with moisture, acid rain, trees die.',
        help: 'Give pairs the matching cards with only three pairs to match, using the stories already drawn on the board.',
        stretch: 'Why can one kind of pollution harm a whole food chain? (If fertiliser kills the fish, everything that depends on the fish is affected too.)',
      },
    ],
    examples: [
      'Smoke from burning rubbish or from a factory chimney.',
      'Minibus and car exhaust fumes along a busy road.',
      'Rubbish and plastic dumped in a drain or along a road.',
      'Sewage or waste water running into a stream.',
      'Loud music from a bar or speakers near a home or school.',
    ],
    mixups: [
      {
        wrong: 'Only factories cause pollution.',
        right: 'Pollution also comes from cars, homes (cleaning chemicals), farms (pesticides) and noise.',
      },
      {
        wrong: 'Noise is not pollution because you cannot see it.',
        right: 'Noise pollution is one of the four forms, and it comes from vehicles, machinery, aircraft and loud music.',
      },
      {
        wrong: 'Fertiliser is good for water, because it helps things grow.',
        right: 'In water it feeds algae, which use up the oxygen, so fish die.',
      },
      {
        wrong: 'Fossil fuels are made fresh every year.',
        right: 'They formed over millions of years, so burning them uses them up.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'harmful substances that make the environment dirty' },
        { letter: 'B', text: 'air pollution' },
        { letter: 'B', text: 'noise pollution' },
        { letter: 'A', text: 'acid rain' },
        { letter: 'A', text: 'sewage' },
        { letter: 'A', text: 'use up the oxygen so fish die' },
        { letter: 'A', text: 'fossil fuels' },
      ],
      sectionChecks: [],
      quickChecks: [
        'Air, soil (land), noise and water pollution.',
        'Gases from factories and vehicles that mix with moisture in the air.',
        'It feeds algae that use up the oxygen in the water, so the fish cannot breathe.',
      ],
    },
  },

  g7sci_ss_3_6: {
    noteKey: 'g7sci_ss_3_6',
    title: '3.6 Other World Challenges',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Name three more world challenges: war, global warming and poverty.',
      'Explain how each one harms people.',
      'Say who helps to solve them (the UN and the AU) and why education matters.',
    ],
    bigIdeas: [
      'War, global warming and poverty are global problems, too big for one country alone.',
      'Nations work together through bodies like the UN and the AU.',
      'Education helps people lift themselves out of poverty.',
    ],
    keyWords: [
      'refugee',
      'global warming',
      'greenhouse gases',
      'poverty',
      'illiterate',
      'United Nations',
      'African Union',
      'Sustainable Development Goals',
    ],
    needs: [
      'Board and chalk',
      'Three sheets of paper headed War, Global warming and Poverty',
      'Slips for a cause-effect-solution activity',
      'The learner note on a phone or projector, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'War, global warming and poverty',
        background: [
          'The note says that besides the challenges already studied, the world faces three more big ones: war, global warming and poverty. They are connected: war and global warming can both make people poorer.',
          'War forces people to leave their homes. These people are called refugees, and they often live in camps with too little food, water or schools. The United Nations (UN) and the African Union (AU) help fighting groups make peace, and the International Court of Justice helps solve conflicts.',
          'Global warming: burning fossil fuels releases greenhouse gases that trap the Sun’s heat and make the Earth warmer. This melts ice caps, raises sea levels, causes droughts and disturbs natural habitats.',
          'Poverty is not having enough money for basic needs: food, clothes, health care and schooling. Poor people often cannot afford education, so they remain illiterate and cannot get well-paid jobs. Education is the key to ending poverty, which is why Zambia provides basic education for all children.',
          'The note adds that the UN has set goals for the whole world, including ending extreme poverty and hunger, called the Sustainable Development Goals. Many countries, including Zambia, are working towards them.',
          'The mistake in the note: global warming is not caused by the Earth moving closer to the Sun. It is caused by greenhouse gases from burning fossil fuels trapping the Sun’s heat.',
        ],
        say: [
          'Some problems are too big for one country to solve alone.',
          'Today we look at three of them: war, global warming and poverty.',
          'For each one we ask: what harm does it do, and who can help?',
        ],
        steps: steps(
          'Ask the two questions in the note: why do people sometimes have to leave their homes and country? What does it mean to be poor? Take two or three answers.',
          'Teach the three challenges one at a time, with the heading from the note. For each one write three words on the board: cause, harm, help. Use the note’s picture of the three challenges. Finish with the mistake about the Sun.',
          'Cause, harm, help. Each group takes one sheet (War, Global warming or Poverty) and places slips under it. Each group then reads its sheet to the class.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What is a refugee?',
            a: 'A person who flees their home, usually because of war.',
          },
          {
            q: 'Which two organisations help fighting groups make peace?',
            a: 'The United Nations (UN) and the African Union (AU).',
          },
          {
            q: 'What causes global warming?',
            a: 'Greenhouse gases from burning fossil fuels trap the Sun’s heat and make the Earth warmer.',
          },
          {
            q: 'What is the main key to ending poverty?',
            a: 'Education.',
          },
        ],
        activity: {
          title: 'Cause, harm or help?',
          rows: [
            { q: 'People flee and live in camps with too little food, water or schools', a: 'Harm of war' },
            { q: 'The UN and the AU help fighting groups to make peace', a: 'Help for war' },
            { q: 'Burning fossil fuels releases greenhouse gases', a: 'Cause of global warming' },
            { q: 'Ice caps melt and sea levels rise, which can flood low cities near the sea', a: 'Harm of global warming' },
            { q: 'People cannot afford school, so they stay illiterate and cannot get well-paid jobs', a: 'Harm of poverty' },
            { q: 'Basic education for all children', a: 'Help for poverty' },
          ],
        },
        exit: {
          q: 'Explain how global warming can affect cities near the sea.',
          a: 'Global warming melts the ice caps, which raises sea levels and can flood low-lying cities near the sea.',
        },
        reteach: 'Take each challenge on its own with three boxes on the board: cause, harm, help. Fill them in with the class, then move on to the next challenge.',
        help: 'Give each pair one challenge only and slips that clearly belong to it, then let them read their boxes aloud.',
        stretch: 'Why does the note say these three challenges are connected? (War and global warming can both make people poorer.)',
        care: [
          'Some learners may have family from countries in conflict, or may know hardship at home. Speak about war, refugees and poverty with respect.',
          'Never point at a learner when discussing poverty, and avoid words such as “the poor are lazy”. Poverty is lacking money for basic needs, not a fault.',
          'If a learner tells you something upsetting, listen, stay calm and tell the head teacher or guidance teacher the same day.',
        ],
      },
    ],
    examples: [
      'The United Nations and the African Union working to help fighting groups make peace.',
      'A refugee camp with too little food, water or schooling.',
      'Drought hitting farmers when the rains fail or come late.',
      'A family that cannot pay school costs, so a child stays out of school.',
      'Zambia providing basic education for all children.',
    ],
    mixups: [
      {
        wrong: 'Global warming is caused by the Earth moving closer to the Sun.',
        right: 'Global warming is caused by greenhouse gases from burning fossil fuels trapping the Sun’s heat.',
      },
      {
        wrong: 'A refugee is any tourist visiting another country.',
        right: 'A refugee is a person who flees their home, usually because of war.',
      },
      {
        wrong: 'Poverty is only about not having food.',
        right: 'It is not having enough money for food, clothes, health care and schooling.',
      },
      {
        wrong: 'One country can solve these problems alone.',
        right: 'They are global problems, so nations work together through bodies like the UN and the AU.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'refugee' },
        { letter: 'A', text: 'global warming' },
        { letter: 'A', text: 'burning fossil fuels' },
        { letter: 'A', text: 'sea levels rise' },
        { letter: 'A', text: 'poverty' },
        { letter: 'A', text: 'education' },
        { letter: 'A', text: 'The United Nations' },
      ],
      sectionChecks: [],
      quickChecks: [
        'A person who flees their home, usually because of war.',
        'Education.',
        'The United Nations (UN) and the African Union (AU).',
      ],
    },
  },

  g7sci_ss_4_1: {
    noteKey: 'g7sci_ss_4_1',
    title: '4.1 Family Ties',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Explain why family life is important in Zambia.',
      'Describe the types of family: nuclear, extended, single-parent, and families with orphans or adopted children.',
      'Explain how family life gives security, love and care.',
    ],
    bigIdeas: [
      'The family is the first and most important group a child belongs to.',
      'Families come in different shapes, and every shape can give love and care.',
      'In Zambian tradition the whole extended family and community help raise a child.',
    ],
    keyWords: [
      'family',
      'nuclear family',
      'extended family',
      'single-parent family',
      'orphan',
      'adopted',
      'values',
      'security',
    ],
    needs: [
      'Board and chalk',
      'Blank paper and pencils or crayons',
      'Cards for the family-type sorting game',
      'The learner note on a phone or projector, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Why families matter',
        background: [
          'A family is a group of people related by blood, marriage or adoption. The note calls families the building blocks of society: it is in our family that we first learn the values and traditions of our culture.',
          'Our parents feed, clothe and care for us until we are old enough to look after ourselves.',
          'Reasons family life matters, from the note: children receive security, protection, love and care; members support each other, so the weak, sick, old and orphaned are cared for; children are taught religious beliefs and moral values; and children raised in caring families tend to be healthier and to have better relationships as adults.',
          'The note includes the saying “It takes a village to raise a child”. In Zambian tradition the whole extended family and community, not just the parents, help to raise, teach and protect a child.',
          'Teach this lesson with care. Some learners live with a grandparent, an older relative or alone with one parent, and some have lost a parent. Never suggest that one kind of family is better than another.',
        ],
        say: [
          'We all belong to a family, and families look different.',
          'A family is where we first learn how to live with other people and what is right and wrong.',
          'What matters is whether a child is cared for, loved and kept safe.',
        ],
        steps: steps(
          'Ask the two questions in the note: who looks after you and teaches you right from wrong? What does the saying “It takes a village to raise a child” mean? Do not ask about specific people at home.',
          'Teach what a family is, then the four reasons family life is important. Teach the saying and the note about the extended family and community.',
          'Ways a family helps. Learners draw or list, in pairs, three things a family gives a child (for example food, love, safety, teaching right from wrong). Pairs share one with the class. Do not ask learners to draw their own family.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What is a family?',
            a: 'A group of people related by blood, marriage or adoption.',
          },
          {
            q: 'Why are families called the building blocks of society?',
            a: 'It is within our family that we first learn the values and traditions of our culture.',
          },
          {
            q: 'Name two things family life gives a child.',
            a: 'Any two: security, protection, love, care, support, religious beliefs and moral values.',
          },
          {
            q: 'What does “It takes a village to raise a child” mean?',
            a: 'The whole extended family and community, not only the parents, help to raise, teach and protect a child.',
          },
        ],
        activity: {
          title: 'What does the family give?',
          rows: [
            { q: 'A family gives a child a safe place to sleep and protects the child from harm', a: 'Security and protection' },
            { q: 'A family looks after a sick grandparent', a: 'Support for the weak, sick and old' },
            { q: 'A family teaches a child to be honest and to respect elders', a: 'Moral values' },
            { q: 'A family prays or worships together', a: 'Religious beliefs' },
            { q: 'A family feeds and clothes a child until the child can look after themselves', a: 'Care' },
          ],
        },
        exit: {
          q: 'List three reasons why family life is important.',
          a: 'Any three: it gives children security, love and care; members support each other and care for the weak; children are taught values; children raised in caring families tend to be healthier and have better relationships as adults.',
        },
        reteach: 'Ask: who gives you food, who keeps you safe, who teaches you what is right? Write each answer on the board under a heading: care, security, values.',
        help: 'Give pairs a list of three things a family gives and let them say which one matters most to them, and why.',
        stretch: 'Why does the note say the whole community, not only parents, helps raise a child? (Relatives and neighbours also teach, protect and support children.)',
        care: [
          'Some learners may be orphans, live with one parent or grandparents, or have lost someone recently. Keep the talk about what families give, not what a child lacks.',
          'Never ask a learner to describe, draw or explain their own family in front of the class.',
          'If a learner tells you about harm, hunger or loss at home, listen, believe them, stay calm and do not promise to keep it secret. Tell the head teacher or guidance teacher the same day. ChildLine Zambia is free on 116.',
        ],
      },
      {
        label: 'Period 2',
        title: 'Types of family',
        background: [
          'A nuclear family is a mother, father and their children.',
          'An extended family also includes other relatives such as grandparents, uncles, aunts and cousins.',
          'A single-parent family has one parent raising the children. There are also families caring for orphans or adopted children.',
          'An orphan is a child whose parents have died. The quiz also uses the word adopted for children raised by people who are not their birth parents.',
          'The note’s quick check asks why a child might be raised by grandparents or an older brother or sister. The answer in the note is that the child may be an orphan whose parents have died, or may come from a single-parent family.',
          'The mistake in the note: an extended family is not just a mother and father. That is a nuclear family.',
        ],
        say: [
          'Today we will learn the names for different kinds of family.',
          'Every kind of family can love and care for a child.',
          'We are learning the names, not choosing which is best.',
        ],
        steps: steps(
          'Quick check from Period 1: ask for three things a family gives a child.',
          'Teach the four kinds of family from the note with a simple stick-figure drawing for each on the board: nuclear, extended, single-parent, and a family caring for an orphan or adopted child. Say each key term and write it.',
          'Name the family type. Read out each description (see the table). Groups hold up a card with the type: Nuclear, Extended, Single-parent or Orphan or adopted child. Use made-up families, never ones from the class.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What is a nuclear family?',
            a: 'A mother, father and their children.',
          },
          {
            q: 'How is an extended family different?',
            a: 'It also includes other relatives such as grandparents, uncles, aunts and cousins.',
          },
          {
            q: 'What is a single-parent family?',
            a: 'A family with one parent raising the children.',
          },
          {
            q: 'What is an orphan?',
            a: 'A child whose parents have died.',
          },
        ],
        activity: {
          title: 'Name the family type',
          rows: [
            { q: 'Mr and Mrs Banda live with their three children.', a: 'Nuclear family' },
            { q: 'Chanda lives with her mother, her grandmother, two uncles and her cousins.', a: 'Extended family' },
            { q: 'Mutale and her little brother live with their father only.', a: 'Single-parent family' },
            { q: 'Two children whose parents have died are raised by their aunt and uncle.', a: 'Orphans cared for by relatives (an extended family caring for orphans)' },
            { q: 'A couple bring up a child who is not their birth child.', a: 'An adopted child' },
          ],
        },
        exit: {
          q: 'What is the difference between a nuclear family and an extended family?',
          a: 'A nuclear family is a mother, father and their children. An extended family also includes other relatives such as grandparents, uncles, aunts and cousins.',
        },
        reteach: 'Draw a small circle for a nuclear family. Then draw a larger circle around it and add grandparents, uncles, aunts and cousins to show the extended family.',
        help: 'Give pairs two cards only, nuclear and extended, and a few short descriptions to sort onto them.',
        stretch: 'Why might a child be raised by grandparents or an older brother or sister? (The child may be an orphan whose parents have died, or from a single-parent family.)',
        care: [
          'Some learners are orphans or live in single-parent or relative-headed homes. Do not describe any type of family as “broken” or “incomplete”.',
          'Use made-up family names in examples. Never ask learners to say which type they belong to.',
          'If a learner shares something painful, thank them privately, do not promise secrecy, and tell the head teacher or guidance teacher the same day. ChildLine Zambia is free on 116.',
        ],
      },
    ],
    examples: [
      'A family of parents and children eating nshima together in the evening.',
      'A grandmother, aunts and cousins living near each other and helping with the children.',
      'Neighbours and relatives sharing the work of looking after a child.',
      'A single mother or father bringing up children, helped by relatives.',
      'An uncle and aunt who take in children whose parents have died.',
    ],
    mixups: [
      {
        wrong: 'An extended family is just a mother and father.',
        right: 'That is a nuclear family. An extended family also includes grandparents, uncles, aunts and cousins.',
      },
      {
        wrong: 'Only parents raise a child.',
        right: 'In Zambian tradition the whole extended family and community help to raise, teach and protect a child.',
      },
      {
        wrong: 'A family without both parents is not a real family.',
        right: 'A family is people related by blood, marriage or adoption. Single-parent families and families with orphans or adopted children are families too.',
      },
      {
        wrong: 'Family life only gives a child food and a house.',
        right: 'It also gives love, security, care, support and values.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'nuclear family' },
        { letter: 'A', text: 'extended family' },
        { letter: 'A', text: 'orphan' },
        { letter: 'A', text: 'village' },
        { letter: 'A', text: 'security, love and care' },
        { letter: 'A', text: 'single-parent family' },
        { letter: 'A', text: 'adopted' },
      ],
      sectionChecks: [],
      quickChecks: [
        'A mother, father and their children.',
        'It takes a village to raise a child.',
        'Because they are an orphan whose parents have died, or from a single-parent family.',
      ],
    },
  },

  g7sci_ss_4_2: {
    noteKey: 'g7sci_ss_4_2',
    title: '4.2 Parents and Children',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Describe the two-way relationship between parents and children in a Zambian family.',
      'Explain matrilineal and patrilineal family systems, with examples.',
      'Explain the duties of children towards their parents.',
    ],
    bigIdeas: [
      'Zambian families are built on strong ties and duties that go both ways.',
      'In a matrilineal tribe a child belongs more to the mother’s side. In a patrilineal tribe, to the father’s side.',
      'Parents raise and train children. Children respect, obey and later care for their parents.',
    ],
    keyWords: [
      'matrilineal',
      'patrilineal',
      'respect',
      'duty',
      'elders',
      'family tie',
      'obey',
      'kneel',
    ],
    needs: [
      'Board and chalk',
      'Cards or slips: “mother’s side” and “father’s side”',
      'Cards with tribe names (Tonga, Bemba, Lozi, Ngoni)',
      'Slips for the duties activity',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Matrilineal and patrilineal families',
        background: [
          'The note says family ties in Zambian tradition are very strong, and that there are two systems of family belonging.',
          'In matrilineal tribes, such as the Tonga and Bemba, children belong more to the mother’s side. In patrilineal tribes, such as the Lozi and Ngoni, children belong to the father’s side.',
          'The system decides which relatives a child is closest to and how property and names are passed on.',
          'Use only the examples the note gives. Learners will be tested on these tribes in the quiz.',
          'The mistake in the note: do not mix up the two. In matrilineal tribes children belong to the mother’s side. In patrilineal tribes they belong to the father’s side.',
          'A memory aid: “matri” sounds like “mother”, and “patri” sounds like “father”.',
        ],
        say: [
          'Today we learn two ways in which Zambian families are traced.',
          'In one, a child belongs mainly to the mother’s side. In the other, mainly to the father’s side.',
          'Both are normal, and both are part of our tradition. We are learning the names and the meaning.',
        ],
        steps: steps(
          'Ask: how do you show respect to your parents and elders? Take two or three answers. Then ask: what do your parents teach you that you will need as an adult?',
          'Teach the two systems with the note’s picture. Draw two simple family trees on the board, one with the mother’s line marked, one with the father’s line marked. Say the memory aid. Give the tribe examples from the note. Explain that the system decides which relatives a child is closest to and how property and names are passed on.',
          'Mother’s side or father’s side? Groups get tribe cards (Tonga, Bemba, Lozi, Ngoni) and slips. They decide whether each tribe is matrilineal or patrilineal and place its card on the right side.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What does matrilineal mean?',
            a: 'A family system where children belong more to the mother’s side.',
          },
          {
            q: 'What does patrilineal mean?',
            a: 'A family system where children belong to the father’s side.',
          },
          {
            q: 'Name two tribes the note gives as matrilineal.',
            a: 'Tonga and Bemba.',
          },
          {
            q: 'Name two tribes the note gives as patrilineal.',
            a: 'Lozi and Ngoni.',
          },
        ],
        activity: {
          title: 'Matrilineal or patrilineal?',
          rows: [
            { q: 'Tonga', a: 'Matrilineal (mother’s side)' },
            { q: 'Lozi', a: 'Patrilineal (father’s side)' },
            { q: 'Bemba', a: 'Matrilineal (mother’s side)' },
            { q: 'Ngoni', a: 'Patrilineal (father’s side)' },
            { q: 'A child belongs more to the father’s side', a: 'Patrilineal' },
            { q: 'A child belongs more to the mother’s side', a: 'Matrilineal' },
          ],
        },
        exit: {
          q: 'Explain the difference between matrilineal and patrilineal family systems.',
          a: 'In a matrilineal system children belong more to the mother’s side (for example Tonga and Bemba). In a patrilineal system they belong to the father’s side (for example Lozi and Ngoni).',
        },
        reteach: 'Draw one family on the board. Mark mother’s side in one colour and father’s side in another. Ask: which side does the child belong to in a matrilineal tribe? Then in a patrilineal tribe?',
        help: 'Give pairs two cards only: “mother’s side” and “father’s side”, and let them match them to the two words.',
        stretch: 'What does the system decide for a child? (Which relatives the child is closest to, and how property and names are passed on.)',
        care: [
          'Some learners live with only one parent, or with relatives. Teach the systems as ways of belonging, not as a measure of whose family is better.',
          'Do not ask learners which side they belong to in front of others.',
        ],
      },
      {
        label: 'Period 2',
        title: 'Duties of parents and children',
        background: [
          'The note describes the bond between parents and children as a two-way relationship: each has duties to the other.',
          'Parents love and care for their children and train them in the skills they will need in adult life.',
          'Children are expected to respect and obey their parents, for example by kneeling to show respect. In many Zambian homes a child kneels when handing something to a parent or elder. It is a sign of deep respect taught from a young age.',
          'Children must care for their parents in old age, bury them when they die and look after their graves. They may also name their own children after them.',
          'Respect means treating parents and elders with honour and obedience.',
          'Teach this lesson with care. Some learners have lost a parent or do not live with their parents, and some homes are hard. Talk about the duties as a tradition, and never as a measure of whose parents are “good”.',
        ],
        say: [
          'The relationship between parents and children works in both directions.',
          'Parents care for and train children. When children grow up, they care for their parents.',
          'Respect is shown in many small ways, like kneeling when giving something to an elder.',
        ],
        steps: steps(
          'Quick check from Period 1: which side does a child belong to in a patrilineal tribe? In a matrilineal tribe?',
          'Teach the duties of parents and the duties of children. Draw two columns on the board: Parents and Children. Read the note’s list and fill each column. Teach the note about kneeling, and link it to respect and obedience.',
          'Whose duty is it? Give groups the duty slips (see the table). They place each slip under Parents or Children. Then each group acts out one way of showing respect, such as kneeling when giving something to an elder.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'Name one duty of parents towards their children.',
            a: 'Love and care for them, and train them in the skills they will need in adult life.',
          },
          {
            q: 'Name one way children show respect to their parents.',
            a: 'By kneeling when giving something to a parent (or by obeying and caring for them).',
          },
          {
            q: 'Name one duty children have when their parents grow old.',
            a: 'They care for their parents in old age.',
          },
          {
            q: 'What does it mean to say the relationship is “two-way”?',
            a: 'Both parents and children have duties to each other.',
          },
        ],
        activity: {
          title: 'Whose duty is it?',
          rows: [
            { q: 'Love and care for the children', a: 'Parents' },
            { q: 'Kneel when handing something to an elder', a: 'Children' },
            { q: 'Train the children in skills they will need as adults', a: 'Parents' },
            { q: 'Care for their parents in old age', a: 'Children' },
            { q: 'Bury their parents and look after their graves', a: 'Children' },
            { q: 'Respect and obey their parents', a: 'Children' },
          ],
        },
        exit: {
          q: 'Give one duty of parents and one duty of children.',
          a: 'Parents: love and care for children and train them in skills for adult life. Children: respect and obey parents, care for them in old age, bury them and look after their graves.',
        },
        reteach: 'Ask: what do your parents do for you? Write on the board. Then ask: what will you do for them when you are grown? Write that on the other side.',
        help: 'Give pairs four duty slips and two headings. Let them sort the slips and read them aloud.',
        stretch: 'Why does the note call the bond a “two-way relationship”? (Parents have duties to children, and children also have duties to their parents.)',
        care: [
          'Some learners are orphans, live with relatives or have difficult relationships at home. Speak about duties as tradition, never as a test of a child’s family.',
          'Do not use this lesson to tell a child that they must obey an adult who hurts or frightens them. If a learner tells you they are being harmed, listen, believe them and tell the head teacher or guidance teacher the same day.',
          'Remind the class that ChildLine Zambia is free on 116.',
        ],
      },
    ],
    examples: [
      'A child kneeling to hand a cup of water to a grandmother.',
      'Parents teaching a child to cook, farm or sell at the market.',
      'Tonga and Bemba families, given by the note as matrilineal examples.',
      'Lozi and Ngoni families, given by the note as patrilineal examples.',
      'A grown-up son or daughter caring for an elderly parent, and attending the funeral when the parent dies.',
    ],
    mixups: [
      {
        wrong: 'In matrilineal tribes children belong to the father’s side.',
        right: 'In matrilineal tribes children belong to the mother’s side. In patrilineal tribes they belong to the father’s side.',
      },
      {
        wrong: 'Only parents have duties in a family.',
        right: 'It is a two-way relationship. Children have duties too, such as respect, obedience and caring for parents in old age.',
      },
      {
        wrong: 'Kneeling is just a game.',
        right: 'It is a sign of deep respect, taught from a young age.',
      },
      {
        wrong: 'Lozi and Ngoni are matrilineal.',
        right: 'The note gives Lozi and Ngoni as patrilineal. Tonga and Bemba are the matrilineal examples.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'mother’s side' },
        { letter: 'B', text: 'father’s side' },
        { letter: 'A', text: 'Tonga and Bemba' },
        { letter: 'A', text: 'Lozi and Ngoni' },
        { letter: 'A', text: 'kneeling when giving something' },
        { letter: 'A', text: 'when the parents are old' },
        { letter: 'A', text: 'skills they will need as adults' },
      ],
      sectionChecks: [],
      quickChecks: [
        'Matrilineal (Tonga or Bemba) and patrilineal (Lozi or Ngoni).',
        'By kneeling when giving something to a parent (or by obeying and caring for them).',
        'The father’s side.',
      ],
    },
  },

  g7sci_ss_5_1: {
    noteKey: 'g7sci_ss_5_1',
    title: '5.1 The Prairies',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Say where the Prairies are and what the word means.',
      'Describe the vegetation and farming of the Prairies.',
      'Explain why the Prairies needed steel ploughs and why they had so few trees.',
    ],
    bigIdeas: [
      'The Prairies are the temperate grasslands of North America.',
      'Thick roots in the soil needed strong steel ploughs. Regular fires kept trees away.',
      'Farming has made the land rich in crops but has reduced biodiversity.',
    ],
    keyWords: [
      'prairie',
      'temperate',
      'grassland',
      'biodiversity',
      'conserve',
      'steel plough',
      'maize',
      'North America',
    ],
    needs: [
      'A world map or globe, or a map drawn on the board',
      'Board and chalk',
      'Slips with crop names written on them',
      'Pieces of cloth or a tuft of grass with roots to show root-matted soil, if you have them',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'The Prairies of North America',
        background: [
          'This unit looks at the world’s great temperate grasslands: huge plains of grass on five different continents. Each has its own name. The Prairies are the first one studied.',
          'The Prairies are the temperate grasslands of North America. The word “prairie” means grassland or meadow. Temperate means a mild climate, not very hot or very cold.',
          'Some parts are wet (rich soil, good for farming), some mesic (good drainage and soil) and some dry, which may suffer drought.',
          'They had few trees originally: tall, mixed and short grass with few trees, because regular fires killed off the trees.',
          'The soil was so thick with roots that strong iron (steel) ploughs had to be invented to break it. The note says ordinary wooden ploughs simply bounced off, and that John Deere invented a strong steel plough in the 1830s that could cut through, opening up the Prairies to farming.',
          'Today vast fields grow maize, soya beans, sorghum, barley, oats, sugar beet, cotton, sunflower and groundnuts. In 2012 the USA prairies produced about 36% of the world’s maize. Farming has reduced the natural biodiversity, so some land is now being conserved.',
        ],
        say: [
          'Imagine flat grassland stretching as far as you can see. Today we visit one on the other side of the world.',
          'It is called the Prairies, and it is in North America.',
          'The soil was so full of roots that people had to invent a new plough to farm it.',
        ],
        steps: steps(
          'Ask the two questions in the note: where might you find flat grassland stretching as far as you can see? Why might such land be good for growing crops? Take three answers.',
          'Show North America on the map. Say what “prairie” means and what temperate means. Teach the vegetation (grass, few trees, regular fires), the root-matted soil and the steel plough, then the crops, the maize figure and the loss of biodiversity. Show the grass roots, if you have them, to explain why the plough was needed.',
          'Prairie quick-fire. Groups sort the crop slips into “grown on the Prairies today” and “not named in the note”. Then groups answer the three quick checks aloud.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'On which continent are the Prairies?',
            a: 'North America.',
          },
          {
            q: 'What does the word “prairie” mean?',
            a: 'Grassland or meadow.',
          },
          {
            q: 'Why did the Prairies have so few trees naturally?',
            a: 'Regular grass fires killed young trees, so only grass survived.',
          },
          {
            q: 'Why were steel ploughs invented for the Prairies?',
            a: 'The soil was so thickly matted with roots that wooden ploughs could not break it.',
          },
        ],
        activity: {
          title: 'Crops of the Prairies',
          rows: [
            { q: 'Maize', a: 'Grown on the Prairies today (the USA prairies produced about 36% of the world’s maize in 2012)' },
            { q: 'Soya beans', a: 'Grown on the Prairies today' },
            { q: 'Groundnuts', a: 'Grown on the Prairies today' },
            { q: 'Sunflower', a: 'Grown on the Prairies today' },
            { q: 'Coffee', a: 'Not named in the note (it is not one of the Prairie crops listed)' },
            { q: 'Sorghum', a: 'Grown on the Prairies today' },
          ],
        },
        exit: {
          q: 'Give three examples of crops grown on the Prairies.',
          a: 'Any three: maize, soya beans, sorghum, barley, oats, sugar beet, cotton, sunflower, groundnuts.',
        },
        reteach: 'Draw a cross-section of the soil on the board with thick roots. Draw a wooden plough bouncing off it and a steel plough cutting through. Link it to the question: why a new plough?',
        help: 'Give pairs a map with North America marked, and the word “prairie” on a card to match with “grassland”.',
        stretch: 'Why has some Prairie land now been set aside for conservation? (Farming has reduced the natural biodiversity.)',
      },
    ],
    examples: [
      'The Prairies in North America, with huge fields of maize and soya beans.',
      'Maize, which Zambian farmers grow too, and which feeds us as nshima.',
      'A steel plough pulled over hard, root-filled ground.',
      'A grass fire that clears the ground and keeps young trees from growing.',
      'Groundnuts and sunflower, crops also grown in Zambia.',
    ],
    mixups: [
      {
        wrong: 'The Prairies are natural forests.',
        right: 'The Prairies are grasslands with few trees, because regular fires stopped trees from growing.',
      },
      {
        wrong: 'The Prairies are in Africa.',
        right: 'The Prairies are in North America.',
      },
      {
        wrong: 'The Prairie soil was soft and easy to plough.',
        right: 'It was thick with roots, so a strong steel plough had to be invented.',
      },
      {
        wrong: 'Farming has made the Prairies richer in wildlife.',
        right: 'Farming has reduced the natural biodiversity, so some land is now being conserved.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'North America' },
        { letter: 'B', text: 'grassland' },
        { letter: 'A', text: 'regular fires' },
        { letter: 'A', text: 'the soil was thick with roots' },
        { letter: 'A', text: 'Maize' },
        { letter: 'A', text: 'biodiversity' },
        { letter: 'A', text: 'biodiversity' },
      ],
      sectionChecks: [],
      quickChecks: [
        'North America.',
        'Because the soil was so thickly matted with roots that wooden ploughs could not break it.',
        'Regular grass fires killed young trees, so only grass survived.',
      ],
    },
  },

  g7sci_ss_5_2: {
    noteKey: 'g7sci_ss_5_2',
    title: '5.2 The Pampas',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Say where the Pampas are and what the word means.',
      'Describe the climate and farming of the Pampas.',
      'Explain why the Pampas are an endangered habitat.',
    ],
    bigIdeas: [
      'The Pampas are the fertile temperate grasslands of South America.',
      'Regular rainfall and deep, rich soil make them one of the richest grazing lands.',
      'Pollution and overgrazing threaten the habitat.',
    ],
    keyWords: [
      'pampas',
      'plain',
      'livestock',
      'overgrazing',
      'endangered habitat',
      'gaucho',
      'temperate',
      'South America',
    ],
    needs: [
      'A world map or globe, or a map drawn on the board',
      'Board and chalk',
      'Slips with farming products and threats',
      'The learner note on a phone or projector, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'The Pampas of South America',
        background: [
          'The Pampas are fertile plains covering large parts of Argentina, Uruguay and parts of Brazil, about 750,000 km². The word “pampas” means “plain”.',
          'They lie in a temperate region with regular rainfall, which makes them one of the world’s richest grazing lands. The soil is deep and rich.',
          'At first the Pampas were used mainly for raising cattle and horses. Today the rich soil grows maize, wheat, flax and alfalfa, and high-quality cattle and sheep are raised. It is also good for dairy, wine and vegetables.',
          'The note names the cattle herders of the Pampas: gauchos, the South American cowboys. Argentine beef from the Pampas is sold all over the world.',
          'Threats include pollution from fertilisers and pesticides, and overgrazing. Overgrazing is when too many animals eat the grass faster than it can grow back. Little of the original grassland remains, so the Pampas are an endangered habitat: a natural area at risk of being destroyed.',
          'The mistake in the note: the Pampas are not in Africa. They are in South America.',
        ],
        say: [
          'Last lesson we visited the Prairies in North America. Today we go to South America.',
          'The Pampas are huge, flat, grassy plains with rich soil and regular rain.',
          'They are wonderful for cattle and sheep, but they are in danger.',
        ],
        steps: steps(
          'Ask the two questions in the note: where in South America might you find huge grassy plains? What animals would do well on rich grazing land? Take three answers.',
          'Show South America on the map and find Argentina, Uruguay and Brazil. Say what “pampas” means. Teach the climate and soil, the farming (cattle, sheep, maize, wheat, flax, alfalfa, dairy, wine and vegetables), the gauchos, and the threats. Explain overgrazing and what an endangered habitat is.',
          'Pampas facts. Groups sort slips into “farming on the Pampas” and “threats to the Pampas”. Then answer the three quick checks aloud.',
          'Exit question.',
        ),
        ask: [
          {
            q: 'What does “pampas” mean, and where are they?',
            a: '“Plain”; they are in South America (Argentina, Uruguay and parts of Brazil).',
          },
          {
            q: 'Why do the Pampas grow such good grass for animals?',
            a: 'They are temperate with regular rainfall and deep, rich soil.',
          },
          {
            q: 'What two things threaten the Pampas?',
            a: 'Pollution (fertilisers and pesticides) and overgrazing by livestock.',
          },
          {
            q: 'What is an endangered habitat?',
            a: 'A natural area at risk of being destroyed.',
          },
        ],
        activity: {
          title: 'Farming or threat?',
          rows: [
            { q: 'High-quality cattle and sheep are raised', a: 'Farming' },
            { q: 'Maize, wheat, flax and alfalfa are grown', a: 'Farming' },
            { q: 'Pollution from fertilisers and pesticides', a: 'Threat' },
            { q: 'Too many animals eat the grass faster than it can grow back (overgrazing)', a: 'Threat' },
            { q: 'Dairy, wine and vegetables', a: 'Farming' },
            { q: 'Only a little of the original grassland remains', a: 'Result of the threats: an endangered habitat' },
          ],
        },
        exit: {
          q: 'Why do the Pampas make ideal grazing land?',
          a: 'They lie in a temperate region with regular rainfall and deep, rich soil, which produces lush grass for livestock.',
        },
        reteach: 'Draw a simple picture of rain falling on a flat grassy plain with cattle. Label “regular rain”, “rich soil” and “lush grass” and tie each word to the answer.',
        help: 'Give pairs a map with South America marked and the word “pampas” on a card to match with “plain”.',
        stretch: 'Why have the Pampas become an endangered habitat? (Pollution and overgrazing mean little of the original grassland remains.)',
      },
    ],
    examples: [
      'Cattle grazing on rich grass in Argentina.',
      'Gauchos, the cattle herders of the Pampas, often called the South American cowboys.',
      'Beef from the Pampas, sold all over the world.',
      'Overgrazing in Zambia too, when too many animals eat the grass faster than it can grow back.',
      'Maize and wheat fields on the Pampas.',
    ],
    mixups: [
      {
        wrong: 'The Pampas are in Africa.',
        right: 'The Pampas are in South America (Argentina, Uruguay and parts of Brazil).',
      },
      {
        wrong: 'The Pampas are a desert.',
        right: 'They are fertile plains with regular rainfall, one of the richest grazing lands.',
      },
      {
        wrong: 'The Pampas are the same as the Prairies.',
        right: 'The Prairies are in North America. The Pampas are in South America.',
      },
      {
        wrong: 'There is plenty of original Pampas grassland left.',
        right: 'Little of the original grassland remains, so it is an endangered habitat.',
      },
    ],
    answers: {
      quiz: [
        { letter: 'A', text: 'South America' },
        { letter: 'B', text: 'plain' },
        { letter: 'A', text: 'grazing lands' },
        { letter: 'A', text: 'Cattle and sheep' },
        { letter: 'A', text: 'pollution and overgrazing' },
        { letter: 'A', text: 'Brazil' },
        { letter: 'A', text: 'endangered habitat' },
      ],
      sectionChecks: [],
      quickChecks: [
        '“Plain”; they are in South America (Argentina, Uruguay and parts of Brazil).',
        'Pollution (fertilisers and pesticides) and overgrazing by livestock.',
        'They are temperate with regular rainfall and deep, rich soil.',
      ],
    },
  },
}
