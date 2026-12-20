/**
 * Story Trail's reading texts: the comprehension part of the Grade 7 English
 * past papers (questions 46 to 60), copied from the published paper quizzes.
 *
 * GENERATED, then checked in. Each stage names the paper and the quiz it came
 * from (`source`, `quizId`) and keeps each question's number on that paper
 * (`n`), so any line here can be traced back and corrected at the source.
 * Paragraph and question text is copied as the quiz stores it, typing slips
 * included; `__word__` marks a word the paper underlines and `**word**` a word
 * it prints in bold. `answer` is the index of the right option, and the
 * options keep the paper's order (A to D).
 *
 * Left out on purpose: texts that are a picture, table or graph (the game has
 * no way to show them yet), texts under 120 words (exam stories run from
 * about 120 to 340 words, and the short notices are not stories), and the
 * 2020 paper, whose quiz holds no reading texts.
 *
 * The chapter, the stage order (shortest first) and each `tip` were written
 * for the game; they are not from the papers.
 *
 * `says` is the proof line the game shows after an answer: the words from the
 * text that show the right answer, copied exactly (one line, or two when the
 * answer needs both). They were chosen for the game, not set by the paper.
 * `null` marks a question the text does not answer, one that asks what the
 * learner already knows (which disease smoking causes, what fruit gives us);
 * the game says so instead of pointing at a line that is not there.
 *
 * Validated by scripts/test-story-trail.mjs.
 */

export const STORY_TRAIL_CHAPTERS = [
  { id: "short", title: "Short reads", blurb: "Exam texts of about 120 to 170 words." },
  { id: "medium", title: "Medium reads", blurb: "Exam texts of about 170 to 220 words." },
  { id: "long", title: "Long reads", blurb: "The longest exam texts, up to about 340 words." },
]

export const STORY_TRAIL_STAGES = [
  {
    id: "prisca-2023-t3",
    chapter: "short",
    source: "PRISCA mock 2023, text 3",
    quizId: "Vru6blU8ln0KpHrm7zl3",
    tip: "Read the whole text once before you look at the questions.",
    paragraphs: [
      "Bees live in colonies, usually in a hole in a tree or a box. When a wild honey bee colony becomes __overcrowded__, the queen bee and some worker bees leave together to form a new colony. The swarm of bees flies around, then __collects__ in a group on a branch of a tree. ‘Scout’ workers then set out to find a new hive. A hive is a place where bees live.",
      "In a colony, there are three types of bees: the workers are female bees who do not lay eggs; the males who are called “__drones__”, and one egg-laying female, the mother of the colony, who is called the “queen”. The queen lays the eggs but she cannot care for them.",
    ],
    questions: [
      { n: 56, question: "Bees live in a …", options: ["tree.", "colony.", "hole.", "branch."], answer: 1, says: "Bees live in colonies, usually in a hole in a tree or a box." },
      { n: 57, question: "When the colony becomes crowded, the queen leaves …", options: ["alone.", "with some worker bees.", "with one worker bee.", "with all worker bees."], answer: 1, says: "the queen bee and some worker bees leave together to form a new colony." },
      { n: 58, question: "Who finds the new hive?", options: ["A swarm of bees", "A group of bees", "Scout workers", "The queen bee"], answer: 2, says: "‘Scout’ workers then set out to find a new hive." },
      { n: 59, question: "How many types of bees are there in a colony?", options: ["One", "Two", "Three", "Four"], answer: 2, says: "In a colony, there are three types of bees" },
      { n: 60, question: "What is the synonym of the word __collects__ in the passage?", options: ["Keep", "Save", "Gather", "Scatter"], answer: 2, says: "The swarm of bees flies around, then collects in a group on a branch of a tree." },
    ],
  },
  {
    id: "prisca-2023-t1",
    chapter: "short",
    source: "PRISCA mock 2023, text 1",
    quizId: "Vru6blU8ln0KpHrm7zl3",
    tip: "A question that ends in … is an unfinished sentence. Pick the ending the text agrees with.",
    paragraphs: [
      "Kasanka National Park is situated about 39km from Serenje. This park is situated on the south-eastern fringe of the Lake Bangweulu basin. It is regarded as one of the best places on the continent to observe the sky, swamp dwelling Sitatunga. Within the park a special Sitatunga viewing site has been constructed high up in the branches of a tree.",
      "The Sitatunga is a reddish brown, unusual antelope with special hooves, which give it the ability to walk on marshy ground without sinking. It is a good swimmer too.",
      "Kasanka is also known for its huge colony of migratory straw-coloured fruit bats which can be seen most spectacularly in November and December. At dusk, an estimated one million bats fly off in search of food. They are so many that, for about 20 minutes, the sky is literally darkened by bats.",
    ],
    questions: [
      { n: 46, question: "Which national Park is on the south-eastern fringe of the Lake Bangweulu?", options: ["Serenje", "Bangweulu", "Kasanka", "Sitatunga"], answer: 2, says: "This park is situated on the south-eastern fringe of the Lake Bangweulu basin." },
      { n: 47, question: "The bats seen in the park …", options: ["live there permanently.", "are migratory birds.", "visit the park every night.", "can only be seen during day time."], answer: 1, says: "Kasanka is also known for its huge colony of migratory straw-coloured fruit bats which can be seen most spectacularly in November and December." },
      { n: 48, question: "According to the story, Sitatunga is …", options: ["a national park.", "a bat.", "an antelope.", "a viewing site."], answer: 2, says: "The Sitatunga is a reddish brown, unusual antelope with special hooves" },
      { n: 49, question: "The word __constructed__ in Paragraph 1 of the story means …", options: ["painted.", "mended.", "removed.", "built."], answer: 3, says: "Within the park a special Sitatunga viewing site has been constructed high up in the branches of a tree." },
      { n: 50, question: "What is the distance of Kasanka National Park from Serenje?", options: ["1km", "39km", "390km", "10km"], answer: 1, says: "Kasanka National Park is situated about 39km from Serenje." },
    ],
  },
  {
    id: "ecz-2019-t3",
    chapter: "short",
    source: "ECZ 2019, text 3",
    quizId: "3xcbkAH0GSFooviTv4Jz",
    tip: "For a word meaning question, find the word in the text and read the whole sentence around it.",
    paragraphs: [
      "One day when Sipho was at school, he saw one of his friends smoking something. It looked like tobacco. So, Sipho asked his friend to give him one cigarette so that he could feel the way people who smoke tobacco feel. His friend gave him one cigarette. He took a puff and started coughing. After a few minutes, Sipho started running around the school shouting and chasing other learners. Then, he started to feel dizzy and sick.",
      "The teacher came in and asked him what was wrong. He could not tell him because he was feeling dizzy and was panting. The teacher took Sipho to the clinic. At the clinic the nurse __examined__ him and told the teacher that he had smoked dagga. The following day, he felt better. He told himself never to smoke tobacco nor dagga because it made him feel sick.",
    ],
    questions: [
      { n: 56, question: "Which of the following diseases can one get by smoking cigarettes?", options: ["Asthma", "Bronchitis", "Lung cancer", "Tuberculosis"], answer: 2, says: null },
      { n: 57, question: "Sipho was taken to the clinic by his ...", options: ["father.", "friend.", "sister.", "teacher."], answer: 3, says: "The teacher took Sipho to the clinic." },
      { n: 58, question: "The nurse examined Sipho. According to this passage, what does the word **examined** mean?", options: ["Checking a person's body to find out what is wrong.", "Giving a person a test to find out if he or she has learnt something.", "Giving a person bed rest so that he or she can recover.", "Giving a person some drugs so that he or she is treated."], answer: 0, says: "At the clinic the nurse examined him and told the teacher that he had smoked dagga." },
      { n: 59, question: "After smoking, Sipho ...", options: ["went to the clinic to get examined.", "started writing the work the teacher gave them.", "started running around and shouting at other learners.", "went home to sleep because he felt dizzy."], answer: 2, says: "After a few minutes, Sipho started running around the school shouting and chasing other learners." },
      { n: 60, question: "What lesson can we learn from Sipho's behaviour after smoking dagga?", options: ["Smoking makes you know more about yourself.", "Smoking has negative effects on an individual.", "Smoking dagga makes you feel great about yourself.", "Avoid peer pressure as it leads to bad behaviour"], answer: 1, says: "He told himself never to smoke tobacco nor dagga because it made him feel sick." },
    ],
  },
  {
    id: "ecz-2023-t2",
    chapter: "short",
    source: "ECZ 2023, text 2",
    quizId: "WpeiB9MpYddsXl4NBmHc",
    tip: "Look out for names, numbers and places as you read. Many questions ask for a fact from the text.",
    paragraphs: [
      "Crocodiles are large semiaquatic reptiles that live throughout the tropics in Africa, Asia, the Americas and Australia. The crocodile has the most powerful bite ever measured for animals that are now living. For example, the saltwater crocodile found near Australia can bite nearly three times as hard as a lion or a tiger. Yet, the crocodile's jaw is also incredibly sensitive to touch even more sensitive than the human fingertip.",
      "The crocodile's jaw is covered with thousands of sense orgens. Each of the nerve endings comes out of a hole in the skull. This arrangement protects the nerve fibres in the jaw while providing sensitivity that in some spots is greater than instruments could measure. As a result, the crocodile can distinguish between food and debris in its mouth. That is also how a mother crocodile can carry her __hatchlings__ in her mouth without accidentally crushing them. The crocodile's jaw is a surprising combination of power and sensitivity.",
    ],
    questions: [
      { n: 51, question: "According to the passage, the word **hatchlings** means young animals that have recently emerged from the …", options: ["womb.", "water.", "leaves.", "eggs."], answer: 3, says: "That is also how a mother crocodile can carry her hatchlings in her mouth without accidentally crushing them." },
      { n: 52, question: "The crocodile's jaw has a high sense of …", options: ["touch.", "taste.", "smell.", "sight."], answer: 0, says: "Yet, the crocodile's jaw is also incredibly sensitive to touch even more sensitive than the human fingertip." },
      { n: 53, question: "To which group of animals does the crocodile belong?", options: ["Amphibians", "Fish", "Mammals", "Reptiles"], answer: 3, says: "Crocodiles are large semiaquatic reptiles" },
      { n: 54, question: "The text is about the crocodile's …", options: ["jaw.", "mouth.", "power.", "teeth."], answer: 0, says: "The crocodile's jaw is a surprising combination of power and sensitivity." },
      { n: 55, question: "The prefix **semi** in the word ‘semiaquatic’ means …", options: ["whole.", "two.", "one.", "half."], answer: 3, says: null },
    ],
  },
  {
    id: "ecz-2021-t2",
    chapter: "short",
    source: "ECZ 2021, text 2",
    quizId: "C0dXoNNqtwBcI2Vnvd35",
    tip: "A best title question wants what the whole text is about, not one small part of it.",
    paragraphs: [
      "The __ancient__ Chinese invented paper about 2,000 years ago. Chinese papermakers used fibre from tree barks and old rags to make paper. The art of paper making spread from China to other parts of the world about 500 years later. It finally reached Europe around 900 years ago.",
      "The invention of the printing press in the 1400s made books popular, and the demand for paper increased. All paper was handmade until 1798. That is when a Frenchman named Nicholas Robert invented a paper-making machine that could make paper in continuous rolls.",
      "Before the invention of paper, ancient people used many different surfaces for writing. They wrote on clay, wood, stone and metal. More than 4,500 years ago, the ancient Egyptians made a paper like material from a plant called papyrus. This material is used to make soft reed mats in Zambia today. Papyrus reeds were cut into flat slices, layered, soaked in water and later pressed into sheets. The English word ‘paper’, comes from the word ‘papyrus’.",
    ],
    questions: [
      { n: 51, question: "This passage is mainly about ...", options: ["sheets of fibre.", "printing press.", "papyrus reeds.", "invention of paper."], answer: 3, says: "The ancient Chinese invented paper about 2,000 years ago." },
      { n: 52, question: "Paper was invented by the ...", options: ["Chinese.", "Egyptians.", "English.", "French."], answer: 0, says: "The ancient Chinese invented paper about 2,000 years ago." },
      { n: 53, question: "The machine that could make paper in a roll was discovered by ...", options: ["a Chinese scientist named Nicholas Robert.", "a French man named Nicholas Robert.", "ancient people of Egyptian origin.", "an Egyptian man named Nicholas Robert."], answer: 1, says: "That is when a Frenchman named Nicholas Robert invented a paper-making machine that could make paper in continuous rolls." },
      { n: 54, question: "The word **ancient** in the passage means ...", options: ["civilisation.", "latest.", "new.", "old."], answer: 3, says: "The ancient Chinese invented paper about 2,000 years ago." },
      { n: 55, question: "Find the word in Paragraph 2 which has the __same meaning__ as the word **need**.", options: ["demand", "increased", "invented", "made"], answer: 0, says: "The invention of the printing press in the 1400s made books popular, and the demand for paper increased." },
    ],
  },
  {
    id: "ecz-2018-t3",
    chapter: "medium",
    source: "ECZ 2018, text 3",
    quizId: "yO9xA08vXulWMsYJVceF",
    tip: "Choose what the text says, not what you think might be true.",
    paragraphs: [
      "Moths are not liked by many people because they look ugly. When people light their rooms up at night, moths become a great nuisance as they happily swarm around the roof. If one catches them, they leave a powderly substance on the person's palms. This substance comes from their wings.",
      "If a family uses a candle, a lamp or any other homemade lighting system, moths usually put them out, leaving the family in darkness. To some people, moths are supposed to be killed at once, even to an extent of using insecticide. Early in the morning, moths are so weakened by the cold that they cannot move.",
      "People who keep chickens invite them in to feed on the moths. But how many people know that moths are useful to them?",
      "When moths lay their eggs on tree branches and twigs, they hatch into caterpillars. Caterpillars are a protein-giving food and are widely eaten in many parts of Zambia.",
      "Caterpillars are of different types. People should therefore learn to like and preserve moths as they are a source of food.",
    ],
    questions: [
      { n: 56, question: "When people light their rooms at night, moths ...", options: ["are killed by the cold.", "become a nuisance.", "knock off their roofs.", "light candles and lamps."], answer: 1, says: "When people light their rooms up at night, moths become a great nuisance as they happily swarm around the roof." },
      { n: 57, question: "Why are moths not liked by most people? They look ...", options: ["beautiful.", "colourful.", "powderly.", "ugly."], answer: 3, says: "Moths are not liked by many people because they look ugly." },
      { n: 58, question: "From the passage, we can tell that caterpillars are a source of ... food.", options: ["body building", "energy giving", "mineral rich", "vitamin"], answer: 0, says: "Caterpillars are a protein-giving food and are widely eaten in many parts of Zambia." },
      { n: 59, question: "The word '**nuisance**' in the passage has the same meaning as ...", options: ["annoying.", "colourful.", "dangerous.", "joyful."], answer: 0, says: "When people light their rooms up at night, moths become a great nuisance as they happily swarm around the roof." },
      { n: 60, question: "“People who keep chickens invite __them__ in to feed on the moths”. In this sentence, the word '**them**' refers to ...", options: ["caterpillars.", "chickens.", "moths.", "people."], answer: 1, says: "People who keep chickens invite them in to feed on the moths." },
    ],
  },
  {
    id: "ecz-2016-t3",
    chapter: "medium",
    source: "ECZ 2016, text 3",
    quizId: "svQpbuwhzBxj37bWS2So",
    tip: "Underlined words are often asked about. Slow down when you meet one.",
    paragraphs: [
      "The life cycle of a butterfly is an amazing process in nature. In just a few simple steps, a short, stubby caterpillar develops into a beautiful multi-coloured butterfly.",
      "The cycle begins when an adult butterfly lays a handful of tiny round eggs onto a leaf. Compared to humans raising their young, butterflies have such an easier job. They simply find the kind of plant their future offspring will be able to eat, lay their eggs onto it, then go on their way. When one of these eggs hatches, a larva emerges.",
      "When the larva emerges, it starts its life by eating the leaf it was born onto. It is critical that the mother butterfly lays her eggs on the type of leaf the larva will like to eat.",
      "Following the larva stage is the pupa stage. The pupa stage is one of the most magnificent stages of a butterfly's life. As soon as a larva is done growing and has reached its full length and weight, it forms itself into a pupa.",
      "Finally, when the larva has done all of its forming the adult butterfly emerges.",
    ],
    questions: [
      { n: 56, question: "What food does the larva eat?", options: ["Flower", "Leaves", "Roots", "Stem"], answer: 1, says: "When the larva emerges, it starts its life by eating the leaf it was born onto." },
      { n: 57, question: "The word **emerge** in the passage means ...", options: ["go in.", "come together.", "come out.", "change colour."], answer: 2, says: "When one of these eggs hatches, a larva emerges." },
      { n: 58, question: "What is the first stage in the life cycle of a butterfly?", options: ["Adult", "Egg", "Larva", "Pupa"], answer: 1, says: "The cycle begins when an adult butterfly lays a handful of tiny round eggs onto a leaf." },
      { n: 59, question: "A butterfly is an insect because it ...", options: ["has wings.", "has six legs.", "grows in four stages.", "feeds on leaves"], answer: 1, says: null },
      { n: 60, question: "According to the passage, the stubby caterpillar is the ... stage of a butterfly.", options: ["first", "fourth", "second", "third"], answer: 2, says: "When one of these eggs hatches, a larva emerges." },
    ],
  },
  {
    id: "ecz-2019-t2",
    chapter: "medium",
    source: "ECZ 2019, text 2",
    quizId: "3xcbkAH0GSFooviTv4Jz",
    tip: "Try each answer in the sentence before you choose.",
    paragraphs: [
      "Children often learn about the changes at puberty and sex from their peers. They hear myths that may confuse them and lead to risky behaviour. It is important that children are taught about body changes before these changes take place to avoid anxieties, teen pregnancies and risky behaviour.",
      "There are several physical changes that take place in boys and girls during puberty. These changes differ from child to child. Some experience these changes as early as 9 years old, while in others, these may delay up to the age of 14. Regardless when puberty occurs, there is need to educate children nearing their adolescence about puberty and expected behaviour.",
      "Physical changes in boys are different from those in girls. In general, girls experience rapid physical growth and often grow taller than boys of the same age. Their hips widen, pubic hair appears, their breasts begin to develop and their menstrual periods start. In boys, sex organs, pubic hair and beards grow. They also begin to have big appetites and their voices deepen. With all these developments, it is therefore important to be prepared mentally for such changes.",
    ],
    questions: [
      { n: 51, question: "Who are the best people to teach children about changes that occur at puberty?", options: ["Teachers", "Parents", "Nurses", "Friends"], answer: 1, says: null },
      { n: 52, question: "What would be the best title for this passage?", options: ["Girls and Boys", "Physical changes", "Puberty", "Risky behaviour"], answer: 2, says: "There are several physical changes that take place in boys and girls during puberty." },
      { n: 53, question: "According to the passage, physical changes at puberty occur at ... in boys and girls.", options: ["different ages", "the same ages", "the age of 9 years", "the age of 14 years"], answer: 0, says: "These changes differ from child to child. Some experience these changes as early as 9 years old, while in others, these may delay up to the age of 14." },
      { n: 54, question: "According to the passage, which of the following physical changes is common in both girls and boys?", options: ["Breasts begin to develop.", "Menstrual periods start.", "Pubic hair appears.", "The voice deepens."], answer: 2, says: ["Their hips widen, pubic hair appears, their breasts begin to develop and their menstrual periods start.", "In boys, sex organs, pubic hair and beards grow."] },
      { n: 55, question: "The word '**peers**' in the passage means ...", options: ["children.", "friends.", "parents.", "people."], answer: 1, says: "Children often learn about the changes at puberty and sex from their peers." },
    ],
  },
  {
    id: "ecz-2025-t2",
    chapter: "medium",
    source: "ECZ 2025, text 2",
    quizId: "HqwcRPisBraqE55SwEbY",
    tip: "For a lesson question, think about what happened and why it matters.",
    paragraphs: [
      "In one of the villages in Kateka Chiefdom lived a prominent farmer called Chaipa. Mr Chaipa had two wives and twelve children. Out of these children, eight were boys while four were girls. All the four girls were in primary school and were all intelligent. The oldest of the four sisters was fifteen and was in Grade Seven. Her name was Chipo.",
      "Before Chipo wrote her Grade Seven examination, her father, Mr Chaipa decided to marry her off to one of the farmers in the village who had lots of cattle. Chipo refused to be married off because she liked school very much but her parents forced her into this marriage. She cried a lot the day she was taken to the man who was to be her husband.",
      "Three days later, one of Chipo's brothers, who loved her so much reported the case to the local chief. The chief was furious and ordered the arrest of Mr Chaipa and Chipo's husband. This is how Chipo's marriage ended and she went back to school. Today, she is a doctor and a living example of survivors of early marriages.",
    ],
    questions: [
      { n: 51, question: "Why did Chipo refuse to be married off? Because she ...", options: ["hated marriage.", "liked school.", "was a doctor.", "was intelligent."], answer: 1, says: "Chipo refused to be married off because she liked school very much" },
      { n: 52, question: "How long did Chipo stay in the forced marriage?", options: ["Eight days", "Fifteen years", "Four years", "Three days"], answer: 3, says: "Three days later, one of Chipo's brothers, who loved her so much reported the case to the local chief." },
      { n: 53, question: "Mr Chaipa's type of marriage is ...", options: ["polygamy.", "polyandry.", "monogamy.", "homosexual."], answer: 0, says: "Mr Chaipa had two wives and twelve children." },
      { n: 54, question: "According to the text, early marriages are ... in Zambia.", options: ["allowed", "dangerous", "normal", "prohibited"], answer: 3, says: "The chief was furious and ordered the arrest of Mr Chaipa and Chipo's husband." },
      { n: 55, question: "As used in the passage, the word **furious** means that the chief was ...", options: ["annoyed.", "anxious.", "happy.", "surprised."], answer: 0, says: "The chief was furious and ordered the arrest of Mr Chaipa and Chipo's husband." },
    ],
  },
  {
    id: "ecz-2016-t2",
    chapter: "medium",
    source: "ECZ 2016, text 2",
    quizId: "svQpbuwhzBxj37bWS2So",
    tip: "In a long text, notice what each paragraph is about. A question may name a paragraph.",
    paragraphs: [
      "Two little boys stole a big bag of oranges from a church orchard and decided to go to a quiet place to share them equally. One of them suggested they do it from a nearby cemetery. Two oranges dropped out of the big bag as they were climbing over the cemetery gate but they did not bother to pick them up since they had enough in the bag.",
      "Few minutes later, a drunkard on his way from a bar passed near the cemetery gate and heard a voice saying, “One for me, one for you, one for me, one for you.”",
      "He immediately sobered up and ran as fast as he could to a nearby church to report his mystery to the priest. When he arrived at the church, he said to the priest, “Father, please come with me! Come and witness ghosts sharing corpses at the cemetery!”",
      "They both rushed to the cemetery gate and the voice continued, “One for me, one for you, one for me, one for you.”",
      "Suddenly, the voice stopped counting and said, “What about the two at the gate?” The two men at the gate ran away shouting, “We are not dead yet! Please spare us!”",
    ],
    questions: [
      { n: 51, question: "Why didn't the boys pick up the oranges that dropped?", options: ["The bag was heavy.", "The priest had seen them.", "They had enough in the bag.", "They were scared of the cemetery."], answer: 2, says: "they did not bother to pick them up since they had enough in the bag." },
      { n: 52, question: "Why did the drunkard run to a nearby church? To ...", options: ["guard the orchard against thieves.", "inform the priest about his mystery.", "pray to God for forgiveness.", "steal some oranges from the orchard."], answer: 1, says: "ran as fast as he could to a nearby church to report his mystery to the priest." },
      { n: 53, question: "The priest and the drunkard ran away from the cemetery because they ...", options: ["needed to change their lives.", "still wanted to live good lives.", "thought the ghosts would share them.", "wanted to tell others what they heard."], answer: 2, says: "Suddenly, the voice stopped counting and said, “What about the two at the gate?”" },
      { n: 54, question: "What nutrients do we get from the fruit mentioned in the passage.", options: ["Carbohydrates", "Fats", "Proteins", "Vitamins"], answer: 3, says: null },
      { n: 55, question: "The word **mystery** in the passage means ...", options: ["graveyard.", "stealing.", "strange.", "witness."], answer: 2, says: "ran as fast as he could to a nearby church to report his mystery to the priest." },
    ],
  },
  {
    id: "ecz-2021-t3",
    chapter: "medium",
    source: "ECZ 2021, text 3",
    quizId: "C0dXoNNqtwBcI2Vnvd35",
    tip: "Words like he, she, it and them point back to someone or something named earlier.",
    paragraphs: [
      "Once upon a time, a big lion, the King of the Forest decided that all old and powerless animals must be put to death so that no useless animal occupied the space and ate the food reserved for the young and strong ones. Following this cruel decision, all the old animals were killed mercilessly, but one clever old hare, called Kalulu, hid himself in a cave and survived this killing. One day, the big lion was sleeping. He had kept his mouth open as he had a bad cold. A long snake passing by mistook the lion’s open mouth for a hole. It entered and made itself comfortable in the lion’s throat. The lion suffered from terrible pain.",
      "Upon seeing this, the other animals felt pity for the lion and tried everything possible to help the lion but to no avail. The surviving old Kalulu heard the sad news. He made a plan and came to the lion’s __rescue__. He used a rat to make the snake come out in order to catch the rat. In this way, the lion was saved. The King of the Forest thanked the old Kalulu and realised that old animals are important. He announced that no old animal should be killed any more. From that time, all animals lived happily.",
    ],
    questions: [
      { n: 56, question: "According to the passage, what is the other name for the lion?", options: ["Father of the Lions", "Father of the Animals", "King of the Forest", "King of the Lion"], answer: 2, says: "Once upon a time, a big lion, the King of the Forest decided that all old and powerless animals must be put to death" },
      { n: 57, question: "What would be the best title of this text?", options: ["Clever Kalulu", "Clever Lion", "Clever Rat", "Clever Snake"], answer: 0, says: "He made a plan and came to the lion’s rescue." },
      { n: 58, question: "How did Kalulu survive the merciless killing of old animals? By ...", options: ["entering the lion's mouth.", "hiding in a cave.", "hiding in the forest.", "hiding in the old house."], answer: 1, says: "one clever old hare, called Kalulu, hid himself in a cave and survived this killing." },
      { n: 59, question: "What lesson can be learnt from this passage?", options: ["Everyone is important in one way or the other.", "Everyone should live happily.", "It is bad to sleep with your mouth open.", "It is good to save others."], answer: 0, says: "The King of the Forest thanked the old Kalulu and realised that old animals are important." },
      { n: 60, question: "The phrase **to no avail** in the story means ...", options: ["befitted something.", "gained less pain.", "still with pain.", "without success."], answer: 3, says: "the other animals felt pity for the lion and tried everything possible to help the lion but to no avail." },
    ],
  },
  {
    id: "ecz-2024-t2",
    chapter: "long",
    source: "ECZ 2024, text 2",
    quizId: "Jf81aNsOxVngS10aqrE2",
    tip: "When a question says not, look for the one answer that does not fit.",
    paragraphs: [
      "One day, a vegetable farmer, Mr Pangani was working in his garden. His wife and daughter were helping him to tend young plants and get rid of weeds. While Mr Pangani was working, he noticed a movement on the edge of the bushes near the vegetable garden. Out of curiosity, he stopped to watch. To his astonishment, a large tigress appeared. It hesitated and then looked straight at Mr Pangani and his family.",
      "“Quickly!” Mr Pangani shouted to his wife and daughter to run for the road.",
      "Mr Pangani picked up his large knife and turned to face the tigress. He hoped to delay the animal long enough to allow his wife and daughter to escape but he expected to be killed himself.",
      "The tigress sprang at Mr Pangani but he managed to swing his knife and hit it. Both the man and the tigress fell to the ground unconscious. Fortunately, to Mr Pangani, his friend, Mr Susu was working not far away. Mr Susu heard the noise and went to __investigate__. He was __surprised__ to see a tigress and his friend on the ground. Mr Susu picked up his friend and carried him to the road where he managed to find help from a helpful motorist who drove Mr Pangani straight to the hospital.",
      "Mr Susu informed the police. The tigress disappeared but was later hunted down and shot by a game ranger.",
      "Mr Pangani was in hospital for three months but eventually recovered.",
    ],
    questions: [
      { n: 51, question: "Why did Mr Pangani fight the tigress? He …", options: ["did not want Mr Susu to feel ashamed of him.", "knew that it was wounded and not very dangerous.", "wanted to give chance to his wife and daughter to run away.", "was too old to run to the road."], answer: 2, says: "He hoped to delay the animal long enough to allow his wife and daughter to escape but he expected to be killed himself." },
      { n: 52, question: "According to the passage, what does the word investigate mean?", options: ["Give assistance", "Find out", "Fight against", "Check on someone"], answer: 1, says: "Mr Susu heard the noise and went to investigate." },
      { n: 53, question: "A … is a person who takes care of wildlife.", options: ["driver", "farmer", "hunter", "ranger"], answer: 3, says: "The tigress disappeared but was later hunted down and shot by a game ranger." },
      { n: 54, question: "What made Mr Pangani to look at the edge of the bushes? He …", options: ["happened to see what the tigress was going to do.", "heard an unusual noise.", "wanted to protect his family.", "wanted to see what the tigress was going to do."], answer: 0, says: "While Mr Pangani was working, he noticed a movement on the edge of the bushes near the vegetable garden." },
      { n: 55, question: "What can you say about Mr Pangani according to the passage? He was a … man.", options: ["brave", "hardworking", "kind", "strong"], answer: 0, says: "Mr Pangani picked up his large knife and turned to face the tigress." },
    ],
  },
  {
    id: "ecz-2025-t3",
    chapter: "long",
    source: "ECZ 2025, text 3",
    quizId: "HqwcRPisBraqE55SwEbY",
    tip: "Some questions use what you already know, like which group an animal belongs to.",
    paragraphs: [
      "In 2019, in Wuhan City of China, a disease called coronavirus, also known as COVID 19 started. This is a disease that affects the lungs where one experiences difficulties in breathing, fever, headache, cough and body aches. In no time, this disease spread to countries like Italy, Germany, Spain, United States of America and later the entire world was at war with it. COVID 19 has claimed thousands of people through death.",
      "Zambia recorded its first coronavirus case in March, 2020. Since then, it has also suffered the impact of the disease as cases have kept on increasing. However, the Ministry of Health is working round the clock to make sure that the Zambian citizens are protected from this ravaging disease. The infected are hospitalised and given medicines. Patients who are severely hit are put on oxygen machines to aid their breathing.",
      "As a way of preventing further spread of the disease, the World Health Organisation (WHO) together with other health bodies advise people to mask up, wash hands frequently with soap, avoid crowded places and keep at least a distance of one metre away for the next person when in public places. Where members of the public are following the preventive measures given by health workers, a reduction in cases is noted.",
      "The other direction the world has taken in order to fight COVID 19 is through vaccination. A good number of vaccines have been made and countries around the world, Zambia inclusive, have vaccinated their citizens. It is said that those that are vaccinated will not experience severe attacks in case the disease infects them. However, whether vaccinated or not, the above mentioned preventive measures should continue to be followed until such a time when the world is going to win the battle with no single case of the disease anywhere.",
    ],
    questions: [
      { n: 56, question: "The first country to record COVID 19 in the world was ...", options: ["Spain.", "Italy.", "Germany.", "China."], answer: 3, says: "In 2019, in Wuhan City of China, a disease called coronavirus, also known as COVID 19 started." },
      { n: 57, question: "Which one of the following measures can prevent further spread of coronavirus?", options: ["Washing hands frequently with soap.", "Putting patients on oxygen machines.", "Noting a reduction in cases.", "Being in places that are overcrowded."], answer: 0, says: "advise people to mask up, wash hands frequently with soap, avoid crowded places" },
      { n: 58, question: "Why are patients that are severely attacked put on oxygen machines? In order to ...", options: ["make them wake up early.", "make them sleep well.", "make them feel comfortable.", "help them breathe."], answer: 3, says: "Patients who are severely hit are put on oxygen machines to aid their breathing." },
      { n: 59, question: "According to the passage, __working round the clock__ means that health workers work ...", options: ["all the time.", "once in a week.", "when they are free.", "with clocks on their wrists."], answer: 0, says: "the Ministry of Health is working round the clock to make sure that the Zambian citizens are protected from this ravaging disease." },
      { n: 60, question: "The best title for the passage is ...", options: ["Causes of Coronavirus.", "Coronavirus.", "Coronavirus in China.", "Prevention of Coronavirus."], answer: 1, says: "In 2019, in Wuhan City of China, a disease called coronavirus, also known as COVID 19 started." },
    ],
  },
  {
    id: "ecz-2023-t1",
    chapter: "long",
    source: "ECZ 2023, text 1",
    quizId: "WpeiB9MpYddsXl4NBmHc",
    tip: "Stories often ask about order: what happened first, next and last.",
    paragraphs: [
      "Once upon a time, the grandson of a headman developed a bad cough. The people saw that the boy's life was in danger and so, they called in a witchdoctor to cure him. He went into the parents' hut and carried the boy outside to where he had left the tail of a hyena and a small calabash. After laying the boy down on the ground, the witchdoctor chewed some roots and then began to dance round the child, spitting on his face and chest. Suddenly, he sat down beside him and whispered, \"A witch\" repeating it many times.",
      "Then he picked the boy up, gave him back to the mother and took the small calabash balancing it in his left hand. He told the boy's parents that the calabash could speak and that it would tell him the cause of the illness. He shook it in his right hand and began to sing. As he sang, the people who watched him could see his left hand __quivering__. Then he asked the calabash to speak. To the astonishment of the onlookers, it did! The people did not understand what it said but they heard a sound apparently coming from the calabash. It was like the sound which is made by a young baby when it is learning to speak but cannot pronounce its words properly.",
      "When the witchdoctor was satisfied that all the people believed him, he said, \"What the calabash has told me is this, 'I am your ancestor, Kaulu. I am angry with you because you did not give me some beer. Give me some or I shall kill the boy. Yes, I want some beer.\"",
      "The people believed this, quickly produced the necessary beer and offered it on the grave of Kaulu. Almost immediately, the boy recovered and the people thought that this was because of their offering.",
    ],
    questions: [
      { n: 46, question: "According to the text, why was ancestor Kaulu angry with the villagers? They …", options: ["bewitched the boy.", "did not give him some beer.", "did not understand what the calabash said.", "offered him some beer."], answer: 1, says: "I am angry with you because you did not give me some beer." },
      { n: 47, question: "Which of the following was not done by the witchdoctor in the process of helping the boy?", options: ["Carrying him outside.", "Dancing around him.", "Giving him medicine.", "Spitting on his face."], answer: 2, says: "After laying the boy down on the ground, the witchdoctor chewed some roots and then began to dance round the child, spitting on his face and chest." },
      { n: 48, question: "According to the text, it can be concluded that the boy was sick because …", options: ["he was bewitched.", "the ancestor was angry.", "the witchdoctor danced around him.", "they did not give him beer."], answer: 1, says: "I am angry with you because you did not give me some beer. Give me some or I shall kill the boy." },
      { n: 49, question: "Rephrase the following based on the text: the word **quivering** means …", options: ["jumping fast.", "jumping slowly.", "shaking slightly.", "shaking very fast."], answer: 2, says: "As he sang, the people who watched him could see his left hand quivering." },
      { n: 50, question: "The primary traditional use of calabashes, as mentioned in the text, is as …", options: ["containers.", "drums.", "plates.", "pots."], answer: 0, says: null },
    ],
  },
  {
    id: "ecz-2018-t2",
    chapter: "long",
    source: "ECZ 2018, text 2",
    quizId: "yO9xA08vXulWMsYJVceF",
    tip: "Take your time. In the exam, the three texts are worth 15 of the 60 marks.",
    paragraphs: [
      "When Sipho came to my class, he was nearly seven years old. Within two weeks of starting school, he was already proving to be difficult in class. He was playful, often teased other children and disturbed them in class. He refused to write anything and always lost his pencils.",
      "One day, he was sitting on the carpet with the rest of the class. I asked some children in the class to tell me their news. Sipho wanted to talk but I did not let him have a turn that day. At the end of the session, everybody had to go back to their desks and draw a picture about some news. Sipho refused to return to his desk.",
      "When I repeated my instruction, he pretended that he did not understand me. When I went over to him to lead him back to his seat, he ran away, racing through the class laughing at me. I got very angry and told him to be back in his seat by the count of three. I counted to three but he was still running around laughing.",
      "Although I was angry, I did not want to hit him. However, I felt degraded at the thought of chasing Sipho in front of all other children. All these feelings made me react in a personal way. The next time Sipho came close to me, I grabbed him and pushed him out of the classroom. Once Sipho was outside, I closed the door. He made a lot of noise such that everybody in the school knew what was going on.",
      "Eventually, the head teacher came around and asked what had happened. She then took Sipho to her office and spoke to him, trying to find out why he was so troublesome. In the end, Sipho had to apologise to me before he was allowed back into my class. I was so grateful that the head teacher was so supportive, but deep inside I felt like a failure.",
    ],
    questions: [
      { n: 51, question: "The person who narrated this story was ...", options: ["the class teacher.", "the headteacher.", "a learner in Sipho's class.", "Sipho himself."], answer: 0, says: "When Sipho came to my class, he was nearly seven years old." },
      { n: 52, question: "Before he was allowed back into class, Sipho was made to ...", options: ["apologise to the headteacher.", "apologise to the teacher.", "apologise to the whole class.", "do a punishment."], answer: 1, says: "In the end, Sipho had to apologise to me before he was allowed back into my class." },
      { n: 53, question: "'To grab someone' is to ...", options: ["punish him or her.", "push him or her.", "get hold of him or her.", "beat him or her."], answer: 2, says: "The next time Sipho came close to me, I grabbed him and pushed him out of the classroom." },
      { n: 54, question: "According to the passage, Sipho was ...", options: ["afraid of the teacher.", "a lazy boy.", "chasing the teacher.", "not afraid of the teacher."], answer: 3, says: "When I went over to him to lead him back to his seat, he ran away, racing through the class laughing at me." },
      { n: 55, question: "When the class was sitting on the carpet ...", options: ["no one was allowed to talk.", "some children were asked to talk.", "only Sipho was allowed to talk.", "everyone was allowed to talk except Sipho."], answer: 1, says: "I asked some children in the class to tell me their news." },
    ],
  },
  {
    id: "ecz-2024-t1",
    chapter: "long",
    source: "ECZ 2024, text 1",
    quizId: "Jf81aNsOxVngS10aqrE2",
    tip: "If two answers look right, go back to the text and find the exact line.",
    paragraphs: [
      "If you were a fish, one of the last birds you would want to see flying overhead is a hungry osprey. These majestic birds of prey are average two feet in length and may have an incredible six-foot wingspan. These enormous predators are also equipped with long, sharp talons for __snagging__ a meal swimming in the water below.",
      "Ospreys, also known as fish hawks or fishing eagles, have short, hooked beaks and wings that taper to rounded tips. Their colouring ranges from white to dark brown. The white feathers on the ospreys’ heads look like little caps and their wings include a mixture of white and dark brown feathers. Their chests, bellies and chins are white and their tails are marked with several white bands or stripes. Ospreys in flight are easy to identify, thanks to their distinctive plumage or feathers. Not surprisingly, these birds are related to eagles, hawks and even vultures. They can live a long time; the average lifespan in the wild is 18 years. The oldest known osprey lived to be 25 years old.",
      "Ospreys are designed to fly fast and dive at amazing speeds. Soaring one hundred feet above the water, their sharp eyes watch the surface carefully for any tell-tale signs of fish. Ospreys hover over the water and wait for some indication of activity. Once prey is spotted, the birds fold their wings to their sides and begin a steep dive, plunging nearly straight down at blazing speeds. Usually, ospreys hit the water feet first, plunging completely underwater to catch their food. Water sprays in all directions as the birds reach under water to grab fish. They have been seen diving as much as three feet underwater to capture their prey! Once a fish has been snagged in its sharp claws, an osprey soars back up into the sky, pausing in flight just long enough to shake the water from its feathers before flying away to enjoy its meal. To help ospreys hold on to their catch, each of their feet has a __unique__ front toe.",
    ],
    questions: [
      { n: 46, question: "According to the passage, what is the other name for ospreys?", options: ["Enormous predators", "Fishing eagles", "Majestic birds", "Swimming bird"], answer: 1, says: "Ospreys, also known as fish hawks or fishing eagles, have short, hooked beaks" },
      { n: 47, question: "The word snagged in the text means …", options: ["caught.", "hanged.", "hugged.", "picked."], answer: 0, says: "Once a fish has been snagged in its sharp claws, an osprey soars back up into the sky" },
      { n: 48, question: "Why are ospreys equipped with long sharp talons? For …", options: ["swimming.", "spotting preys.", "snagging a meal.", "flying overhead."], answer: 2, says: "These enormous predators are also equipped with long, sharp talons for snagging a meal swimming in the water below." },
      { n: 49, question: "The word unique in the text means …", options: ["same.", "similar.", "special.", "usual."], answer: 2, says: "To help ospreys hold on to their catch, each of their feet has a unique front toe." },
      { n: 50, question: "What is the main purpose of Paragraph 2? To …", options: ["compare ospreys to other birds.", "describe the appearance of ospreys.", "discuss the life span of ospreys.", "explain how ospreys protect their young."], answer: 1, says: "Their colouring ranges from white to dark brown." },
    ],
  },
]
