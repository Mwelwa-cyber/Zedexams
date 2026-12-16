/**
 * Grade 7 vocabulary bank — the words behind the Word Power game
 * (`type: 'word_power'`, src/features/games/components/WordPowerGame.jsx).
 *
 * Each entry is one word a Grade 7 learner meets in reading, comprehension
 * passages and other subjects but often does not know:
 *
 *   word      the word itself, lower case
 *   meaning   a short, plain meaning a learner can remember
 *   sentence  one sentence that uses the word, set in everyday Zambian life
 *   wrong     two WRONG meanings shown beside the right one. They are real
 *             meanings of other things, not silly ones, so the learner has
 *             to know the word rather than spot the joke.
 *
 * Rules every entry must pass (vocabularyCore.isValidEntry, run by
 * scripts/test-word-power.mjs and test:learner-grade-games):
 *   - the sentence contains the word itself
 *   - exactly two wrong meanings, neither equal to the right one
 *   - British spelling
 *
 * Order matters: the game hands out NEW words in the order they appear
 * here, so the first ten are the ones a learner meets on day one (the ten
 * shown in the preview).
 *
 * This is a starting list written for the preview, not an official ECZ
 * list. Check and add words here; nothing else needs to change.
 */
export const VOCABULARY_BANK = [
  {
    word: 'drought',
    meaning: 'a long time with little or no rain',
    sentence: 'The drought dried up the maize fields in Southern Province.',
    wrong: ['a heavy storm with a lot of rain', 'a deep hole where water is kept'],
  },
  {
    word: 'famine',
    meaning: 'a time when many people do not have enough food',
    sentence: 'After the poor harvest, the village faced a famine.',
    wrong: ['a big feast with plenty of food', 'a disease that spreads through dirty water'],
  },
  {
    word: 'courageous',
    meaning: 'brave; not afraid to do something hard or dangerous',
    sentence: 'The courageous girl pulled her little brother out of the river.',
    wrong: ['very shy in front of other people', 'very careful with money'],
  },
  {
    word: 'ancient',
    meaning: 'very old; from a long time ago',
    sentence: 'We saw ancient rock paintings at Nachikufu Cave.',
    wrong: ['brand new and shiny', 'very expensive to buy'],
  },
  {
    word: 'generous',
    meaning: 'happy to give or share with others',
    sentence: 'Our generous neighbour shared her mangoes with the whole street.',
    wrong: ['unwilling to share anything', 'always telling the truth'],
  },
  {
    word: 'scarce',
    meaning: 'hard to find because there is not enough',
    sentence: 'Mealie-meal was scarce in the shops last month.',
    wrong: ['cheap and easy to buy', 'frightened of something'],
  },
  {
    word: 'reluctant',
    meaning: 'not wanting to do something',
    sentence: 'Mwila was reluctant to go to the clinic for her injection.',
    wrong: ['very happy and excited', 'able to do something well'],
  },
  {
    word: 'punctual',
    meaning: 'arriving at the right time; not late',
    sentence: 'A punctual learner is at school before the bell rings.',
    wrong: ['often late for things', 'very neat and tidy'],
  },
  {
    word: 'abundant',
    meaning: 'more than enough; plenty',
    sentence: 'Fish are abundant in Lake Bangweulu during the rainy season.',
    wrong: ['very few and hard to find', 'dirty and not safe to use'],
  },
  {
    word: 'fragile',
    meaning: 'easily broken',
    sentence: 'Carry the tray of eggs carefully because the eggs are fragile.',
    wrong: ['very heavy to lift', 'strong and hard to break'],
  },
  {
    word: 'harvest',
    meaning: 'the time when crops are gathered from the fields',
    sentence: 'The whole family helps with the groundnut harvest in April.',
    wrong: ['the time when seeds are planted', 'a market where animals are sold'],
  },
  {
    word: 'fertile',
    meaning: 'good for growing crops',
    sentence: 'The fertile soil near the river gives a big maize crop.',
    wrong: ['dry and full of stones', 'covered in deep water'],
  },
  {
    word: 'erosion',
    meaning: 'the wearing away of soil or rock by water or wind',
    sentence: 'Planting trees on the hill stopped the erosion of the soil.',
    wrong: ['the building of a new road', 'the cooling of hot water'],
  },
  {
    word: 'migrate',
    meaning: 'to move from one place to another, often with the seasons',
    sentence: 'Every November, millions of bats migrate to Kasanka National Park.',
    wrong: ['to stay in one place all year', 'to hide underground and sleep'],
  },
  {
    word: 'conserve',
    meaning: 'to protect something and not waste it',
    sentence: 'We conserve water by closing the tap while we brush our teeth.',
    wrong: ['to use up something quickly', 'to sell something for profit'],
  },
  {
    word: 'pollution',
    meaning: 'making air, water or land dirty and harmful',
    sentence: 'Plastic bags thrown in the Kafue River cause pollution.',
    wrong: ['a way of cleaning water', 'a kind of fresh fruit'],
  },
  {
    word: 'vast',
    meaning: 'very large in size',
    sentence: 'The Barotse Plain is a vast area of grassland.',
    wrong: ['very small and narrow', 'very noisy'],
  },
  {
    word: 'frequent',
    meaning: 'happening often',
    sentence: 'Power cuts were frequent in our area last dry season.',
    wrong: ['happening only once', 'very quiet and calm'],
  },
  {
    word: 'rapid',
    meaning: 'very fast',
    sentence: 'The town had rapid growth after the new mine opened.',
    wrong: ['very slow', 'very dark'],
  },
  {
    word: 'gradual',
    meaning: 'happening slowly, a little at a time',
    sentence: 'There was a gradual rise in the river after a week of rain.',
    wrong: ['sudden and very fast', 'loud and frightening'],
  },
  {
    word: 'enormous',
    meaning: 'extremely big',
    sentence: 'An enormous elephant crossed the road in South Luangwa.',
    wrong: ['extremely small', 'very young'],
  },
  {
    word: 'tiny',
    meaning: 'very small',
    sentence: 'A tiny ant carried a crumb many times its size.',
    wrong: ['very tall', 'very old'],
  },
  {
    word: 'cautious',
    meaning: 'careful to avoid danger',
    sentence: 'Be cautious when you cross the busy road near the market.',
    wrong: ['careless and in a hurry', 'very hungry'],
  },
  {
    word: 'curious',
    meaning: 'wanting to know or learn about something',
    sentence: 'The curious boy asked how the radio made sound.',
    wrong: ['not interested in anything', 'very tired'],
  },
  {
    word: 'honest',
    meaning: 'telling the truth; not cheating or stealing',
    sentence: 'The honest girl returned the purse she found at the bus station.',
    wrong: ['telling lies to get what you want', 'very rich'],
  },
  {
    word: 'humble',
    meaning: 'not thinking you are better than other people',
    sentence: 'Even after winning the prize, Chanda stayed humble.',
    wrong: ['proud and showing off', 'very angry'],
  },
  {
    word: 'diligent',
    meaning: 'working hard and carefully',
    sentence: 'The diligent learner finished all her homework before playing.',
    wrong: ['lazy and slow to start', 'very funny'],
  },
  {
    word: 'anxious',
    meaning: 'worried or nervous',
    sentence: 'Mutale felt anxious on the morning of the Grade 7 examination.',
    wrong: ['calm and relaxed', 'very proud'],
  },
  {
    word: 'grateful',
    meaning: 'feeling thankful',
    sentence: 'We were grateful to the teacher who stayed late to help us.',
    wrong: ['feeling angry', 'feeling sleepy'],
  },
  {
    word: 'furious',
    meaning: 'very angry',
    sentence: 'The farmer was furious when the goats ate his cabbages.',
    wrong: ['very pleased', 'very cold'],
  },
  {
    word: 'cheerful',
    meaning: 'happy and in a good mood',
    sentence: 'Our cheerful driver sang all the way to Kabwe.',
    wrong: ['sad and quiet', 'very strict'],
  },
  {
    word: 'stubborn',
    meaning: 'not willing to change your mind',
    sentence: 'The stubborn donkey would not move across the bridge.',
    wrong: ['quick to agree with others', 'very weak'],
  },
  {
    word: 'obedient',
    meaning: 'doing what you are told',
    sentence: 'The obedient puppy sat down when Bwalya called it.',
    wrong: ['refusing to follow rules', 'very noisy'],
  },
  {
    word: 'hospitable',
    meaning: 'friendly and welcoming to visitors',
    sentence: 'Our hospitable aunt cooked nshima and chicken for every guest.',
    wrong: ['unfriendly to strangers', 'feeling sick'],
  },
  {
    word: 'patient',
    meaning: 'able to wait calmly without getting upset',
    sentence: 'Be patient in the queue at the bank; your turn will come.',
    wrong: ['in a hurry and easily upset', 'very clever'],
  },
  {
    word: 'accurate',
    meaning: 'correct and exact',
    sentence: 'Use a ruler so that your measurements are accurate.',
    wrong: ['full of mistakes', 'very colourful'],
  },
  {
    word: 'essential',
    meaning: 'very important and needed',
    sentence: 'Clean water is essential for good health.',
    wrong: ['not needed at all', 'very funny'],
  },
  {
    word: 'obvious',
    meaning: 'easy to see or understand',
    sentence: 'It was obvious that it would rain because the sky was black.',
    wrong: ['hidden and hard to find', 'very boring'],
  },
  {
    word: 'temporary',
    meaning: 'lasting only for a short time',
    sentence: 'The class used a temporary shelter while the new block was built.',
    wrong: ['lasting for ever', 'very beautiful'],
  },
  {
    word: 'permanent',
    meaning: 'lasting for a very long time or for ever',
    sentence: 'Write the name in permanent ink so it will not wash off.',
    wrong: ['lasting only a few minutes', 'very light'],
  },
  {
    word: 'ignore',
    meaning: 'to pay no attention to something',
    sentence: 'Do not ignore the warning signs near the electric pylon.',
    wrong: ['to listen very carefully', 'to repair something broken'],
  },
  {
    word: 'predict',
    meaning: 'to say what will happen before it happens',
    sentence: 'The weather office can predict when the rains will start.',
    wrong: ['to forget what happened', 'to build something new'],
  },
  {
    word: 'examine',
    meaning: 'to look at something very closely',
    sentence: 'The nurse will examine your arm to see if it is broken.',
    wrong: ['to throw something away', 'to run very fast'],
  },
  {
    word: 'compare',
    meaning: 'to look at how things are the same or different',
    sentence: 'Compare the prices at both shops before you buy the shoes.',
    wrong: ['to break into small pieces', 'to keep a secret'],
  },
  {
    word: 'gather',
    meaning: 'to bring or come together in one place',
    sentence: 'The villagers gather under the big tree for meetings.',
    wrong: ['to run away in different directions', 'to fall asleep'],
  },
  {
    word: 'celebrate',
    meaning: 'to do something enjoyable for a special day',
    sentence: 'We celebrate Independence Day on 24 October.',
    wrong: ['to feel sorry about something', 'to clean the house'],
  },
  {
    word: 'rescue',
    meaning: 'to save someone from danger',
    sentence: 'Fishermen helped to rescue the people when the boat sank.',
    wrong: ['to put someone in danger', 'to teach a lesson'],
  },
  {
    word: 'appreciate',
    meaning: 'to be thankful for something and value it',
    sentence: 'I appreciate the help my brother gives me with fractions.',
    wrong: ['to dislike something strongly', 'to lose something'],
  },
  {
    word: 'encourage',
    meaning: 'to give someone hope or confidence to do something',
    sentence: 'Our coach would encourage us even when we lost a match.',
    wrong: ['to make someone give up', 'to pay someone money'],
  },
  {
    word: 'mature',
    meaning: 'fully grown or behaving like a sensible adult',
    sentence: 'The prefect was very mature for a Grade 7 learner.',
    wrong: ['very young and silly', 'very short'],
  },
]
