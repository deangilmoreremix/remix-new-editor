/**
 * Test lines for the full Supertonic grid (every language x every preset voice). One natural sentence per language written the way a native
 * speaker would say it, each with a NAME (Anna), a NUMBER (3, written as a digit so the model's own number handling is tested) and a
 * PUNCTUATION case (a comma, a full stop and a question mark in that language's own form). `spoken` is the same line with the number
 * written out in words: Whisper may write either, so the check takes the better of the two agreements. Not a translation memory: used only
 * by scripts/speech-live/voiceMatrix.mjs --grid and its report.
 */
export const GRID_LINES = {
  en: { text: 'Hello Anna, the meeting starts in 3 minutes. Are you ready?', spoken: 'Hello Anna, the meeting starts in three minutes. Are you ready?' },
  es: { text: 'Hola Anna, la reunión empieza en 3 minutos. ¿Estás lista?', spoken: 'Hola Anna, la reunión empieza en tres minutos. ¿Estás lista?' },
  fr: { text: 'Bonjour Anna, la réunion commence dans 3 minutes. Êtes-vous prête ?', spoken: 'Bonjour Anna, la réunion commence dans trois minutes. Êtes-vous prête ?' },
  de: { text: 'Hallo Anna, das Treffen beginnt in 3 Minuten. Bist du bereit?', spoken: 'Hallo Anna, das Treffen beginnt in drei Minuten. Bist du bereit?' },
  it: { text: 'Ciao Anna, la riunione inizia tra 3 minuti. Sei pronta?', spoken: 'Ciao Anna, la riunione inizia tra tre minuti. Sei pronta?' },
  pt: { text: 'Olá Anna, a reunião começa em 3 minutos. Você está pronta?', spoken: 'Olá Anna, a reunião começa em três minutos. Você está pronta?' },
  nl: { text: 'Hallo Anna, de vergadering begint over 3 minuten. Ben je klaar?', spoken: 'Hallo Anna, de vergadering begint over drie minuten. Ben je klaar?' },
  sv: { text: 'Hej Anna, mötet börjar om 3 minuter. Är du redo?', spoken: 'Hej Anna, mötet börjar om tre minuter. Är du redo?' },
  da: { text: 'Hej Anna, mødet begynder om 3 minutter. Er du klar?', spoken: 'Hej Anna, mødet begynder om tre minutter. Er du klar?' },
  fi: { text: 'Hei Anna, kokous alkaa 3 minuutin kuluttua. Oletko valmis?', spoken: 'Hei Anna, kokous alkaa kolmen minuutin kuluttua. Oletko valmis?' },
  pl: { text: 'Cześć Anna, spotkanie zaczyna się za 3 minuty. Jesteś gotowa?', spoken: 'Cześć Anna, spotkanie zaczyna się za trzy minuty. Jesteś gotowa?' },
  uk: { text: 'Привіт, Анно, зустріч почнеться за 3 хвилини. Ти готова?', spoken: 'Привіт, Анно, зустріч почнеться за три хвилини. Ти готова?' },
  ru: { text: 'Здравствуйте, Анна, встреча начнётся через 3 минуты. Вы готовы?', spoken: 'Здравствуйте, Анна, встреча начнётся через три минуты. Вы готовы?' },
  ro: { text: 'Bună, Anna, ședința începe în 3 minute. Ești gata?', spoken: 'Bună, Anna, ședința începe în trei minute. Ești gata?' },
  hu: { text: 'Szia Anna, a megbeszélés 3 perc múlva kezdődik. Készen állsz?', spoken: 'Szia Anna, a megbeszélés három perc múlva kezdődik. Készen állsz?' },
  bg: { text: 'Здравей, Анна, срещата започва след 3 минути. Готова ли си?', spoken: 'Здравей, Анна, срещата започва след три минути. Готова ли си?' },
  cs: { text: 'Ahoj Anno, schůzka začíná za 3 minuty. Jsi připravená?', spoken: 'Ahoj Anno, schůzka začíná za tři minuty. Jsi připravená?' },
  sk: { text: 'Ahoj Anna, stretnutie sa začína o 3 minúty. Si pripravená?', spoken: 'Ahoj Anna, stretnutie sa začína o tri minúty. Si pripravená?' },
  hr: { text: 'Bok Anna, sastanak počinje za 3 minute. Jesi li spremna?', spoken: 'Bok Anna, sastanak počinje za tri minute. Jesi li spremna?' },
  sl: { text: 'Živjo Anna, sestanek se začne čez 3 minute. Si pripravljena?', spoken: 'Živjo Anna, sestanek se začne čez tri minute. Si pripravljena?' },
  et: { text: 'Tere Anna, koosolek algab 3 minuti pärast. Kas oled valmis?', spoken: 'Tere Anna, koosolek algab kolme minuti pärast. Kas oled valmis?' },
  lv: { text: 'Sveika, Anna, sapulce sākas pēc 3 minūtēm. Vai esi gatava?', spoken: 'Sveika, Anna, sapulce sākas pēc trīs minūtēm. Vai esi gatava?' },
  lt: { text: 'Sveika, Anna, susitikimas prasideda po 3 minučių. Ar esi pasiruošusi?', spoken: 'Sveika, Anna, susitikimas prasideda po trijų minučių. Ar esi pasiruošusi?' },
  el: { text: 'Γεια σου Άννα, η συνάντηση ξεκινά σε 3 λεπτά. Είσαι έτοιμη;', spoken: 'Γεια σου Άννα, η συνάντηση ξεκινά σε τρία λεπτά. Είσαι έτοιμη;' },
  ja: { text: 'こんにちは、アンナさん。会議は3分後に始まります。準備はいいですか？', spoken: 'こんにちは、アンナさん。会議は三分後に始まります。準備はいいですか？' },
  ko: { text: '안녕하세요, 안나 님. 회의는 3분 후에 시작됩니다. 준비되셨나요?', spoken: '안녕하세요, 안나 님. 회의는 삼 분 후에 시작됩니다. 준비되셨나요?' },
  hi: { text: 'नमस्ते अन्ना, बैठक 3 मिनट में शुरू होगी। क्या आप तैयार हैं?', spoken: 'नमस्ते अन्ना, बैठक तीन मिनट में शुरू होगी। क्या आप तैयार हैं?' },
  id: { text: 'Halo Anna, rapat dimulai dalam 3 menit. Apakah Anda sudah siap?', spoken: 'Halo Anna, rapat dimulai dalam tiga menit. Apakah Anda sudah siap?' },
  vi: { text: 'Xin chào Anna, cuộc họp bắt đầu sau 3 phút nữa. Bạn đã sẵn sàng chưa?', spoken: 'Xin chào Anna, cuộc họp bắt đầu sau ba phút nữa. Bạn đã sẵn sàng chưa?' },
  ar: { text: 'مرحبا آنا، يبدأ الاجتماع بعد 3 دقائق. هل أنت مستعدة؟', spoken: 'مرحبا آنا، يبدأ الاجتماع بعد ثلاث دقائق. هل أنت مستعدة؟' },
  tr: { text: 'Merhaba Anna, toplantı 3 dakika sonra başlıyor. Hazır mısın?', spoken: 'Merhaba Anna, toplantı üç dakika sonra başlıyor. Hazır mısın?' },
};

/** Longer scripts (more than 300 characters, several sentences, no digits) so the model's chunking and joining is exercised in the real engine. */
export const LONG_LINES = {
  ja: 'こんにちは、アンナさん。本日はご利用いただき、誠にありがとうございます。今回の動画は、あなたとご家族のために特別に作られました。屋根の点検では、まず全体の状態を確認し、傷んでいる部分を丁寧に写真で記録します。その後、必要な修理の内容と費用について、わかりやすくご説明いたします。ご不明な点がございましたら、いつでもお気軽にお問い合わせください。今月中にご連絡いただければ、無料で見積もりをお作りします。私たちは、お客様の大切なお住まいを長く守るために、誠実に対応することをお約束します。工事が終わった後も、定期的に点検にうかがい、小さな変化にも早めに気づけるようにいたします。どうぞ安心してお任せください。',
  hi: 'नमस्ते अन्ना, हमारी सेवा चुनने के लिए आपका बहुत धन्यवाद। यह वीडियो आपके और आपके परिवार के लिए खास तौर पर बनाया गया है। छत की जाँच में हम सबसे पहले पूरी स्थिति देखते हैं और खराब हिस्सों की साफ तस्वीरें लेते हैं। इसके बाद हम ज़रूरी मरम्मत और उसकी लागत के बारे में आसान भाषा में समझाते हैं। अगर आपके मन में कोई सवाल हो, तो कृपया बिना झिझक हमसे संपर्क करें। इस महीने के अंत तक संपर्क करने पर हम आपको मुफ़्त अनुमान देंगे।',
  ar: 'مرحبا آنا، شكرا جزيلا لاختيارك خدماتنا. تم إعداد هذا الفيديو خصيصا لك ولعائلتك. في فحص السقف نبدأ أولا بمراجعة الحالة العامة ثم نلتقط صورا واضحة للأجزاء المتضررة. بعد ذلك نشرح لك الإصلاحات اللازمة وتكلفتها بلغة بسيطة. إذا كان لديك أي سؤال فلا تتردد في التواصل معنا في أي وقت. وإذا اتصلت بنا قبل نهاية هذا الشهر فسنقدم لك تقديرا مجانيا. نعدك بحماية منزلك لسنوات طويلة بكل أمانة.',
  ko: '안녕하세요, 안나 님. 저희 서비스를 선택해 주셔서 진심으로 감사드립니다. 이 영상은 고객님과 가족분들을 위해 특별히 만들어졌습니다. 지붕 점검에서는 먼저 전체 상태를 확인하고 손상된 부분을 선명한 사진으로 기록합니다. 그다음 필요한 수리 내용과 비용을 쉽게 설명해 드립니다. 궁금한 점이 있으시면 언제든지 편하게 문의해 주세요. 이번 달 안에 연락해 주시면 무료 견적을 만들어 드리겠습니다. 소중한 집을 오래도록 지켜 드리겠다고 약속드립니다. 공사가 끝난 뒤에도 정기적으로 방문하여 작은 변화라도 일찍 발견할 수 있도록 살펴 드리겠습니다.',
  de: 'Hallo Anna, vielen Dank, dass Sie sich für unseren Service entschieden haben. Dieses Video wurde speziell für Sie und Ihre Familie erstellt. Bei der Dachprüfung sehen wir uns zuerst den gesamten Zustand an und dokumentieren beschädigte Stellen mit klaren Fotos. Danach erklären wir Ihnen in einfachen Worten, welche Reparaturen nötig sind und was sie kosten. Wenn Sie Fragen haben, melden Sie sich jederzeit bei uns. Wenn Sie sich noch in diesem Monat melden, erstellen wir Ihnen ein kostenloses Angebot.',
};
