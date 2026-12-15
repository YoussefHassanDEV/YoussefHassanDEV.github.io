// ✏️ EDIT THIS FILE to make the gift yours. Nothing else needs changing.

export const CONFIG = {
  // Her name: shown on the home screen and floating above the flower.
  // Use one string ('Olena') or one per language like below.
  herName: { en: 'Vladislava', uk: 'Владислава', ar: 'فلاديسلافا' },

  // Her cats: the cow-patterned one, the black one and the orange one.
  cats: {
    cow: { en: 'Lola', uk: 'Лола', ar: 'لولا' },
    black: { en: 'Bubu', uk: 'Бубу', ar: 'بوبو' },
    orange: { en: 'Tutu', uk: 'Туту', ar: 'توتو' },
  },

  // How you look in the game: you wait for her under the big tree at the end.
  you: { shirt: '#f4f1ea', trousers: '#2b3a55', hair: '#0e0b0a', beard: true, skin: '#c9946b', shoes: '#3a2a22' },

  // How she looks in the game.
  her: { hair: '#8a3b1f', dress: '#e0457b', skin: '#f3c9a8' },

  // Our story: memory stops along a path to the big tree. Add a photo and/or a date to any of them.
  story: [
    {
      icon: 'plane', date: '', photo: 'photos/story-1.jpg',
      en: 'The first time we met: at the airport. ✈️',
      uk: 'Наша перша зустріч: в аеропорту. ✈️',
      ar: 'أول لقاء بيننا: في المطار. ✈️',
    },
    {
      icon: 'pyramids', date: '', photo: 'photos/story-2.jpg',
      en: 'Our day at the Pyramids. 🐪',
      uk: 'Наш день біля пірамід. 🐪',
      ar: 'يومنا عند الأهرامات. 🐪',
    },
    {
      icon: 'castle', date: '', photo: 'photos/story-3.jpg',
      en: 'Qaitbay Citadel in Alexandria, by the sea. 🌊',
      uk: 'Цитадель Кайтбей в Александрії, біля моря. 🌊',
      ar: 'قلعة قايتباي في الإسكندرية، على البحر. 🌊',
    },
  ],

  // Your name, signed under the letter.
  from: { en: 'Youssef', uk: 'Юсеф', ar: 'يوسف' },

  // Language the site opens in: 'en', 'uk' or 'ar'. She can switch at the top.
  defaultLanguage: 'en',

  // Put your song in the music folder with this exact name.
  // Set to '' to hide the music button.
  music: 'music/song.mp3',

  // One glowing flower is hidden in the garden for each message.
  // Add or remove items to change how many she has to find.
  // photo is optional: put the image in the photos folder and write its name here.
  // If the file isn't there, the card simply shows without a photo.
  // These are sample messages. Replace them with your own words.
  messages: [
    {
      photo: 'photos/1.jpg',
      en: 'The first time I saw you, the whole world got quieter.',
      uk: 'Коли я вперше тебе побачив, увесь світ затих.',
      ar: 'أول مرة رأيتكِ، صار العالم كله أهدأ.',
    },
    {
      photo: 'photos/2.jpg',
      en: 'Your laugh is my favourite sound.',
      uk: 'Твій сміх — мій улюблений звук.',
      ar: 'ضحكتكِ أحب صوت إلى قلبي.',
    },
    {
      photo: 'photos/3.jpg',
      en: 'Every ordinary day is better because you are in it.',
      uk: 'Кожен звичайний день кращий, бо в ньому є ти.',
      ar: 'كل يوم عادي يصبح أجمل لأنكِ فيه.',
    },
    {
      photo: 'photos/4.jpg',
      en: 'Thank you for choosing me, every single day.',
      uk: 'Дякую, що обираєш мене щодня.',
      ar: 'شكرًا لأنكِ تختارينني كل يوم.',
    },
    {
      photo: 'photos/5.jpg',
      en: "Home isn't a place. It's you.",
      uk: 'Дім — це не місце. Це ти.',
      ar: 'البيت ليس مكانًا، البيت هو أنتِ.',
    },
    {
      photo: 'photos/6.jpg',
      en: "I'd marry you again tomorrow.",
      uk: 'Я б одружився з тобою знову хоч завтра.',
      ar: 'لو عاد بي الزمن لتزوجتكِ من جديد.',
    },
    {
      photo: 'photos/7.jpg',
      en: 'This is only the beginning of our story.',
      uk: 'Це лише початок нашої історії.',
      ar: 'هذه مجرد بداية حكايتنا.',
    },
  ],

  // The letter she sees after finding every flower. Sample text: write your own.
  letter: {
    en: `My love,

I built this little world because words never feel big enough. So I asked every language I could find to help me say it, 50,000 times.

Thank you for your patience, your laugh and your courage. Thank you for choosing this life with me.

Wherever we go next, my home is wherever you are.`,
    uk: `Моя кохана,

Я створив цей маленький світ, бо слів ніколи не вистачає. Тож я попросив усі мови, які знайшов, допомогти мені сказати це — 50 000 разів.

Дякую тобі за твоє терпіння, твій сміх і твою сміливість. Дякую, що обрала це життя зі мною.

Куди б ми не вирушили далі, мій дім там, де ти.`,
    ar: `حبيبتي،

صنعتُ هذا العالم الصغير لأن الكلمات لا تكفي أبدًا. فطلبتُ من كل اللغات التي وجدتها أن تساعدني على قولها، ٥٠٬٠٠٠ مرة.

شكرًا على صبركِ، وضحكتكِ، وشجاعتكِ. شكرًا لأنكِ اخترتِ هذه الحياة معي.

أينما ذهبنا بعد ذلك، بيتي هو حيث تكونين.`,
  },
};
