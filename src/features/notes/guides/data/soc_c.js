/**
 * Teacher's Guides: Social Studies 5.3 to 5.5 and 6.1 to 6.5.
 * Facts follow the learner notes with the same seedKeys.
 */

const steps = (start, teach, doIt, check = 'Exit question, answered on a scrap of paper or out loud.') => [
  { when: 'Start', mins: '5 min', what: start },
  { when: 'Teach', mins: '15 min', what: teach },
  { when: 'Do', mins: '15 min', what: doIt },
  { when: 'Check', mins: '5 min', what: check },
]

const quiz = (...pairs) => pairs.map((text) => ({ letter: 'A', text }))

export default {
  g7sci_ss_5_3: {
    noteKey: 'g7sci_ss_5_3',
    title: '5.3 The Downs',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Say where the Downs (the Darling Downs) are.',
      'Describe the climate, soil and farming of the Downs.',
      'Explain where the Downs get their irrigation water.',
    ],
    bigIdeas: [
      'Underground water can turn dry grassland into rich farmland.',
      'Rich black soil, enough rain and irrigation together make good farming.',
      'Farming regions in different countries are shaped by their water, soil and climate.',
    ],
    keyWords: ['Downs', 'Darling Downs', 'Queensland', 'pasture', 'irrigation', 'Great Artesian Basin', 'humid sub-tropical', 'livestock'],
    needs: [
      'Chalk and board for a simple sketch map and a cross-section drawing',
      'Slips of paper for the crop and livestock sorting game',
      'A world map or globe, if the school has one',
      'The learner note on a projector or phone, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Farming on top of hidden water',
        background: [
          'The Downs, or Darling Downs, is a farming region in Queensland, Australia. It lies on the western slopes of the Great Dividing Range.',
          'The climate is humid sub-tropical, with about 600 to 1000 mm of rain a year. The soil is rich and black and the rolling hills are covered by pastures.',
          'Crops include vegetables, legumes, cotton, wheat, barley and sorghum. Livestock includes beef and dairy cattle, pigs and sheep.',
          'Irrigation water is pumped from underground. It comes from the Great Artesian Basin, the largest underground body of water in the world.',
          'The Basin lies under about one-fifth of the whole of Australia. Without it, much of the Downs would be too dry to farm.',
          'Zambian learners know boreholes. The Basin is the same idea on a huge scale: water in the ground, pumped up to the surface.',
        ],
        say: [
          'Today we visit a farming region on the other side of the world, in Australia.',
          'It has rich black soil, but soil alone is not enough. Where do you think the farmers get their water?',
          'The answer is under their feet, and it is the same idea as a borehole in our own villages.',
        ],
        steps: steps(
          'Ask: where do people in your area get water when the rain stops? Take answers (boreholes, wells, taps, streams). Say that a farm needs a lot more water than a home.',
          'Show Australia, then Queensland on the map or a sketch. Go through the note: climate, black soil, pastures, crops and livestock. Draw a simple cross-section on the board: farm on top, underground water below, a pump bringing it up. Name it the Great Artesian Basin.',
          'Crop or livestock? Give each pair slips with the farm products from the note. They sort them into two piles, then check against the board.',
        ),
        ask: [
          { q: 'In which country and state are the Downs?', a: 'Australia, in Queensland.' },
          { q: 'What is the soil of the Downs like?', a: 'Rich and black.' },
          { q: 'Where does the irrigation water come from?', a: 'It is pumped from underground, from the Great Artesian Basin.' },
          { q: 'Why is the Great Artesian Basin so important to the Downs?', a: 'Without it much of the Downs would be too dry to farm.' },
        ],
        activity: {
          title: 'Crop or livestock?',
          rows: [
            { q: 'Wheat', a: 'Crop' },
            { q: 'Beef cattle', a: 'Livestock' },
            { q: 'Cotton', a: 'Crop' },
            { q: 'Pigs', a: 'Livestock' },
            { q: 'Sorghum', a: 'Crop' },
            { q: 'Sheep', a: 'Livestock' },
            { q: 'Dairy cattle', a: 'Livestock' },
          ],
        },
        exit: {
          q: 'Name two crops and two kinds of livestock farmed on the Downs.',
          a: 'Crops: any two of vegetables, legumes, cotton, wheat, barley, sorghum. Livestock: any two of beef cattle, dairy cattle, pigs, sheep.',
        },
        reteach: 'Draw the cross-section again and point as you speak: rain is not enough, so water comes up from under the ground. Let a learner trace the pump with a finger.',
        help: 'Give pairs a word bank of the farm products and let them sort slips with a partner. Ask them to say only "crop" or "livestock".',
        stretch: 'Why would the Downs be hard to farm without the Basin? (Much of the Downs would be too dry, so water has to be pumped up from underground.)',
      },
    ],
    examples: [
      'A borehole at a Zambian village or school, as a small version of pumping underground water.',
      'Wheat, sorghum and cattle are also farmed in Zambia, which helps learners picture the Downs.',
      'Dairy cattle supplying milk to a town, like the cattle of the Downs.',
      'A community garden watered by a borehole in the dry season.',
    ],
    mixups: [
      { wrong: 'The Downs get their irrigation water from a large river.', right: 'The water is pumped from underground, from the Great Artesian Basin.' },
      { wrong: 'The Downs are in Africa.', right: 'The Downs are in Queensland, Australia.' },
      { wrong: 'The soil of the Downs is sandy and white.', right: 'The soil is rich and black.' },
      { wrong: 'The Great Artesian Basin is a lake on the surface.', right: 'It is an underground body of water, the largest in the world.' },
    ],
    answers: {
      quiz: quiz('Australia', 'rich and black', 'the Great Artesian Basin underground', 'underground body of water', 'Beef and dairy cattle', 'humid sub-tropical', 'Cotton'),
      sectionChecks: [],
      quickChecks: [
        'Australia (Queensland).',
        'Underground, from the Great Artesian Basin.',
        'Rich and black.',
      ],
    },
  },

  g7sci_ss_5_4: {
    noteKey: 'g7sci_ss_5_4',
    title: '5.4 The Steppes',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Say where the Steppes are found.',
      'Explain why there is little farming on the Steppes.',
      'Describe the natural vegetation of the Steppes.',
    ],
    bigIdeas: [
      'Distance from the sea and nearby mountains can leave a grassland dry.',
      'Poor soil and a cold, dry climate limit farming.',
      'The natural plants are mostly grasses, and they change with distance from the forest and the desert.',
    ],
    keyWords: ['steppe', 'grassland', 'Eurasia', 'rain shadow', 'Mongolia', 'Siberia', 'dry prairie', 'vegetation'],
    needs: [
      'Chalk and board for a sketch of a mountain and wind',
      'A world map or globe, if the school has one',
      'Three cards: "tall grass", "mixed grass", "short grass"',
      'The learner note on a projector or phone, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Dry, cold grassland',
        background: [
          'The Steppes are dry, cold grasslands that usually lie between forests and deserts. They are found mostly in Mongolia, Siberia, Tibet and China. Similar land in the USA is called dry prairie.',
          'Europe and Asia together make up Eurasia, where most of the steppes are.',
          'The air is dry because the Steppes are far from the ocean and close to mountains, which block the rain. Rainfall is only about 250 to 750 mm a year.',
          'Mountains can leave one side dry. As wind rises over a mountain it drops its rain on one side, and the far side is in a dry "rain shadow".',
          'There is little farming because the soil is poor and the climate is cold.',
          'The natural plants are mostly grasses: tall grass near the forest, short grass near the desert and mixed grass in between.',
        ],
        say: [
          'Think of the opposite of a warm, wet place with rich soil. That is the Steppes.',
          'The sea is far away and mountains stand in the way, so the rain does not reach it.',
          'With poor soil and cold weather, there is little farming. Mostly there is grass.',
        ],
        steps: steps(
          'Ask: if you stood far from the sea, with high mountains between you and the rain, what would the weather be like? Take two or three ideas.',
          'Locate the Steppes (Mongolia, Siberia, Tibet, China, and dry prairie in the USA). Draw wind rising over a mountain: rain falls on one side, the far side is a rain shadow. Then go through poor soil, cold climate and the three kinds of grass.',
          'Grass line-up. Hand out the three grass cards and four or five "place" slips. The class decides where each belongs on a line from forest to desert.',
        ),
        ask: [
          { q: 'Between which two kinds of land do the Steppes usually lie?', a: 'Between forests and deserts.' },
          { q: 'Why are the Steppes so dry?', a: 'They are far from the ocean and near mountains, which block the rain.' },
          { q: 'Why is there little farming on the Steppes?', a: 'The soil is poor and the climate is dry and cold.' },
          { q: 'What do we call similar land in the USA?', a: 'Dry prairie.' },
        ],
        activity: {
          title: 'Grass line-up: forest to desert',
          rows: [
            { q: 'Grass growing near the forest', a: 'Tall grass' },
            { q: 'Grass growing near the desert', a: 'Short grass' },
            { q: 'Grass growing in the middle of the Steppes', a: 'Mixed grass' },
            { q: 'Which side of a mountain is the rain shadow?', a: 'The far side, where the wind has already dropped its rain. It is dry.' },
            { q: 'True or false: the Steppes are warm, wet grasslands.', a: 'False. They are dry, cold grasslands.' },
          ],
        },
        exit: {
          q: 'Describe the natural vegetation of the Steppes.',
          a: 'Mostly grasses: tall grass near the forest, short grass near the desert and mixed grass in between.',
        },
        reteach: 'Walk the line again with the three cards. Ask what the weather is like at each end and why the grass gets shorter towards the desert.',
        help: 'Give learners a sentence frame: "The Steppes are dry because they are far from ___ and near ___."',
        stretch: 'How is the Steppes different from the Downs? (The Downs are warm, with black soil and underground water for farming. The Steppes are dry and cold with poor soil, so there is little farming.)',
      },
    ],
    examples: [
      'The dry side of a hill after rain has fallen on the other side, as a small picture of a rain shadow.',
      'A dry, bare season in a Zambian grassland, to help learners imagine dry land.',
      'Herds of grazing animals feeding on grass, as the grass of the Steppes feeds grazing herds.',
      'A map showing Asia and Europe joined, which is Eurasia.',
    ],
    mixups: [
      { wrong: 'The Steppes are warm, wet grasslands.', right: 'The Steppes are dry, cold grasslands with low rainfall.' },
      { wrong: 'There is little farming because there is too much rain.', right: 'There is little farming because the soil is poor and the climate is cold and dry.' },
      { wrong: 'Steppes are only found in Asia.', right: 'Most are in Eurasia, and the dry prairie of the USA is similar land.' },
      { wrong: 'The Steppes are next to the sea.', right: 'They are far from the ocean, which is one reason they are dry.' },
    ],
    answers: {
      quiz: quiz('dry, cold grasslands', 'forests and deserts', 'the soil is poor and the climate cold', 'dry prairies', 'grasses', 'Mongolia, Siberia and China', 'far from the ocean and near mountains'),
      sectionChecks: [],
      quickChecks: [
        'Because the soil is poor and the climate is dry and cold.',
        'Any two: Mongolia, Siberia, Tibet, China, the USA.',
        'They are far from the ocean and near mountains, which block the rain.',
      ],
    },
  },

  g7sci_ss_5_5: {
    noteKey: 'g7sci_ss_5_5',
    title: '5.5 The Veld',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Explain what the veld is and name its three main types.',
      'Describe the farming done on each type of veld.',
      'Say which type of veld is found in parts of Zambia.',
    ],
    bigIdeas: [
      'The veld is the open grassland of southern Africa, our own region.',
      'Its type depends mainly on height above the sea and on climate.',
      'Each type of veld suits different farming.',
    ],
    keyWords: ['veld', 'highveld', 'lowveld', 'thornveld', 'bushveld', 'acacia', 'commercial farming', 'plateau'],
    needs: [
      'Chalk and board for the three-column table',
      'Cards or slips: one for each farming activity in the note',
      'A map of southern Africa, if you have one',
      'The learner note on a projector or phone, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Three kinds of grassland in our region',
        background: [
          'The veld is the open grassland of southern Africa. It is our own region’s grassland, just as the Prairies belong to North America.',
          'There are three main types: highveld, lowveld and thornveld. They differ mainly by height above the sea and by climate.',
          'Highveld is a high plateau, 1500 to 2100 m. It is used for commercial farming: livestock, cereal crops and market gardening.',
          'Lowveld lies below 500 m and is wetter and warmer. It is used for timber, fruit, tea, coffee, livestock, game farms and vegetables, and has many wild animals.',
          'Thornveld is grass with thorny acacia trees, and it is mainly used for cattle farming. Parts of Zambia are covered by bushveld or thornveld, which suits cattle farming.',
          'The acacia’s long sharp thorns protect it from being eaten by animals. Cattle graze the grass between the thorn trees.',
        ],
        say: [
          'Which word do we use for grassland in southern Africa? It is veld.',
          'Height and climate decide which kind of veld we have, and the kind decides what farmers do there.',
          'Some of our own land in Zambia is thornveld, and it suits cattle.',
        ],
        steps: steps(
          'Ask: which land would suit cattle, and which would suit growing crops? Take quick answers and say that the note will help check them.',
          'Draw the table on the board: type, height or climate, farming. Fill it in with the learners, one row at a time, reading from the note. Stop at thornveld and say it is found in parts of Zambia.',
          'Match the veld. Give out farming cards. Groups place each card under highveld, lowveld or thornveld.',
        ),
        ask: [
          { q: 'What is the veld?', a: 'The open grassland of southern Africa.' },
          { q: 'Name the three main types of veld.', a: 'Highveld, lowveld and thornveld.' },
          { q: 'Which type is the highest and coolest, and what is it used for?', a: 'The highveld (1500 to 2100 m), for cereals and livestock.' },
          { q: 'Which type is found in parts of Zambia, and what does it suit?', a: 'Thornveld (bushveld), which suits cattle farming.' },
        ],
        activity: {
          title: 'Match the veld',
          rows: [
            { q: 'Cereal crops and market gardening on a high plateau', a: 'Highveld' },
            { q: 'Tea and coffee in a warm, wet place below 500 m', a: 'Lowveld' },
            { q: 'Cattle grazing between thorny acacia trees', a: 'Thornveld' },
            { q: 'Game farms with many wild animals', a: 'Lowveld' },
            { q: 'Commercial livestock farming 1500 to 2100 m above the sea', a: 'Highveld' },
            { q: 'Fruit and timber', a: 'Lowveld' },
          ],
        },
        exit: {
          q: 'Name the three types of veld and one farming activity for each.',
          a: 'Highveld (cereals or livestock), lowveld (fruit, tea or game farming) and thornveld (cattle farming).',
        },
        reteach: 'Use the board table again, and ask for the height or climate before the farming. Learners see that the farming follows from the land.',
        help: 'Give learners the table with the farming column filled in and the type names missing, so they only name each type.',
        stretch: 'Why does thornveld suit cattle? (It has grass for them to graze between the thorn trees.)',
      },
    ],
    examples: [
      'Cattle grazing on bush grassland in parts of Zambia, as an example of thornveld.',
      'A Zambian commercial farm growing cereals, like the highveld farms in the note.',
      'A game farm or national park with many wild animals, as an example of lowveld land use.',
      'A thorny acacia tree, if one grows near the school.',
    ],
    mixups: [
      { wrong: 'The veld is found in North America.', right: 'The veld is the grassland of southern Africa. The Prairies belong to North America.' },
      { wrong: 'Highveld is warm, low and wet.', right: 'Highveld is a high plateau (1500 to 2100 m). The lowveld is the lower, warmer, wetter one.' },
      { wrong: 'Thornveld is mainly for tea farming.', right: 'Thornveld is mainly for cattle farming.' },
      { wrong: 'There is no veld in Zambia.', right: 'Parts of Zambia are covered by bushveld or thornveld.' },
    ],
    answers: {
      quiz: quiz('southern Africa', 'highveld, lowveld and thornveld', 'commercial farming of cereals and livestock', 'cattle farming', 'wetter and more temperate', 'thornveld', 'bushveld/thornveld'),
      sectionChecks: [],
      quickChecks: [
        'Highveld, lowveld and thornveld.',
        'The thornveld.',
        'The highveld (1500 to 2100 m); cereals and livestock.',
      ],
    },
  },

  g7sci_ss_6_1: {
    noteKey: 'g7sci_ss_6_1',
    title: '6.1 Building Africa Together',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Explain the aims of SADC and COMESA.',
      'Explain how working together improves trade.',
      'Say what a free trade zone is.',
    ],
    bigIdeas: [
      'No country can do everything on its own, so countries work together.',
      'SADC shares infrastructure; COMESA removes trade barriers.',
      'Zambia has no coastline, so it especially needs good links and trade agreements with its neighbours.',
    ],
    keyWords: ['SADC', 'COMESA', 'free trade zone', 'customs', 'infrastructure', 'landlocked', 'economy', 'trade'],
    needs: [
      'Chalk and board',
      'Two signs: "SADC" and "COMESA"',
      'Slips with the activity statements, or write them on the board',
      'A map of Africa, if you have one',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Working together across borders',
        background: [
          'No country can do everything on its own, so African countries join groups that help them work together. Two important ones are SADC and COMESA.',
          'SADC is the Southern African Development Community. It is a group of southern African countries that work together on infrastructure (roads, railways, power, water and electricity) to improve their economies.',
          'COMESA is the Common Market for Eastern and Southern Africa. It is a free trade zone of about 20 countries.',
          'In a free trade zone, countries remove customs controls and taxes on goods moving between them. Goods travel freely, so transport is quicker and cheaper and trade improves.',
          'Zambia is landlocked, with no coastline of its own. Roads and railways through its neighbours, and groups like SADC and COMESA, matter for getting Zambian goods to the sea and on to the world.',
        ],
        say: [
          'Imagine a trader who must pay a tax at every border. Goods get dearer and slower.',
          'If countries agree to remove those taxes, trade becomes easier for everyone.',
          'Our country has no sea, so we need our neighbours. That is why these groups matter to Zambia.',
        ],
        steps: steps(
          'Ask: why might countries agree to work together? How could removing border taxes help traders? Take two or three ideas.',
          'Write SADC and COMESA on the board with their full names. SADC: infrastructure to improve economies. COMESA: a free trade zone of about 20 countries, with no customs or taxes between them. Then talk about Zambia being landlocked.',
          'SADC or COMESA? Put the two signs at the front. Read each statement. Groups point to the right sign.',
        ),
        ask: [
          { q: 'What do SADC and COMESA stand for?', a: 'Southern African Development Community; Common Market for Eastern and Southern Africa.' },
          { q: 'What is a free trade zone?', a: 'A group of countries that remove customs controls and taxes on goods moving between them.' },
          { q: 'How does a free trade zone help trade?', a: 'Goods move freely, so transport is quicker and cheaper and more trade happens.' },
          { q: 'Why is working with neighbours especially important for Zambia?', a: 'Zambia is landlocked, so it depends on neighbours’ roads, railways and trade agreements to reach the sea and world markets.' },
        ],
        activity: {
          title: 'SADC or COMESA?',
          rows: [
            { q: 'Countries work together on roads, railways, power and water.', a: 'SADC' },
            { q: 'About 20 countries remove customs and taxes on goods between them.', a: 'COMESA' },
            { q: 'It is a free trade zone.', a: 'COMESA' },
            { q: 'Its aim is to improve the economies of its members through shared infrastructure.', a: 'SADC' },
            { q: 'Its full name begins with "Southern African ..."', a: 'SADC (Southern African Development Community)' },
          ],
        },
        exit: {
          q: 'How does belonging to a free trade zone improve trade?',
          a: 'Removing customs and taxes lets goods move freely, so transport is quicker and cheaper and more goods are traded.',
        },
        reteach: 'Use the trader at the border again. Show with two quick board sums, "price plus tax" against "price with no tax", that taxes make goods dearer.',
        help: 'Give each learner a card with SADC on one side (roads, railways, power) and COMESA on the other (free trade, no taxes) to hold up.',
        stretch: 'Why might landlocked Zambia gain from a free trade zone? (Goods must cross neighbours’ land to reach the sea. With no customs or taxes in between, transport is quicker and cheaper.)',
      },
    ],
    examples: [
      'A truck carrying goods from Zambia through a neighbouring country towards a port.',
      'A trader buying goods across the border, and the delay and tax at the crossing point.',
      'Power lines, roads and railways that link neighbouring countries.',
      'A market stall selling goods from more than one country.',
    ],
    mixups: [
      { wrong: 'SADC and COMESA make each country trade only by itself.', right: 'They help countries work together by sharing infrastructure and removing trade barriers.' },
      { wrong: 'COMESA is about building roads and railways.', right: 'COMESA is the free trade zone. SADC is the group that cooperates on infrastructure.' },
      { wrong: 'A free trade zone closes the borders to trade.', right: 'It removes customs controls and taxes so goods move freely.' },
      { wrong: 'Zambia has its own coastline.', right: 'Zambia is landlocked.' },
    ],
    answers: {
      quiz: quiz('Southern African Development Community', 'Eastern and Southern Africa', 'remove customs and taxes on goods between them', 'infrastructure', 'improve their economies', 'quicker and cheaper'),
      sectionChecks: [],
      quickChecks: [
        'SADC = Southern African Development Community; COMESA = Common Market for Eastern and Southern Africa.',
        'A group of countries that remove customs controls and taxes on goods moving between them.',
        'Zambia is landlocked, so it depends on its neighbours’ roads, railways and trade agreements to reach the sea and world markets.',
      ],
    },
  },

  g7sci_ss_6_2: {
    noteKey: 'g7sci_ss_6_2',
    title: '6.2 Transport Systems',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Name the five types of transport systems.',
      'Describe road and air transport and their importance.',
      'Explain why roads are the basis of all transport.',
    ],
    bigIdeas: [
      'Each transport system has its own job: some are cheap, some are fast, some carry very heavy loads.',
      'Roads are the basis of all transport, because goods by rail, ship or air still begin and end on a road.',
      'Air transport is the quickest but the most expensive.',
    ],
    keyWords: ['transport system', 'road', 'air', 'rail', 'shipping', 'pipeline', 'infrastructure', 'ox-cart'],
    needs: [
      'Chalk and board',
      'Five cards, one for each transport system',
      'Slips with the activity situations',
      'Pictures of transport from old books or posters, if you have them',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Five ways to move people and goods',
        background: [
          'A transport system is a way of moving people and goods from place to place. There are five: road, air, rail, shipping and pipelines.',
          'Roads are the basis of all transport systems. Even goods that travel by rail, ship or air begin and end their journey on a road. Vehicles include trucks, buses, cars, bicycles, ox-carts and farm vehicles. Where rural roads are poor, people use bicycles and ox-carts.',
          'Air transport is the quickest but most expensive. It uses aeroplanes and airfields. It lets fresh farm produce, such as peas or flowers, reach Europe within hours, creating new industries and jobs.',
          'A pipeline is a long pipe that carries oil, fuel, gas or water over long distances. The Tazama pipeline brings oil from Dar es Salaam in Tanzania to the refinery at Ndola in Zambia.',
          'The note explains road, air and pipelines in some detail. Rail and shipping are named as part of the five, so learners only need to name them here.',
        ],
        say: [
          'Think of how a bag of peas gets from a farm to a shop, or even to another country.',
          'Some ways are cheap and some are fast, so each has its own job.',
          'Roads link all of them together. That is why we call roads the basis of transport.',
        ],
        steps: steps(
          'Ask: how do goods get from a farm to a town, or to another country? Which way of travelling is fastest? Write answers on the board.',
          'Write the five systems on the board. Talk about road (and bicycles and ox-carts where roads are poor), then air (quickest but dearest, fresh peas and flowers), then pipelines (the Tazama pipeline). Explain "basis": rail, ship and air goods all start and end on a road.',
          'Which system? Hold up five cards. Read each situation. Groups choose the best card.',
        ),
        ask: [
          { q: 'Name the five transport systems.', a: 'Road, air, rail, shipping and pipelines.' },
          { q: 'Which system is quickest but most expensive?', a: 'Air transport.' },
          { q: 'Why are roads called the basis of all transport?', a: 'Goods carried by rail, ship or air still begin and end their journey by road.' },
          { q: 'What do people use where rural roads are poor?', a: 'Bicycles and ox-carts.' },
        ],
        activity: {
          title: 'Which system?',
          rows: [
            { q: 'Fresh peas must reach Europe within hours.', a: 'Air transport' },
            { q: 'A farmer takes goods along a bad rural road.', a: 'Road transport (a bicycle or an ox-cart)' },
            { q: 'Fuel is carried for hundreds of kilometres without a single truck.', a: 'Pipeline' },
            { q: 'Goods arrive by train. How do they reach the shop door?', a: 'By road, because roads are the basis of all transport.' },
            { q: 'Which system uses aeroplanes and airfields?', a: 'Air transport' },
          ],
        },
        exit: {
          q: 'Explain one benefit of air transport for farmers.',
          a: 'Fresh produce such as flowers or peas can be flown to other parts of the world within hours and sold fresh, creating new markets.',
        },
        reteach: 'Trace one journey on the board: a farm, a road to the rail station, the train, then a road to the shop. Ask where the road is used. Learners see it at both ends.',
        help: 'Give learners the five names on cards to point to as you ask. Use pictures or drawings of each.',
        stretch: 'Why would a farmer not use air transport for everything? (It is the most expensive way to move goods.)',
      },
    ],
    examples: [
      'Buses and trucks on the roads linking Zambian towns.',
      'Bicycles and ox-carts carrying produce on poor rural roads.',
      'Fresh peas or flowers flown to Europe within hours, as in the note.',
      'The Tazama pipeline carrying oil from Dar es Salaam to the refinery at Ndola.',
    ],
    mixups: [
      { wrong: 'Air transport is the cheapest way to move goods.', right: 'Air transport is the quickest but the most expensive way to move goods.' },
      { wrong: 'Walking is one of the five transport systems.', right: 'The five are road, air, rail, shipping and pipelines.' },
      { wrong: 'Goods that go by rail never use roads.', right: 'They still begin and end their journey by road.' },
      { wrong: 'Pipelines only carry water.', right: 'They carry oil, fuel, gas or water over long distances.' },
    ],
    answers: {
      quiz: quiz('pipelines', 'road transport', 'air transport', 'bicycles and ox-carts', 'sell fresh produce far away quickly', 'Trucks'),
      sectionChecks: [],
      quickChecks: [
        'Road, air, rail, shipping and pipelines.',
        'Air transport.',
        'Because goods carried by rail, ship or air still begin and end their journey by road.',
      ],
    },
  },

  g7sci_ss_6_3: {
    noteKey: 'g7sci_ss_6_3',
    title: '6.3 Communication Systems',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Identify the main communication systems.',
      'Compare fixed lines, fibre-optic cables and radio.',
      'Explain how communication helps commerce.',
    ],
    bigIdeas: [
      'Communication is sending messages from one place to another.',
      'Fixed lines use electricity in copper, fibre-optic cables use light, and radio uses towers and satellites.',
      'The internet lets buyers and sellers trade without being in the same place.',
    ],
    keyWords: ['communication', 'fixed line', 'fibre-optic cable', 'radio', 'satellite', 'signal', 'internet', 'commerce'],
    needs: [
      'Chalk and board for the three-row table',
      'Slips with the activity statements',
      'A torch, if you have one, for the "light signal" demonstration',
      'A mobile phone, if available, to show an example of electronic communication',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Messages across the world in seconds',
        background: [
          'Communication is the sending of messages from one place to another. The main systems are fixed lines, fibre-optic cables and radio.',
          'Fixed lines are copper wires that carry an electrical signal from one device to another.',
          'Fibre-optic cables are glass or plastic cables that carry light signals. They are faster and carry more data than copper.',
          'Radio uses microwave towers and satellites to send signals between devices.',
          'Electronic communication has largely replaced writing letters, because a message can cross the world in seconds.',
          'We use the internet for commerce, which is buying and selling goods and services, for example buying a book online and paying through an electronic payment system. Buyers and sellers no longer need to be in the same place.',
        ],
        say: [
          'How would you send a message to someone far away? Letters take days. Electronic messages take seconds.',
          'There are three main ways the message can travel: through a copper wire, through a glass cable, or through the air.',
          'Fast communication changes the way people buy and sell.',
        ],
        steps: steps(
          'Ask: how do you send a message to someone far away? How is this faster than writing a letter? Take two or three answers.',
          'Draw the table on the board: fixed lines, fibre-optic cables, radio, and how each one works. Use a torch to show that light can carry a signal, if you have one. Then explain commerce and how the internet helps traders.',
          'Which system? Read each statement. Groups call out "fixed line", "fibre-optic" or "radio".',
        ),
        ask: [
          { q: 'Name the three main communication systems.', a: 'Fixed lines, fibre-optic cables and radio.' },
          { q: 'What does a fixed line carry, and along what?', a: 'An electrical signal, along copper wire.' },
          { q: 'Which system is faster and carries more data?', a: 'Fibre-optic cables.' },
          { q: 'What is commerce?', a: 'Buying and selling goods and services.' },
        ],
        activity: {
          title: 'Which system?',
          rows: [
            { q: 'Copper wires carrying an electrical signal', a: 'Fixed line' },
            { q: 'Glass or plastic cables carrying light signals', a: 'Fibre-optic cable' },
            { q: 'Microwave towers and satellites', a: 'Radio' },
            { q: 'Faster, and carries far more data than copper', a: 'Fibre-optic cable' },
            { q: 'Buying a book online and paying electronically', a: 'Commerce, made possible by the internet' },
          ],
        },
        exit: {
          q: 'Why are fibre-optic cables important for global communication?',
          a: 'They carry large amounts of data as light signals at very high speed, which copper fixed lines cannot do.',
        },
        reteach: 'Put the three systems on the board as three pictures: a wire, a glass cable with light, and a tower. Say one line about how each carries the message.',
        help: 'Give learners the three system names on cards. They hold up the right card as you describe how each works.',
        stretch: 'Why does the internet change the way people do business? (Buyers and sellers no longer need to be in the same place, so they can trade anywhere.)',
      },
    ],
    examples: [
      'A telephone line on poles at the roadside, as a fixed line.',
      'A mobile phone tower seen near town, as radio communication with a tower.',
      'A radio programme heard on a small radio.',
      'Paying for goods electronically, as in the note.',
    ],
    mixups: [
      { wrong: 'Fixed lines carry more data faster than fibre-optic cables.', right: 'Fibre-optic cables are faster and carry far more data than copper fixed lines.' },
      { wrong: 'Fibre-optic cables carry electricity.', right: 'They carry light signals through glass or plastic.' },
      { wrong: 'Radio communication needs a cable.', right: 'Radio uses microwave towers and satellites, through the air.' },
      { wrong: 'Buyers and sellers must meet to trade.', right: 'With the internet they can trade from different places.' },
    ],
    answers: {
      quiz: quiz('copper wires that carry an electrical signal', 'light signals', 'Fibre-optic cables', 'microwave towers and satellites', 'commerce', 'writing letters'),
      sectionChecks: [],
      quickChecks: [
        'A fixed line is copper wire carrying an electrical signal; a fibre-optic cable is glass/plastic carrying light signals, and is faster with more data.',
        'Radio.',
        'It lets buyers and sellers trade and pay from anywhere, without being in the same place.',
      ],
    },
  },

  g7sci_ss_6_4: {
    noteKey: 'g7sci_ss_6_4',
    title: '6.4 Road Safety (the Bicycle)',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Identify the main parts of a bicycle.',
      'Explain the function of each part.',
      'List uses of a bicycle.',
    ],
    bigIdeas: [
      'A bicycle is a common, cheap form of transport, especially useful where roads are poor.',
      'Every part of a bicycle has its own job.',
      'Knowing the parts helps you ride and look after a bicycle safely.',
    ],
    keyWords: ['frame', 'handle bars', 'saddle', 'pedals', 'chain', 'brakes', 'spokes', 'luggage rack', 'stand'],
    needs: [
      'Chalk and board for a big bicycle drawing',
      'A real bicycle in the school yard, if one can be borrowed',
      'Slips of paper with the part names',
      'Pencils and paper for learners to draw and label',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'The parts of a bicycle',
        background: [
          'A bicycle is a common and cheap form of transport, especially useful where roads are poor. It is made of many parts, each with its own job.',
          'Frame: the tubular steel body, strong enough to carry the rider and load. Handle bars: used to steer, and the rider should keep both hands on them. Saddle: the seat, which can be adjusted to the rider’s size.',
          'Pedals and chain: turned by the feet to drive the rear wheel. Brakes: stop the bicycle, for example the coaster or pedal brake.',
          'Wheels and spokes: they carry the bicycle along, and the spokes keep the wheel strong. Luggage rack: a strong holder for carrying goods or a passenger. Bicycle stand: holds the bicycle up so it does not fall over.',
          'The note says a bicycle uses only the energy of your legs, so it uses no fuel and causes no pollution.',
        ],
        say: [
          'A bicycle looks simple but every part has a job.',
          'Today we find each part and say what it does.',
          'If you know the parts, you can ride and look after the bicycle safely.',
        ],
        steps: steps(
          'Ask: do you ride, or have you seen, a bicycle? Which part keeps you steering? Take a few answers.',
          'Show the real bicycle if you have one, or the drawing. Point to each part and say its name and job, using the table in the note. Let learners repeat the names after you.',
          'Part and job. Hand out slips with part names and read out jobs. Learners hold up the matching slip.',
        ),
        ask: [
          { q: 'What is the frame made of, and what does it do?', a: 'Tubular steel; it is strong enough to carry the rider and load.' },
          { q: 'What are the handle bars used for?', a: 'To steer the bicycle.' },
          { q: 'Which parts work together to make the rear wheel turn?', a: 'The pedals and the chain.' },
          { q: 'What does the saddle do?', a: 'It is the seat, and it can be adjusted to the rider’s size.' },
        ],
        activity: {
          title: 'Part and job',
          rows: [
            { q: 'Used to steer the bicycle', a: 'Handle bars' },
            { q: 'The seat, which can be adjusted', a: 'Saddle' },
            { q: 'Stops the bicycle', a: 'Brakes' },
            { q: 'Carries goods or a passenger', a: 'Luggage rack' },
            { q: 'Holds the bicycle up so it does not fall over', a: 'Bicycle stand' },
            { q: 'Turned by the feet to drive the rear wheel', a: 'Pedals and chain' },
          ],
        },
        exit: {
          q: 'Name three parts of a bicycle and the function of each.',
          a: 'Any three: frame (carries the rider), handle bars (steer), saddle (seat), brakes (stop), luggage rack (carries goods), pedals and chain (drive the wheel).',
        },
        reteach: 'Name a part and ask learners to point to it on the drawing. Then point to a part and ask for its job.',
        help: 'Give learners the drawing with the parts numbered, and a list of names to copy beside each number.',
        stretch: 'Why do the spokes matter? (They keep the wheel strong.)',
      },
      {
        label: 'Period 2',
        title: 'Using and looking after a bicycle',
        background: [
          'Bicycles carry people and goods cheaply, especially where roads are poor. The luggage rack lets a rider carry goods or a passenger.',
          'The rider should always keep both hands on the handle bars, because they steer the bicycle.',
          'The saddle can be adjusted to the rider’s size, so the rider is comfortable and in control.',
          'The brakes stop the bicycle, so a rider needs to know that they work before setting off.',
          'With just the energy of your legs, a bicycle can carry you and a load many kilometres, using no fuel and causing no pollution.',
        ],
        say: [
          'Last lesson we named the parts. Today we think about what a bicycle is used for.',
          'It is cheap, and it needs no fuel, only your legs.',
          'It is most useful where roads are poor.',
        ],
        steps: steps(
          'Quick recall: point to a part on the drawing and ask learners to name it and say its job.',
          'Talk about the uses of a bicycle with the class: carrying a rider, carrying goods or a passenger on the luggage rack, getting around where roads are poor. Say that it uses no fuel and causes no pollution.',
          'Draw and label. Learners draw a bicycle and label at least six parts. They add one line on how a bicycle helps people in their community.',
        ),
        ask: [
          { q: 'Why is a bicycle useful where roads are poor?', a: 'It is a cheap way to travel and carry goods when the roads are not good enough for vehicles.' },
          { q: 'Which part carries goods or a passenger?', a: 'The luggage rack.' },
          { q: 'What energy does a bicycle use?', a: 'The energy of the rider’s legs; it uses no fuel and causes no pollution.' },
          { q: 'Why should a rider keep both hands on the handle bars?', a: 'Because the handle bars steer the bicycle.' },
        ],
        activity: {
          title: 'Draw and label',
          rows: [
            { q: 'Label the part that carries the rider’s weight.', a: 'The frame' },
            { q: 'Label the part you hold to steer.', a: 'The handle bars' },
            { q: 'Label the part you sit on.', a: 'The saddle' },
            { q: 'Label the parts that drive the rear wheel.', a: 'Pedals and chain' },
            { q: 'Label the part that stops the bicycle.', a: 'The brake' },
            { q: 'Label the part for carrying goods.', a: 'The luggage rack' },
          ],
        },
        exit: {
          q: 'Give two uses of a bicycle.',
          a: 'Any two: carrying a rider, carrying goods or a passenger on the luggage rack, cheap transport where roads are poor.',
        },
        reteach: 'Ask for one job a bicycle does for your community and write each answer on the board. Then link each to a part (for example, goods go on the luggage rack).',
        help: 'Give learners a drawing with the six parts already outlined, and a word bank to label them.',
        stretch: 'Why is a bicycle good for the environment? (It uses only the energy of your legs, so it uses no fuel and causes no pollution.)',
      },
    ],
    examples: [
      'A bicycle used to carry goods to the market, with the luggage rack loaded.',
      'A rural learner cycling to school on a road that is too poor for buses.',
      'A bicycle with a coaster (pedal) brake, as in the note.',
      'A bicycle propped on its stand outside a shop.',
    ],
    mixups: [
      { wrong: 'The saddle is used to steer the bicycle.', right: 'The handle bars steer the bicycle; the saddle is the seat.' },
      { wrong: 'The frame is made of glass.', right: 'The frame is tubular steel.' },
      { wrong: 'The luggage rack is for stopping the bicycle.', right: 'The brakes stop it. The luggage rack carries goods or a passenger.' },
      { wrong: 'The stand is for steering.', right: 'The stand holds the bicycle up so it does not fall over.' },
    ],
    answers: {
      quiz: quiz('tubular steel', 'handle bars', 'saddle', 'luggage rack', 'brake', 'drive the wheels', 'keep the bicycle from falling over'),
      sectionChecks: [],
      quickChecks: [
        'Tubular steel; it carries the weight of the rider and load.',
        'To steer the bicycle.',
        'The pedals and the chain.',
      ],
    },
  },

  g7sci_ss_6_5: {
    noteKey: 'g7sci_ss_6_5',
    title: '6.5 Safe Cycling',
    grade: '7',
    subject: 'Social Studies',
    minutesPerPeriod: 40,
    outcomes: [
      'Explain how alcohol and drugs affect road safety.',
      'State the rules a cyclist must obey to be safe.',
      'Explain why being visible matters.',
    ],
    bigIdeas: [
      'Alcohol and drugs slow reactions and judgement, so no cyclist or driver should use them on the road.',
      'Cyclists ride on the left, with the traffic, and stay alert.',
      'Being seen is being safe.',
    ],
    keyWords: ['reactions', 'judgement', 'reflector', 'hand signal', 'alert', 'visible', 'earphones', 'traffic'],
    needs: [
      'Chalk and board',
      'Cards with the rules, one per card',
      'Open space in the yard or classroom for a role-play',
      'A bicycle or two chairs to act as a bicycle, if no bicycle is available',
    ],
    periods: [
      {
        label: 'Period 1',
        title: 'Staying alert and sober on the road',
        background: [
          'Roads are getting busier, so there are more accidents. Alcohol and drugs slow people’s reactions and judgement and cause many accidents, so cyclists and drivers must never use them on the road.',
          'Cyclists should also not use earphones, because then they cannot hear the traffic around them.',
          'A cyclist should always observe what is happening around them and should not assume that drivers have seen them.',
          'Most cycling accidents happen because a driver did not see the cyclist.',
          'Alcohol and drugs are only mentioned in the note as a danger on the road. Keep the talk general and focused on safety.',
        ],
        say: [
          'Why is it dangerous to cycle on a busy road? Roads are getting busier.',
          'Your eyes, ears and quick thinking keep you safe. Anything that slows them is a danger.',
          'Never assume the driver has seen you.',
        ],
        steps: steps(
          'Ask: why is it dangerous to cycle on a busy road? What could make a driver fail to see a cyclist at night? Take two or three answers.',
          'Explain that alcohol and drugs slow reactions and judgement, so they must never be used before cycling or driving. Explain why earphones are dangerous. Then say a cyclist must stay alert and not assume drivers have seen them.',
          'Safe or unsafe? Read each situation. Learners stand for unsafe and sit for safe. Ask why for each one.',
        ),
        ask: [
          { q: 'How do alcohol and drugs affect a cyclist?', a: 'They slow reactions and judgement and cause accidents.' },
          { q: 'Why should a cyclist not wear earphones?', a: 'They cannot hear the traffic around them.' },
          { q: 'Why should a cyclist not assume that drivers have seen them?', a: 'Many accidents happen because a driver did not see the cyclist, so the cyclist must stay alert.' },
          { q: 'Is it safe to cycle after drinking a little alcohol?', a: 'No. Alcohol slows reactions and judgement, so never cycle (or drive) after drinking.' },
        ],
        activity: {
          title: 'Safe or unsafe?',
          rows: [
            { q: 'A cyclist rides with earphones in both ears.', a: 'Unsafe. They cannot hear the traffic.' },
            { q: 'A cyclist watches what is happening around them at a junction.', a: 'Safe. They stay alert.' },
            { q: 'A cyclist cycles home after using alcohol.', a: 'Unsafe. Alcohol slows reactions and judgement.' },
            { q: 'A cyclist thinks, "The driver must have seen me", and rides out.', a: 'Unsafe. Never assume a driver has seen you.' },
            { q: 'A cyclist looks and listens before moving off.', a: 'Safe.' },
          ],
        },
        exit: {
          q: 'Why should a cyclist never use alcohol or drugs before cycling?',
          a: 'They slow reactions and judgement, and cause accidents.',
        },
        reteach: 'Ask learners to react to a sudden clap, then explain that a slowed reaction on a road is the danger. Link it to alcohol and drugs in the note.',
        help: 'Give learners a sentence frame: "A cyclist must not use ___ because they ___."',
        stretch: 'Why must a cyclist not assume that drivers have seen them? (Most accidents happen because a driver did not see the cyclist.)',
        care: [
          'Some learners may know someone who drinks or uses drugs, or who has been hurt on the road. Keep the talk general and do not point at any learner.',
          'If a learner tells you about someone being hurt or being at risk at home, listen, thank them for telling you and do not promise to keep it secret.',
          'Report it the same day to the head teacher or guidance teacher.',
        ],
      },
      {
        label: 'Period 2',
        title: 'Rules of the road and being seen',
        background: [
          'A cyclist should ride on the left-hand side of the road, with the flow of traffic.',
          'A cyclist should make sure they can be seen, using reflectors and wearing bright colours, especially at night.',
          'A cyclist should use hand signals to show what they intend to do. Hand signals tell the driver what the cyclist is about to do.',
          'A cyclist should not use earphones while cycling.',
          'Most cycling accidents happen because a driver did not see the cyclist. That is why reflectors, lights and bright clothing save lives.',
        ],
        say: [
          'Being seen is being safe.',
          'Ride on the left, with the traffic. Tell others what you are about to do with your hand.',
          'Today you will act out the rules.',
        ],
        steps: steps(
          'Recall: ask for the dangers from last time, alcohol, drugs, earphones and not assuming drivers have seen you.',
          'Go through the five rules of the road in the note. Stress that drivers must be able to see you, so use reflectors and bright colours. Say that hand signals show what you intend to do.',
          'Role-play. In groups, one learner acts as a cyclist, one as a driver and one as a watcher. The cyclist follows a rule card, the watcher says which rule was shown.',
        ),
        ask: [
          { q: 'On which side of the road should a cyclist ride in Zambia?', a: 'On the left-hand side, with the flow of traffic.' },
          { q: 'Why do reflectors and bright colours keep a cyclist safe?', a: 'Because most accidents happen when a driver does not see the cyclist. Being visible prevents them.' },
          { q: 'What are hand signals for?', a: 'To show what the cyclist intends to do.' },
          { q: 'Why should a cyclist not wear earphones?', a: 'They cannot hear the traffic around them.' },
        ],
        activity: {
          title: 'Rule cards',
          rows: [
            { q: 'Rule card: "Ride on the left." What does the cyclist do?', a: 'Rides on the left-hand side, with the flow of traffic.' },
            { q: 'Rule card: "Be seen." What does the cyclist use?', a: 'Reflectors and bright colours, especially at night.' },
            { q: 'Rule card: "Show your plan." What does the cyclist use?', a: 'A hand signal.' },
            { q: 'Rule card: "Stay alert." What does the cyclist do?', a: 'Observes what is happening around them and does not assume drivers have seen them.' },
            { q: 'Rule card: "Hear the road." What does the cyclist not use?', a: 'Earphones.' },
          ],
        },
        exit: {
          q: 'Write three rules of the road that a cyclist must obey.',
          a: 'Any three: ride on the left with the traffic; be visible with reflectors and bright colours; use hand signals; do not use earphones; stay alert.',
        },
        reteach: 'Walk through one journey on the board and ask learners which rule applies at each step.',
        help: 'Give learners the rule cards in a list and let them tick each rule as the role-play shows it.',
        stretch: 'Why might bright clothes matter more at night? (A driver may not see a cyclist in the dark, and most accidents happen because a driver did not see the cyclist.)',
      },
    ],
    examples: [
      'A cyclist riding on the left of a busy road in town.',
      'Reflectors on the back of a bicycle and a bright shirt for a rider.',
      'A busy road near the school gate at the start and end of the day.',
      'A rider using a hand signal before turning.',
    ],
    mixups: [
      { wrong: 'It is safe to cycle after drinking a little alcohol.', right: 'Alcohol slows reactions and judgement and causes accidents. Never cycle (or drive) after drinking.' },
      { wrong: 'A cyclist rides on the right, against the traffic.', right: 'Ride on the left-hand side, with the flow of traffic.' },
      { wrong: 'If a driver is looking my way, they must have seen me.', right: 'Never assume drivers have seen you. Stay alert and be visible.' },
      { wrong: 'Earphones are fine because I can still see the road.', right: 'Earphones stop you from hearing the traffic.' },
    ],
    answers: {
      quiz: quiz('Left, with the flow of traffic', 'They cannot hear the traffic', 'reactions and judgement', 'reflectors and bright colours', 'hand signals', 'drivers may NOT have seen them'),
      sectionChecks: [],
      quickChecks: [
        'On the left-hand side, with the flow of traffic.',
        'Because they cannot hear the traffic around them.',
        'Because most accidents happen when a driver does not see the cyclist; being visible prevents them.',
      ],
    },
  },
}
