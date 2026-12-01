import school1 from "@/assets/school-1.jpg";
import school2 from "@/assets/school-2.jpg";
import school3 from "@/assets/school-3.jpg";
import school4 from "@/assets/school-4.jpg";
import productQaida from "@/assets/product-qaida.jpg";
import productStories from "@/assets/product-stories.jpg";
import productPuzzle from "@/assets/product-puzzle.jpg";
import productGift from "@/assets/product-gift.jpg";

export type Review = { name: string; stars: number; text: string };

export type School = {
  slug: string;
  name: string;
  type: string;
  img: string;
  gallery: string[];
  city: string;
  address: string;
  postcode: string;
  phone: string;
  email: string;
  website: string;
  whatsapp: string;
  distance: string;
  rating: string;
  reviews: number;
  subjects: string[];
  ages: string;
  days: string;
  hours: string;
  fees: string;
  capacity: number;
  open: boolean;
  sponsored: boolean;
  established: number;
  languages: string[];
  facilities: string[];
  about: string;
  classes: { name: string; ages: string; time: string; fee: string }[];
  reviewList: Review[];
};

export type Tutor = {
  slug: string;
  name: string;
  headline: string;
  bio: string;
  subjects: string[];
  languages: string;
  ages: string;
  price: string;
  rating: string;
  reviews: number;
  experience: number;
  qualifications: string[];
  availability: string[];
  reviewList: Review[];
};

export type ClassItem = {
  slug: string;
  title: string;
  teacher: string;
  tutorSlug: string;
  img: string;
  subject: string;
  audience: string;
  level: string;
  format: string;
  time: string;
  duration: string;
  lessons: number;
  startDate: string;
  language: string;
  seats: string;
  price: string;
  description: string;
  outcomes: string[];
  requirements: string[];
  features: string[];
  reviewList: Review[];
};

export type Product = { slug: string; img: string; name: string; vendor: string; price: string; shipping: string; category: string };

const gallery = [school1, school2, school3, school4];

export const schools: School[] = [
  {
    slug: "al-noor-weekend-school",
    name: "Al-Noor Weekend School",
    type: "Weekend School",
    img: school1,
    gallery,
    city: "London",
    address: "24 Green Street, East Ham",
    postcode: "E7 8LE",
    phone: "+44 20 7946 0101",
    email: "hello@alnoor.school",
    website: "alnoor.school",
    whatsapp: "+44 7700 900101",
    distance: "1.2 km",
    rating: "4.8",
    reviews: 132,
    subjects: ["Arabic", "Quran", "Islamic Studies"],
    ages: "Ages 5–16",
    days: "Saturdays",
    hours: "Sat 09:30 – 14:30",
    fees: "£850 / year",
    capacity: 320,
    open: true,
    sponsored: true,
    established: 2009,
    languages: ["English", "Arabic"],
    facilities: ["Prayer hall", "Library", "Playground", "Parent café", "Step-free access"],
    about:
      "A warm, family-run weekend school teaching Arabic, Quran and Islamic Studies in small classes. Weekly progress reports keep parents involved every step of the way.",
    classes: [
      { name: "Qaida Starters", ages: "5–7", time: "Sat 09:30", fee: "£70 / term" },
      { name: "Arabic Level 2", ages: "8–11", time: "Sat 11:00", fee: "£85 / term" },
      { name: "GCSE Arabic", ages: "14–16", time: "Sat 12:45", fee: "£110 / term" },
    ],
    reviewList: [
      { name: "Aisha M.", stars: 5, text: "My daughter loves her Saturday Arabic class, and the teachers keep us updated every week." },
      { name: "Yusuf K.", stars: 5, text: "Very organised, kind teachers and clear homework." },
    ],
  },
  {
    slug: "madina-quran-academy",
    name: "Madina Quran Academy",
    type: "Quran School",
    img: school2,
    gallery,
    city: "Birmingham",
    address: "88 Coventry Road, Small Heath",
    postcode: "B10 0RX",
    phone: "+44 121 496 0202",
    email: "info@madinaacademy.org",
    website: "madinaacademy.org",
    whatsapp: "+44 7700 900202",
    distance: "2.5 km",
    rating: "4.9",
    reviews: 98,
    subjects: ["Quran", "Hifz", "Tajweed"],
    ages: "Ages 6–18",
    days: "Sat & Sun",
    hours: "Sat–Sun 10:00 – 15:00",
    fees: "£620 / year",
    capacity: 210,
    open: true,
    sponsored: false,
    established: 2014,
    languages: ["English", "Arabic", "Urdu"],
    facilities: ["Separate boys & girls halls", "Hifz room", "Car park"],
    about: "A dedicated Quran academy with Hifz and Tajweed programmes led by certified teachers with Ijazah.",
    classes: [
      { name: "Tajweed Foundations", ages: "6–10", time: "Sat 10:00", fee: "£60 / term" },
      { name: "Hifz Programme", ages: "9–18", time: "Sat & Sun 10:00", fee: "£120 / term" },
    ],
    reviewList: [{ name: "Omar S.", stars: 5, text: "Excellent Tajweed teachers. My son finished Juz Amma in a year." }],
  },
  {
    slug: "fatima-community-school",
    name: "Fatima Community School",
    type: "Community School",
    img: school3,
    gallery,
    city: "Manchester",
    address: "5 Wilmslow Road, Rusholme",
    postcode: "M14 5TB",
    phone: "+44 161 496 0303",
    email: "office@fatimacs.org.uk",
    website: "fatimacs.org.uk",
    whatsapp: "+44 7700 900303",
    distance: "3.1 km",
    rating: "4.6",
    reviews: 76,
    subjects: ["Arabic", "Turkish", "English"],
    ages: "Ages 4–14",
    days: "Sundays",
    hours: "Sun 09:00 – 13:00",
    fees: "£740 / year",
    capacity: 180,
    open: true,
    sponsored: false,
    established: 2017,
    languages: ["English", "Arabic", "Turkish"],
    facilities: ["Art room", "Computer lab", "Garden"],
    about: "A community school for languages and homework support, open to every family in the area.",
    classes: [
      { name: "Turkish for Kids", ages: "6–10", time: "Sun 09:00", fee: "£65 / term" },
      { name: "English Homework Club", ages: "8–14", time: "Sun 11:00", fee: "£50 / term" },
    ],
    reviewList: [{ name: "Lena H.", stars: 4, text: "Friendly school, great community feel." }],
  },
  {
    slug: "sultan-turkish-school",
    name: "Sultan Turkish School",
    type: "Language School",
    img: school4,
    gallery,
    city: "Leeds",
    address: "12 Harehills Lane",
    postcode: "LS8 4HU",
    phone: "+44 113 496 0404",
    email: "merhaba@sultanschool.uk",
    website: "sultanschool.uk",
    whatsapp: "+44 7700 900404",
    distance: "4.4 km",
    rating: "4.7",
    reviews: 54,
    subjects: ["Turkish", "Maths"],
    ages: "Ages 6–16",
    days: "Saturdays",
    hours: "Sat 10:00 – 14:00",
    fees: "£690 / year",
    capacity: 140,
    open: false,
    sponsored: false,
    established: 2012,
    languages: ["Turkish", "English"],
    facilities: ["Library", "Sports hall"],
    about: "Turkish language and culture with maths support, taught by native-speaking teachers.",
    classes: [{ name: "Turkish Level 1", ages: "6–9", time: "Sat 10:00", fee: "£70 / term" }],
    reviewList: [{ name: "Emre D.", stars: 5, text: "Our kids now speak Turkish with their grandparents!" }],
  },
];

export const tutors: Tutor[] = [
  {
    slug: "ustadh-yusuf",
    name: "Ustadh Yusuf",
    headline: "Quran & Tajweed teacher with Ijazah",
    bio: "I have taught Quran and Tajweed for 12 years, to children and adults, online and in person. Patient, structured lessons with weekly progress notes.",
    subjects: ["Quran", "Tajweed"],
    languages: "Arabic, English",
    ages: "Ages 5–18",
    price: "from £15 / hr",
    rating: "4.9",
    reviews: 64,
    experience: 12,
    qualifications: ["Quran Ijazah (Hafs)", "BA Islamic Studies", "DBS checked"],
    availability: ["Mon–Thu 17:00–20:00", "Sat 09:00–13:00"],
    reviewList: [{ name: "Omar S.", stars: 5, text: "Very patient with young children and always on time." }],
  },
  {
    slug: "layla-kaya",
    name: "Layla Kaya",
    headline: "Native Turkish & Arabic tutor",
    bio: "Fun, conversation-first lessons for kids and teens, with games and songs.",
    subjects: ["Turkish", "Arabic"],
    languages: "Turkish, English, German",
    ages: "Ages 8+",
    price: "from £22 / hr",
    rating: "4.8",
    reviews: 41,
    experience: 7,
    qualifications: ["PGCE Modern Languages", "DBS checked"],
    availability: ["Tue & Thu 16:00–19:00", "Sun 10:00–14:00"],
    reviewList: [{ name: "Selin A.", stars: 5, text: "My son looks forward to every lesson." }],
  },
  {
    slug: "dr-sami",
    name: "Dr. Sami",
    headline: "Islamic Studies for teens and adults",
    bio: "PhD in Islamic Studies. Clear, engaging lessons on Seerah, Fiqh and Aqeedah.",
    subjects: ["Islamic Studies"],
    languages: "Arabic, English",
    ages: "Ages 10+",
    price: "from £18 / hr",
    rating: "4.7",
    reviews: 35,
    experience: 15,
    qualifications: ["PhD Islamic Studies", "DBS checked"],
    availability: ["Wed 18:00–21:00", "Sat 14:00–18:00"],
    reviewList: [{ name: "Hamza R.", stars: 5, text: "Deep knowledge, explained simply." }],
  },
  {
    slug: "fatima-r",
    name: "Fatima R.",
    headline: "Maths, English & Science tutor",
    bio: "Qualified teacher helping students build confidence for SATs and GCSEs.",
    subjects: ["Maths", "English", "Science"],
    languages: "English",
    ages: "Ages 7–16",
    price: "from £25 / hr",
    rating: "5.0",
    reviews: 52,
    experience: 9,
    qualifications: ["QTS Qualified Teacher", "BSc Mathematics", "DBS checked"],
    availability: ["Mon–Fri 16:00–19:00"],
    reviewList: [{ name: "Sarah P.", stars: 5, text: "Grade 4 to grade 7 in two terms!" }],
  },
];

export const classes: ClassItem[] = [
  {
    slug: "quran-tajweed-kids",
    title: "Quran with Tajweed for Kids",
    teacher: "Ustadh Yusuf",
    tutorSlug: "ustadh-yusuf",
    img: school2,
    subject: "Quran",
    audience: "Kids",
    level: "Beginner",
    format: "Group",
    time: "Sat 10:00",
    duration: "45 min",
    lessons: 12,
    startDate: "7 Nov 2026",
    language: "English & Arabic",
    seats: "12 of 15 seats left",
    price: "£8 / lesson",
    description: "A gentle, fun introduction to correct Quran recitation with the rules of Tajweed.",
    outcomes: ["Read with correct makharij", "Learn key Tajweed rules", "Memorise short surahs"],
    requirements: ["Knows the Arabic alphabet", "Webcam and headphones"],
    features: ["Homework", "Certificate", "Recordings", "Trial lesson"],
    reviewList: [{ name: "Aisha M.", stars: 5, text: "Lovely teacher, my kids enjoy it." }],
  },
  {
    slug: "msa-arabic-level-2",
    title: "Modern Standard Arabic — Level 2",
    teacher: "Layla Kaya",
    tutorSlug: "layla-kaya",
    img: school1,
    subject: "Arabic",
    audience: "Kids",
    level: "Intermediate",
    format: "Individual",
    time: "Sun 11:00",
    duration: "60 min",
    lessons: 10,
    startDate: "8 Nov 2026",
    language: "English",
    seats: "2 seats left",
    price: "£20 / lesson",
    description: "Build reading, writing and speaking in Modern Standard Arabic.",
    outcomes: ["Read short texts", "Write simple sentences", "Hold basic conversations"],
    requirements: ["Completed Level 1 or equivalent"],
    features: ["Homework", "Student chat", "Certificate"],
    reviewList: [{ name: "Lena H.", stars: 4, text: "Clear progress reports after every lesson." }],
  },
  {
    slug: "gcse-maths-booster",
    title: "GCSE Maths Booster",
    teacher: "Fatima R.",
    tutorSlug: "fatima-r",
    img: school3,
    subject: "Maths",
    audience: "Teens",
    level: "GCSE",
    format: "Group",
    time: "Wed 17:30",
    duration: "60 min",
    lessons: 14,
    startDate: "4 Nov 2026",
    language: "English",
    seats: "9 of 12 seats left",
    price: "£12 / lesson",
    description: "Exam-focused revision across number, algebra, geometry and statistics.",
    outcomes: ["Master exam techniques", "Close topic gaps", "Past-paper practice"],
    requirements: ["Year 10 or 11 student", "Scientific calculator"],
    features: ["Homework", "Recordings", "Mock exams"],
    reviewList: [{ name: "Sarah P.", stars: 5, text: "Really boosted my confidence." }],
  },
  {
    slug: "science-explorers-club",
    title: "Science Explorers Club",
    teacher: "Fatima R.",
    tutorSlug: "fatima-r",
    img: school4,
    subject: "Science",
    audience: "Kids",
    level: "Beginner",
    format: "Group",
    time: "Sun 09:30",
    duration: "50 min",
    lessons: 8,
    startDate: "8 Nov 2026",
    language: "English",
    seats: "6 of 10 seats left",
    price: "£10 / lesson",
    description: "Hands-on experiments at home with everyday materials.",
    outcomes: ["Think like a scientist", "Run safe experiments", "Present findings"],
    requirements: ["Ages 7–11", "Simple household items (list sent weekly)"],
    features: ["Certificate", "Trial lesson"],
    reviewList: [{ name: "Ibrahim T.", stars: 5, text: "My son loves the experiments." }],
  },
];

export const products: Product[] = [
  { slug: "noorani-qaida", img: productQaida, name: "Noorani Qaida — Beginner's Arabic", vendor: "Iqra Books", price: "£5.50", shipping: "In stock · ships in 2 days", category: "Arabic Books" },
  { slug: "quran-stories", img: productStories, name: "Quran Stories for Children", vendor: "Dar Al-Fajr", price: "£14.00", shipping: "Ships across Europe", category: "Books" },
  { slug: "arabic-letters-puzzle", img: productPuzzle, name: "Arabic Letters Wooden Puzzle", vendor: "Little Mu'allim", price: "£18.00", shipping: "Handmade · ships in 5 days", category: "Educational Games" },
  { slug: "ramadan-gift-box", img: productGift, name: "Ramadan Gift Box for Kids", vendor: "Noor Gifts", price: "£22.00", shipping: "Personalised · ships in 3 days", category: "Gifts" },
];

export const findSchool = (slug: string) => schools.find((s) => s.slug === slug);
export const findTutor = (slug: string) => tutors.find((t) => t.slug === slug);
export const findClass = (slug: string) => classes.find((c) => c.slug === slug);
