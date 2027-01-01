import type { Audience } from '../lib/audience';
import { pilotLink } from '../lib/plan';

type T = (en: string, hinglish: string) => string;
type Pair = string[];

export type LandingCopy = {
  title: string;
  what: string;
  headline: string;
  lead: string;
  tags: string;
  stepsTitle: string;
  steps: Pair[];
  featuresTitle: string;
  features: Pair[];
  pilot: { title: string; lead: string; cards: Array<{ name: string; lines: string[] }>; action: string; link: string; missing: string };
  answers: Pair[];
  closeTitle: string;
};

/** The words that differ between the three homepages. Everything else on them is shared. */
export function landingCopy(audience: Audience, t: T, isUs: boolean): LandingCopy {
  const whatIsIt: Pair =
  [
      t('What is Mempa?', 'Mempa kya hai?'),
      t(
        'A reading companion you use in your browser. It has an AI voice you can talk to, and it helps you read a little every day and remember it. It is not a person.',
        'Browser mein chalne wala reading companion. Ismein ek AI voice hai jisse aap baat kar sakte ho. Roz thoda padhne aur yaad rakhne mein madad karti hai. Yeh koi insaan nahi hai.',
      ),
    ];
  const camera: Pair =
    [
      t('Do I need the camera?', 'Kya camera zaroori hai?'),
      t(
        'No. Mempa uses it only if your browser allows it. You can turn it off for one session or for good, and reading works the same.',
        'Nahi. Browser allow kare tabhi use hota hai. Ek session ke liye ya hamesha ke liye band kar sakte ho, padhna waise hi chalega.',
      ),
    ];
  const calendar: Pair =
    [
      t('How will I remember to read?', 'Padhna yaad kaise rahega?'),
      t(
        'Add your reading times to Google, Apple or Outlook calendar. Each reminder has a link that opens your book. App and email reminders are coming.',
        'Reading time Google, Apple ya Outlook calendar mein daalo. Har reminder mein link hota hai jo book kholta hai. App aur email reminders jaldi aa rahe hain.',
      ),
    ];
  const sharedFeatures: Pair[] = [
    [
      t('Ask the doubt when you have it', 'Doubt aate hi poochho'),
      t('Ask what a line means, by voice or text, without leaving the page. Say “explain that again” as often as you need.', 'Page chhode bina, bol kar ya likh kar poochho. Jitni baar chaho bolo “phir se samjhao”.'),
    ],
    [
      t('Revision comes back on time', 'Revision sahi time par'),
      t('A weak answer comes back the next day. What you know well waits longer.', 'Kamzor jawab agle din phir aata hai. Jo achhe se yaad hai, woh der se.'),
    ],
    [
      t('Told honestly when you are wrong', 'Galat ho toh saaf batati hai'),
      t('Your answer is compared with the text itself, so “almost right” is not counted as right.', 'Jawab text se milaya jaata hai, isliye “lagbhag sahi” ko sahi nahi maana jaata.'),
    ],
    [
      t('Easy to pick up after a break', 'Break ke baad bhi aasaan'),
      t('Miss a day and the plan moves with you. After a few days away, the next session is shorter and starts where you stopped.', 'Ek din chhoot jaaye toh plan khud badal jaata hai. Kuch din ka break ho toh agla session chhota hota hai, aur wahin se shuru jahan chhoda tha.'),
    ],
  ];

  if (audience === 'schools') {
    return {
      title: t('Mempa for schools', 'Schools ke liye Mempa'),
      what: isUs ? t('For schools, grades 9 to 12', 'Schools ke liye, grade 9 se 12') : t('For schools, classes 9 to 12', 'Schools ke liye, class 9 se 12'),
      headline: t('Students who read the chapter, and can explain it', 'Students jo chapter padhein, aur samjha bhi sakein'),
      lead: t(
        'Mempa helps a student read the textbook in short sessions at home. Then it asks them to explain it in their own words, and checks that against the book.',
        'Mempa ki madad se student ghar par chhote sessions mein textbook padhta hai. Phir Mempa poochhti hai ki apne shabdon mein samjhao, aur book se milati hai.',
      ),
      tags: t('Science · Maths · Social science · Languages', 'Science · Maths · Social science · Languages'),
      stepsTitle: t('One evening of homework reading', 'Ek shaam ki padhai'),
      steps: [
        [t('Add the chapter', 'Chapter daalo'), t('The student adds a PDF or scans a textbook page, and picks a time.', 'Student PDF daalta hai ya textbook ka page scan karta hai, aur time chunta hai.')],
        [t('Read a short part', 'Chhota hissa padho'), t('The page opens where they stopped. If a line is hard, they ask, and Mempa explains it.', 'Page wahin khulta hai jahan chhoda tha. Koi line mushkil ho toh poochho, Mempa samjhati hai.')],
        [t('Explain it back', 'Wapas samjhao'), t('Mempa asks one question and checks the answer against the chapter. It asks again on another day.', 'Mempa ek sawaal poochhti hai aur jawab chapter se milati hai. Kisi aur din phir poochhti hai.')],
      ],
      featuresTitle: t('What changes for the student', 'Student ke liye kya badalta hai'),
      features: sharedFeatures,
      pilot: {
        title: t('Start with one class', 'Ek class se shuru karo'),
        lead: t('We are looking for the first few schools to try Mempa with us.', 'Hum pehle kuch schools dhoondh rahe hain jo hamare saath Mempa try karein.'),
        cards: [
          {
            name: t('What we agree before it starts', 'Shuru karne se pehle kya tay hoga'),
            lines: [
              t('A parent or guardian agrees before a student joins', 'Student ke judne se pehle parent ya guardian ki haan'),
              t('The camera stays off', 'Camera band rahega'),
              t('No phone calls. Reminders come from the calendar', 'Phone calls nahi. Reminder calendar se aayega'),
            ],
          },
          {
            name: t('What the school needs', 'School ko kya chahiye'),
            lines: [
              t('One class, one subject and a teacher who knows them', 'Ek class, ek subject, aur unhe jaanne wale teacher'),
              t('A Google account and a browser for each student', 'Har student ke liye Google account aur browser'),
              t('Chapters the school is allowed to share', 'Woh chapters jo school share kar sakta hai'),
            ],
          },
        ],
        action: t('Plan a pilot with one class', 'Ek class ke saath pilot karo'),
        link: pilotLink('school', 'School and city:\nClass and subject:\nNumber of students:\nHow you would ask parents for consent:'),
        missing: t('Not built yet: a teacher login, class reports and a way for a school to lock the camera off. Tell us which one you need first.', 'Abhi nahi bana: teacher login, class reports, aur school ki taraf se camera lock karna. Batao pehle kya chahiye.'),
      },
      answers: [
        whatIsIt,
        [
          t('Which classes is it for?', 'Kaunsi classes ke liye hai?'),
          isUs
            ? t('Grades 9 to 12. Mempa is not for children under 13.', 'Grade 9 se 12. Mempa 13 se kam umar ke bachchon ke liye nahi hai.')
            : t('Classes 9 to 12. Mempa is not for children under 13.', 'Class 9 se 12. Mempa 13 se kam umar ke bachchon ke liye nahi hai.'),
        ],
        [
          t('What can a teacher see?', 'Teacher kya dekh sakte hain?'),
          t('Nothing today. Each student’s reading is in their own account. We would like to plan class reports with the first schools.', 'Abhi kuch nahi. Har student ki reading uske apne account mein hai. Class reports hum pehle schools ke saath milkar plan karna chahte hain.'),
        ],
        [
          t('Does it do homework for them?', 'Kya yeh homework kar deti hai?'),
          t('That is not what it is for. Mempa explains a line when asked, then asks the student to say the idea themselves. It does not replace a teacher.', 'Yeh uske liye nahi hai. Mempa poochhne par line samjhati hai, phir student se hi baat kehne ko kehti hai. Teacher ki jagah nahi leti.'),
        ],
        [
          t('What happens to what a student says?', 'Student jo bolta hai, uska kya hota hai?'),
          t('What they say, and the text needed to answer, goes to our AI provider. Talks are saved in the student’s account and can be deleted. PDF files stay on the device.', 'Student ki baat aur jawab ke liye zaroori text hamare AI provider ko jaata hai. Baatein student ke account mein save hoti hain aur delete ho sakti hain. PDF files device par rehti hain.'),
        ],
        camera,
        [
          t('What does a pilot cost?', 'Pilot ka kitna kharcha hai?'),
          t('We agree on that with you before anything starts.', 'Yeh shuru karne se pehle aapke saath tay hoga.'),
        ],
      ],
      closeTitle: t('Which class would you start with?', 'Kis class se shuru karoge?'),
    };
  }

  if (audience === 'pro') {
    return {
      title: t('Mempa for professional edtech', 'Professional edtech ke liye Mempa'),
      what: t('For companies that teach working people', 'Working logon ko padhaane wali companies ke liye'),
      headline: t('Help learners finish the course they started', 'Learners ne jo course shuru kiya, woh poora karein'),
      lead: t(
        'People sign up with good intentions, then work gets busy. Mempa plans short reading sessions, notices when they get distracted, and checks what they remember.',
        'Log achhe iraade se course lete hain, phir kaam badh jaata hai. Mempa chhote reading sessions plan karti hai, dhyan bhatke toh pehchaan leti hai, aur check karti hai ki kya yaad raha.',
      ),
      tags: t('Certifications · Upskilling · Management · Finance', 'Certifications · Upskilling · Management · Finance'),
      stepsTitle: t('How a busy learner uses it', 'Busy learner ise kaise use karta hai'),
      steps: [
        [t('Add the course reading', 'Course ki reading daalo'), t('PDFs, articles and books go on one shelf, with a time that fits around work.', 'PDF, articles aur books ek shelf par, kaam ke beech fit hone wale time ke saath.')],
        [t('Read for a few minutes', 'Kuch minute padho'), t('Your page opens where you stopped. Start with 8 minutes, and Mempa adjusts from there.', 'Page wahin khulta hai jahan chhoda tha. 8 minute se shuru karo, phir Mempa khud adjust karti hai.')],
        [t('Say what you remember', 'Jo yaad raha, bolo'), t('Mempa asks one question, checks the answer against the course text, and asks again another day.', 'Mempa ek sawaal poochhti hai, jawab course ke text se milati hai, aur kisi aur din phir poochhti hai.')],
      ],
      featuresTitle: t('What keeps a learner going', 'Learner ko kya chalata rehta hai'),
      features: sharedFeatures,
      pilot: {
        title: t('Try it with one course', 'Ek course ke saath try karo'),
        lead: t('We are looking for the first few companies to try Mempa with their learners.', 'Hum pehli kuch companies dhoondh rahe hain jo apne learners ke saath Mempa try karein.'),
        cards: [
          {
            name: t('What your learners get', 'Aapke learners ko kya milta hai'),
            lines: [
              t('A reading plan built around their working week', 'Unke kaam ke hafte ke hisaab se reading plan'),
              isUs ? t('Questions answered from the page, by voice or text', 'Page se sawaalon ke jawab, bol kar ya likh kar') : t('Questions answered from the page, in English, Hinglish or 10 Indian languages', 'Page se sawaalon ke jawab, English, Hinglish ya 10 Indian bhashaon mein'),
              t('Reviews timed by how well they remembered', 'Kitna yaad raha, uske hisaab se review'),
            ],
          },
          {
            name: t('What we need from you', 'Humein aapse kya chahiye'),
            lines: [
              t('One course with written material', 'Ek course jismein likha hua material ho'),
              t('A small group of learners who want to try it', 'Learners ka chhota group jo try karna chahe'),
              t('One person we can talk to each week', 'Ek insaan jisse hum har hafte baat kar sakein'),
            ],
          },
        ],
        action: t('Talk about a pilot', 'Pilot ki baat karo'),
        link: pilotLink('professional edtech company', 'What we teach:\nThe course we would start with:\nNumber of learners in the first group:\nWhat we would like to measure:'),
        missing: t('Not built yet: an API, a way to put Mempa inside your own app, single sign-on and learner reports. Tell us which one you need first.', 'Abhi nahi bana: API, Mempa ko aapki app ke andar lagana, single sign-on aur learner reports. Batao pehle kya chahiye.'),
      },
      answers: [
        whatIsIt,
        [
          t('Can we put it inside our own app?', 'Kya ise apni app mein laga sakte hain?'),
          t('Not yet. Today, learners open Mempa in their browser and add the course material there.', 'Abhi nahi. Filhaal learners browser mein Mempa kholte hain aur course material wahin daalte hain.'),
        ],
        [
          t('Does it work with video lessons?', 'Kya video lessons ke saath chalti hai?'),
          t('No. Mempa works with things people read: PDFs, articles, EPUBs and paper books. Transcripts and course notes work well.', 'Nahi. Mempa padhne wali cheezon ke saath chalti hai: PDF, articles, EPUB aur paper books. Transcripts aur course notes achhe chalte hain.'),
        ],
        [
          t('Will we see how learners are doing?', 'Kya hum dekh sakte hain ki learners kaisa kar rahe hain?'),
          t('Not yet. Each learner’s reading is in their own account. We would plan reports with you, and learners would have to agree to share them.', 'Abhi nahi. Har learner ki reading uske apne account mein hai. Reports hum aapke saath plan karenge, aur share karne ke liye learners ki haan zaroori hogi.'),
        ],
        [
          t('What happens to our course material?', 'Hamare course material ka kya hota hai?'),
          t('The PDF file stays on the learner’s device. When they ask a question, the text needed to answer it goes to our AI provider, and so does any page they scan.', 'PDF file learner ke device par rehti hai. Sawaal poochhne par zaroori text hamare AI provider ko jaata hai, aur scan kiya page bhi.'),
        ],
        camera,
        calendar,
        [
          t('What does a pilot cost?', 'Pilot ka kitna kharcha hai?'),
          t('We agree on that with you before anything starts.', 'Yeh shuru karne se pehle aapke saath tay hoga.'),
        ],
      ],
      closeTitle: t('Which course would you start with?', 'Kis course se shuru karoge?'),
    };
  }

  return {
    title: t('The study companion for competitive exams', 'Competitive exams ka study companion'),
    what: t('The study companion for competitive exams', 'Competitive exams ka study companion'),
    headline: t('Get through the syllabus, and remember it', 'Syllabus poora karo, aur yaad bhi rakho'),
    lead: t(
      'Notes, PDFs and thick books pile up before an exam. Mempa plans what to read each day, notices when you get distracted, and checks what you remember.',
      'Exam se pehle notes, PDF aur moti books jama ho jaati hain. Mempa roz ka reading plan banati hai, dhyan bhatke toh pehchaan leti hai, aur check karti hai ki kya yaad raha.',
    ),
    tags: isUs ? 'SAT · GRE · GMAT · LSAT · MCAT' : 'UPSC · NEET · JEE · GATE · CAT · SSC · Banking',
    stepsTitle: t('One study session, in three steps', 'Ek study session, teen steps mein'),
    steps: [
    [
      t('Set your exam date and add your books', 'Exam ki date aur books daalo'),
      t('Mempa spreads your notes, PDFs and textbooks over the days you have, and keeps the last stretch for revision.', 'Mempa notes, PDF aur textbooks ko bache hue dinon mein baant deti hai, aur aakhri din revision ke liye rakhti hai.'),
    ],
    [
      t('Read one part with full attention', 'Ek hissa poore dhyan se padho'),
      t('Your page opens where you stopped. Subjects take turns, so none of them waits for weeks.', 'Page wahin khulta hai jahan chhoda tha. Subjects baari baari aate hain, koi hafton tak nahi rukta.'),
    ],
    [
      t('Say it without looking', 'Bina dekhe batao'),
      t('Mempa asks about each chapter and checks your answer against your own material. Every chapter comes back before the exam, weak ones sooner.', 'Mempa har chapter par poochhti hai aur jawab aapke material se milati hai. Har chapter exam se pehle wapas aata hai, kamzor wale jaldi.'),
    ],
    ],
    featuresTitle: t('From first reading to revision', 'Pehli reading se revision tak'),
    features: [
      [
        t('Know if you will finish in time', 'Pata rahe ki time par hoga ya nahi'),
        t('See how many chapters are left and the day you will finish. If it will not fit, Mempa says so, and how long a day would.', 'Dekho kitne chapters baaki hain aur kis din poore honge. Time kam ho toh Mempa saaf batati hai, aur roz kitna padhna hoga.'),
      ],
      [
        t('Every chapter in one list', 'Saare chapters ek list mein'),
        t('Not read, read, remembered or worth another look. For a paper book, type the chapter names and tick them off.', 'Nahi padha, padh liya, yaad hai, ya phir dekhna hai. Paper book ke chapters ke naam likho aur tick karo.'),
      ],
      ...sharedFeatures,
    ],
    pilot: {
      title: isUs ? t('Do you run a test prep center?', 'Test prep center chalate ho?') : t('Do you run a coaching centre?', 'Coaching centre chalate ho?'),
      lead: t('We are looking for the first few to try Mempa with one batch.', 'Hum pehle kuch centres dhoondh rahe hain jo ek batch ke saath Mempa try karein.'),
      cards: [
        {
          name: t('What your students get', 'Aapke students ko kya milta hai'),
          lines: [
            t('Your notes and PDFs, planned into daily reading', 'Aapke notes aur PDF, roz ki reading mein baante hue'),
            t('Their answers checked against your text', 'Unke jawab aapke text se milaye hue'),
            isUs ? t('Doubts are answered from the page, at any hour', 'Doubts ke jawab page se, kisi bhi waqt') : t('Doubts are answered from the page, in English, Hinglish or 10 Indian languages', 'Doubts ke jawab page se, English, Hinglish ya 10 Indian bhashaon mein'),
          ],
        },
        {
          name: t('What we need from you', 'Humein aapse kya chahiye'),
          lines: [
            t('One batch that wants to try it', 'Ek batch jo try karna chahe'),
            t('Notes you are happy for them to add', 'Notes jo woh Mempa mein daal sakein'),
            t('Consent from parents for students under 18', '18 se kam umar ke students ke parents ki haan'),
          ],
        },
      ],
      action: t('Plan a pilot with one batch', 'Ek batch ke saath pilot karo'),
      link: pilotLink('coaching centre', 'Exams we teach:\nStudents in the first batch:\nLanguages they study in:'),
      missing: t('Not built yet: a teacher login, batch reports and an API. Tell us which one you need first.', 'Abhi nahi bana: teacher login, batch reports aur API. Batao pehle kya chahiye.'),
    },
    answers: [
      whatIsIt,
    [
      t('Which exams does it work for?', 'Kaunse exams ke liye hai?'),
      t(
        'Any exam with a lot to read. Mempa works from the notes, PDFs and books you add, so it is not tied to one syllabus. It is not connected to any exam body.',
        'Har woh exam jismein bahut padhna hota hai. Mempa aapke daale notes, PDF aur books se kaam karti hai, kisi ek syllabus se nahi. Kisi exam body se juda nahi hai.',
      ),
    ],
    [
      t('Does it have mock tests or question papers?', 'Kya mock tests ya question papers hain?'),
      t(
        'No. Mempa helps you read, understand and remember your material. Keep your test series for timed practice.',
        'Nahi. Mempa material padhne, samajhne aur yaad rakhne mein madad karti hai. Timed practice ke liye apni test series rakho.',
      ),
    ],
    [
      t('Can it check answers from a paper book?', 'Kya paper book ke jawab check hote hain?'),
      t(
        'Only for pages you have added as photos, because Mempa checks against the text. For the rest, you say whether you remember it, and Mempa still brings the chapter back.',
        'Sirf un pages ke jinki photo daali hai, kyunki Mempa text se milati hai. Baaki ke liye aap batao ki yaad hai ya nahi, chapter phir bhi wapas aayega.',
      ),
    ],
    [
      t('Can I add notes from my coaching?', 'Kya coaching ke notes daal sakte hain?'),
      t(
        'Yes, if you are allowed to use them. The PDF file stays on your device. When you ask a question, the text needed to answer it goes to our AI provider, and so does any page you scan.',
        'Haan, agar aapko unhe use karne ki ijaazat hai. PDF file aapke device par rehti hai. Sawaal poochhne par zaroori text hamare AI provider ko jaata hai, aur scan kiya page bhi.',
      ),
    ],
    [
      t('I am under 18. Can I use it?', 'Meri umar 18 se kam hai. Use kar sakte hain?'),
      t(
        'Ask a parent or guardian first, and read the privacy policy with them. Mempa is not for children under 13. You can study with the camera off.',
        'Pehle parent ya guardian se poochho, aur privacy policy saath mein padho. Mempa 13 se kam umar ke bachchon ke liye nahi hai. Camera band karke bhi padh sakte ho.',
      ),
    ],
    [
      t('Does Mempa call my phone?', 'Kya Mempa mere phone par call karti hai?'),
      isUs ? t(
        'Not in the US yet. For now, your calendar reminds you, with a link that opens your book. When calls open here, Mempa will ring only people who have asked for it, and you can stop at any time.',
        'US mein abhi nahi. Filhaal calendar yaad dilata hai, link se book khulti hai. Calls shuru honge toh sirf unhe jinhone khud maanga ho, aur jab chaho band kar sakte ho.',
      ) : t(
        'Only on Pro, at the time you choose, between 8 AM and 9:30 PM. Pro is by invitation while we test calls. You can stop them at any time, and Mempa forgets your number.',
        'Sirf Pro mein, aapke chune time par, subah 8 se raat 9:30 ke beech. Calls test ho rahe hain, isliye Pro abhi invitation se hai. Jab chaho band karo, Mempa number bhool jaati hai.',
      ),
    ],
      calendar,
      camera,
    [
      isUs ? t('When can I buy Plus?', 'Plus kab le sakte hain?') : t('When can I buy Plus or Pro?', 'Plus ya Pro kab le sakte hain?'),
      t(
        'Soon. Use the button on the plan you want, and we will write to you when it opens. You pay nothing until then.',
        'Jaldi. Jo plan chahiye uska button dabao, khulne par hum likhenge. Tab tak kuch pay nahi karna.',
      ),
    ],
    [
      t('How do I delete my account?', 'Account kaise delete karein?'),
      t(
        'Email us from the address you signed in with. We delete your account and data within 7 days, and confirm when it is done.',
        'Jis email se sign in kiya, usi se humein likho. 7 din mein account aur data delete karke confirm karenge.',
      ),
    ],
    ],
    closeTitle: t('Which chapter will you finish first?', 'Sabse pehle kaunsa chapter poora karoge?'),
  };
}
