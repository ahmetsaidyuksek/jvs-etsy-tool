// Nis takvimi verisi (ABD Etsy, tisort/sweatshirt satici): her sezon icin kategori, sure, son tarihler, urun odagi,
// Comfort Colors 1717 / Gildan 5000 renk onerileri ve alicinin aradigi Ingilizce nis anahtar sozcukleri. SAF veri.
// Anahtar sozcukler Etsy ABD alicisinin arama dilidir (Ingilizce); arayuzde ceviri yapilmaz, Nis bulucuya baglanir.
import type { SeasonKey } from "@/lib/seasons/calendar";

export type NicheCategory = "holiday" | "awareness" | "occupation" | "lifestyle";
export const NICHE_CATEGORIES: readonly NicheCategory[] = ["holiday", "awareness", "occupation", "lifestyle"];

export const NICHE_GROUPS = [
  "family",
  "couples",
  "kids",
  "teacher",
  "nurse",
  "occupation",
  "funny",
  "retro",
  "religious",
  "pets",
  "sports",
  "patriotic",
  "personalized",
  "matching",
  "aesthetic",
  "cultural",
  "awareness",
  "hobby",
  "party",
] as const;
export type NicheGroup = (typeof NICHE_GROUPS)[number];

export type ProductFocus = "tee" | "sweatshirt" | "both";

export type NicheIdeaGroup = { group: NicheGroup; keywords: readonly string[] };

export type SeasonNicheInfo = {
  key: SeasonKey;
  category: NicheCategory;
  /** Etkinligin suresi (gun): tek gun 1, hafta 7, ay ~30 */
  spanDays: number;
  /** Ilanlar bu kadar gun once yayinda olmali (alici aramalari bu noktada belirgin yukselir; Etsy dizinlemesi zaman alir) */
  liveByDays: number;
  product: ProductFocus;
  /** Renk adlari marka katalogundaki adlarla birebir (testle denetlenir) */
  colors: { cc: readonly string[]; gildan: readonly string[] };
  niches: readonly NicheIdeaGroup[];
};

/** ABD kargosu (uretim 1-3 + kargo 3-5 gun) icin etkinlik bitisinden once son siparis tamponu. */
export const SHIP_BUFFER_DAYS = 10;

export const SEASON_NICHES: readonly SeasonNicheInfo[] = [
  {
    key: "newYear",
    category: "holiday",
    spanDays: 1,
    liveByDays: 25,
    product: "both",
    colors: { cc: ["Black", "Ivory", "Pepper", "Mustard"], gildan: ["Black", "White", "Gold", "Sport Grey"] },
    niches: [
      { group: "party", keywords: ["new years eve shirt", "nye party shirt", "cheers to {year} shirt", "new year new me shirt"] },
      { group: "matching", keywords: ["matching new years shirts", "family new years eve shirts", "couples new year shirt"] },
      { group: "funny", keywords: ["funny new years resolution shirt", "new year sarcastic shirt"] },
      { group: "aesthetic", keywords: ["{year} goals sweatshirt", "manifest {year} shirt", "dry january shirt"] },
    ],
  },
  {
    key: "blackHistory",
    category: "awareness",
    spanDays: 28,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Black", "Ivory", "Mustard", "Crimson"], gildan: ["Black", "White", "Gold", "Red"] },
    niches: [
      { group: "cultural", keywords: ["black history month shirt", "black history shirt", "melanin shirt", "black girl magic shirt", "unapologetically black shirt"] },
      { group: "teacher", keywords: ["black history teacher shirt", "black history month teacher tee"] },
      { group: "family", keywords: ["black history kids shirt", "black queen shirt", "black king shirt"] },
      { group: "retro", keywords: ["hbcu shirt", "retro black history shirt"] },
    ],
  },
  {
    key: "superBowl",
    category: "holiday",
    spanDays: 1,
    liveByDays: 21,
    product: "both",
    colors: { cc: ["Navy", "Red", "Grey", "Pepper"], gildan: ["Navy", "Red", "Sport Grey", "Black"] },
    niches: [
      { group: "sports", keywords: ["super bowl party shirt", "football sunday shirt", "game day sweatshirt", "touchdown season shirt"] },
      { group: "funny", keywords: ["im just here for the snacks shirt", "commercials and halftime shirt", "funny football shirt"] },
      { group: "family", keywords: ["football mom shirt", "football wife shirt"] },
    ],
  },
  {
    key: "valentines",
    category: "holiday",
    spanDays: 1,
    liveByDays: 28,
    product: "both",
    colors: { cc: ["Watermelon", "Blossom", "Crimson", "Ivory", "Red", "Chalky Mint"], gildan: ["Light Pink", "Red", "White", "Cardinal Red", "Azalea"] },
    niches: [
      { group: "teacher", keywords: ["teacher valentine shirt", "valentines day teacher shirt", "teacher love shirt", "loved by my students shirt"] },
      { group: "couples", keywords: ["couples valentine shirts", "matching valentine shirts", "his and hers valentine shirt"] },
      { group: "aesthetic", keywords: ["retro valentine shirt", "xoxo sweatshirt", "conversation hearts shirt", "lover sweatshirt"] },
      { group: "funny", keywords: ["anti valentine shirt", "galentines day shirt", "single valentines shirt"] },
      { group: "occupation", keywords: ["nurse valentine shirt", "valentine nicu nurse shirt"] },
      { group: "kids", keywords: ["mama valentine shirt", "mommy and me valentine shirts"] },
      { group: "pets", keywords: ["dog mom valentine shirt", "cat valentine shirt"] },
    ],
  },
  {
    key: "mardiGras",
    category: "holiday",
    spanDays: 1,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Grape", "Emerald", "Mustard", "Violet"], gildan: ["Purple", "Irish Green", "Gold", "Black"] },
    niches: [
      { group: "party", keywords: ["mardi gras shirt", "nola mardi gras shirt", "mardi gras party shirt", "fat tuesday shirt"] },
      { group: "matching", keywords: ["mardi gras group shirts", "mardi gras family shirts"] },
      { group: "funny", keywords: ["funny mardi gras shirt", "throw me something mister shirt"] },
      { group: "religious", keywords: ["king cake shirt", "lent shirt"] },
    ],
  },
  {
    key: "womensHistory",
    category: "awareness",
    spanDays: 31,
    liveByDays: 20,
    product: "tee",
    colors: { cc: ["Blossom", "Orchid", "Ivory", "Violet"], gildan: ["Light Pink", "Purple", "White", "Black"] },
    niches: [
      { group: "awareness", keywords: ["womens history month shirt", "feminist shirt", "girl power shirt", "empowered women shirt", "international womens day shirt"] },
      { group: "aesthetic", keywords: ["boho feminist shirt", "the future is female shirt"] },
      { group: "teacher", keywords: ["womens history teacher shirt"] },
    ],
  },
  {
    key: "stPatricks",
    category: "holiday",
    spanDays: 1,
    liveByDays: 28,
    product: "both",
    colors: { cc: ["Emerald", "Light Green", "Island Green", "Ivory", "Moss"], gildan: ["Irish Green", "Forest Green", "Kiwi", "White"] },
    niches: [
      { group: "funny", keywords: ["funny st patricks shirt", "shenanigans shirt", "drinking st patricks shirt", "lucky charm shirt"] },
      { group: "teacher", keywords: ["st patricks teacher shirt", "lucky to be a teacher shirt", "one lucky teacher shirt"] },
      { group: "family", keywords: ["st patricks family shirts", "lucky mama shirt", "kids st patricks shirt"] },
      { group: "retro", keywords: ["retro lucky shirt", "vintage shamrock sweatshirt"] },
      { group: "occupation", keywords: ["lucky nurse shirt", "st patricks nurse shirt"] },
      { group: "party", keywords: ["irish shirt", "st patty day crew shirt"] },
    ],
  },
  {
    key: "autismAwareness",
    category: "awareness",
    spanDays: 30,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Ice Blue", "Flo Blue", "Butter", "White"], gildan: ["Light Blue", "Royal", "White", "Daisy"] },
    niches: [
      { group: "awareness", keywords: ["autism awareness shirt", "autism acceptance shirt", "neurodiversity shirt", "autism mom shirt", "different not less shirt"] },
      { group: "teacher", keywords: ["sped teacher shirt", "special education teacher autism shirt"] },
      { group: "family", keywords: ["autism dad shirt", "autism family shirts", "autism kids shirt"] },
    ],
  },
  {
    key: "easter",
    category: "holiday",
    spanDays: 1,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Chalky Mint", "Blossom", "Butter", "Ice Blue", "Orchid"], gildan: ["Light Pink", "Mint Green", "Light Blue", "Daisy", "White"] },
    niches: [
      { group: "religious", keywords: ["he is risen shirt", "christian easter shirt", "easter cross shirt", "jesus easter shirt"] },
      { group: "kids", keywords: ["easter bunny kids shirt", "toddler easter shirt", "first easter shirt"] },
      { group: "family", keywords: ["matching easter shirts", "easter mama shirt", "family easter shirts"] },
      { group: "teacher", keywords: ["easter teacher shirt", "some bunny loves teaching shirt"] },
      { group: "aesthetic", keywords: ["retro easter shirt", "groovy easter shirt", "bunny sweatshirt"] },
    ],
  },
  {
    key: "earthDay",
    category: "awareness",
    spanDays: 1,
    liveByDays: 18,
    product: "tee",
    colors: { cc: ["Sage", "Moss", "Light Green", "Blue Spruce"], gildan: ["Military Green", "Forest Green", "Natural", "Sand"] },
    niches: [
      { group: "awareness", keywords: ["earth day shirt", "save the planet shirt", "there is no planet b shirt", "climate shirt"] },
      { group: "aesthetic", keywords: ["nature lover shirt", "plant lady shirt", "wildflower shirt"] },
      { group: "teacher", keywords: ["earth day teacher shirt", "science teacher earth day shirt"] },
    ],
  },
  {
    key: "mentalHealth",
    category: "awareness",
    spanDays: 31,
    liveByDays: 20,
    product: "both",
    colors: { cc: ["Sage", "Butter", "Chalky Mint", "Ivory", "Bay"], gildan: ["Mint Green", "Sand", "Natural", "Light Blue"] },
    niches: [
      { group: "awareness", keywords: ["mental health matters shirt", "mental health awareness shirt", "you matter shirt", "its okay to not be okay shirt", "anxiety shirt"] },
      { group: "aesthetic", keywords: ["self love sweatshirt", "be kind to your mind shirt", "therapy is cool shirt"] },
      { group: "occupation", keywords: ["therapist shirt", "school counselor shirt", "mental health nurse shirt"] },
    ],
  },
  {
    key: "cincoDeMayo",
    category: "holiday",
    spanDays: 1,
    liveByDays: 18,
    product: "tee",
    colors: { cc: ["Watermelon", "Lagoon Blue", "Mustard", "Bright Orange"], gildan: ["Red", "Irish Green", "Gold", "White"] },
    niches: [
      { group: "party", keywords: ["cinco de mayo shirt", "fiesta shirt", "lets fiesta shirt", "taco tuesday shirt"] },
      { group: "funny", keywords: ["funny cinco de mayo shirt", "nacho average shirt", "drinko de mayo shirt"] },
      { group: "matching", keywords: ["fiesta squad shirts", "cinco de mayo group shirts"] },
    ],
  },
  {
    key: "teacherWeek",
    category: "occupation",
    spanDays: 5,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Ivory", "Butter", "Chalky Mint", "Blue Jean", "Bay"], gildan: ["Natural", "Sand", "Light Blue", "Daisy"] },
    niches: [
      { group: "teacher", keywords: ["teacher appreciation shirt", "teacher appreciation week gift", "teach love inspire shirt", "retro teacher shirt", "teacher squad shirt"] },
      { group: "personalized", keywords: ["custom teacher shirt", "personalized teacher name shirt", "grade level teacher shirt"] },
      { group: "occupation", keywords: ["kindergarten teacher shirt", "first grade teacher shirt", "para shirt", "school staff shirt"] },
      { group: "funny", keywords: ["funny teacher shirt", "teacher off duty shirt"] },
    ],
  },
  {
    key: "nursesWeek",
    category: "occupation",
    spanDays: 7,
    liveByDays: 25,
    product: "both",
    colors: { cc: ["Seafoam", "Flo Blue", "Blossom", "Ivory", "Chalky Mint"], gildan: ["Light Blue", "Light Pink", "White", "Mint Green"] },
    niches: [
      { group: "nurse", keywords: ["nurse week shirt", "nurse appreciation shirt", "nurse life shirt", "retro nurse shirt", "er nurse shirt", "icu nurse shirt", "nicu nurse shirt"] },
      { group: "personalized", keywords: ["custom nurse shirt", "nurse unit shirts"] },
      { group: "funny", keywords: ["funny nurse shirt", "nurse sarcastic shirt"] },
      { group: "occupation", keywords: ["cna shirt", "lpn shirt", "nursing school shirt", "future nurse shirt"] },
    ],
  },
  {
    key: "mothersDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 30,
    product: "both",
    colors: { cc: ["Blossom", "Ivory", "Orchid", "Chalky Mint", "Butter", "Sage"], gildan: ["Light Pink", "Natural", "Sand", "White", "Azalea"] },
    niches: [
      { group: "family", keywords: ["mama shirt", "mom life shirt", "boy mom shirt", "girl mom shirt", "mama sweatshirt", "new mom gift shirt"] },
      { group: "personalized", keywords: ["custom mama shirt with kids names", "personalized mom shirt", "mama est shirt"] },
      { group: "matching", keywords: ["mommy and me shirts", "mama and mini shirts"] },
      { group: "retro", keywords: ["retro mama shirt", "groovy mama shirt", "cool moms club shirt"] },
      { group: "pets", keywords: ["dog mom shirt", "cat mom shirt"] },
      { group: "religious", keywords: ["blessed mama shirt", "christian mom shirt"] },
    ],
  },
  {
    key: "graduation",
    category: "holiday",
    spanDays: 21,
    liveByDays: 30,
    product: "tee",
    colors: { cc: ["Black", "White", "Mustard", "Navy"], gildan: ["Black", "White", "Gold", "Navy"] },
    niches: [
      { group: "family", keywords: ["senior mom shirt", "proud mom of a {year} graduate shirt", "graduation family shirts", "senior dad shirt"] },
      { group: "personalized", keywords: ["custom graduation shirt", "class of {year} shirt", "senior {year} shirt"] },
      { group: "kids", keywords: ["kindergarten graduation shirt", "preschool graduation shirt"] },
      { group: "occupation", keywords: ["nursing school graduation shirt", "phd graduation shirt"] },
    ],
  },
  {
    key: "memorialDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 21,
    product: "tee",
    colors: { cc: ["Navy", "Red", "White", "Washed Denim"], gildan: ["Navy", "Red", "White", "Military Green"] },
    niches: [
      { group: "patriotic", keywords: ["memorial day shirt", "remember the fallen shirt", "land of the free shirt", "american flag shirt"] },
      { group: "family", keywords: ["military family shirt", "army mom shirt", "navy wife shirt"] },
      { group: "party", keywords: ["memorial day weekend shirt", "summer bbq shirt"] },
    ],
  },
  {
    key: "pride",
    category: "awareness",
    spanDays: 30,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["White", "Black", "Ivory", "Neon Pink"], gildan: ["White", "Black", "Sport Grey", "Light Pink"] },
    niches: [
      { group: "awareness", keywords: ["pride shirt", "lgbtq pride shirt", "love is love shirt", "rainbow pride shirt", "ally shirt"] },
      { group: "family", keywords: ["proud mom pride shirt", "free mom hugs shirt", "proud dad pride shirt"] },
      { group: "aesthetic", keywords: ["subtle pride shirt", "retro pride shirt", "bisexual pride shirt", "trans pride shirt"] },
      { group: "teacher", keywords: ["pride teacher shirt", "safe space teacher shirt"] },
    ],
  },
  {
    key: "summerVacation",
    category: "lifestyle",
    spanDays: 75,
    liveByDays: 40,
    product: "tee",
    colors: { cc: ["Lagoon Blue", "Watermelon", "Butter", "Chalky Mint", "Island Reef", "Bright Salmon"], gildan: ["Tropical Blue", "Coral Silk", "Daisy", "Mint Green", "Sky"] },
    niches: [
      { group: "matching", keywords: ["family vacation shirts", "family cruise shirts", "girls trip shirts", "family reunion shirts", "road trip shirts"] },
      { group: "personalized", keywords: ["custom family vacation shirts", "custom cruise shirts {year}", "custom family reunion shirt"] },
      { group: "aesthetic", keywords: ["beach shirt", "summer vibes shirt", "lake life shirt", "retro beach shirt"] },
      { group: "funny", keywords: ["funny cruise shirt", "vacation mode shirt", "drinking buddies cruise shirt"] },
      { group: "party", keywords: ["bachelorette beach shirts", "birthday trip shirts"] },
    ],
  },
  {
    key: "fathersDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 28,
    product: "tee",
    colors: { cc: ["Navy", "Blue Jean", "Grey", "Moss", "Pepper", "Khaki"], gildan: ["Navy", "Sport Grey", "Military Green", "Charcoal", "Black"] },
    niches: [
      { group: "family", keywords: ["dad shirt", "girl dad shirt", "boy dad shirt", "new dad shirt", "dad est shirt", "papa shirt"] },
      { group: "funny", keywords: ["funny dad shirt", "dad joke shirt", "dadbod shirt", "reel cool dad shirt"] },
      { group: "personalized", keywords: ["custom dad shirt with kids names", "personalized papa shirt"] },
      { group: "hobby", keywords: ["fishing dad shirt", "golf dad shirt", "grill dad shirt", "hunting dad shirt"] },
      { group: "matching", keywords: ["daddy and me shirts", "father son matching shirts"] },
    ],
  },
  {
    key: "juneteenth",
    category: "awareness",
    spanDays: 1,
    liveByDays: 18,
    product: "tee",
    colors: { cc: ["Black", "Crimson", "Mustard", "Emerald"], gildan: ["Black", "Red", "Gold", "Irish Green"] },
    niches: [
      { group: "cultural", keywords: ["juneteenth shirt", "juneteenth 1865 shirt", "free ish shirt", "black freedom shirt"] },
      { group: "family", keywords: ["juneteenth family shirts", "juneteenth kids shirt"] },
    ],
  },
  {
    key: "july4",
    category: "holiday",
    spanDays: 1,
    liveByDays: 28,
    product: "tee",
    colors: { cc: ["Navy", "Red", "White", "Washed Denim", "Ivory"], gildan: ["Navy", "Red", "White", "Royal"] },
    niches: [
      { group: "patriotic", keywords: ["4th of july shirt", "fourth of july shirt", "america shirt", "usa shirt", "retro usa shirt", "american flag shirt"] },
      { group: "funny", keywords: ["funny 4th of july shirt", "party in the usa shirt", "merica shirt", "hot dog shirt"] },
      { group: "family", keywords: ["family 4th of july shirts", "matching july 4th shirts", "kids 4th of july shirt"] },
      { group: "aesthetic", keywords: ["coquette 4th of july shirt", "all american girl shirt"] },
    ],
  },
  {
    key: "backToSchool",
    category: "occupation",
    spanDays: 30,
    liveByDays: 30,
    product: "tee",
    colors: { cc: ["Ivory", "Butter", "Blue Jean", "Chalky Mint", "Mustard"], gildan: ["Natural", "Daisy", "Light Blue", "Sand"] },
    niches: [
      { group: "teacher", keywords: ["back to school teacher shirt", "first day of school teacher shirt", "teacher team shirts", "new teacher shirt"] },
      { group: "personalized", keywords: ["custom grade level shirt", "school name teacher shirt", "custom school spirit shirt"] },
      { group: "kids", keywords: ["first day of kindergarten shirt", "first grade shirt", "pre k shirt", "back to school kids shirt"] },
      { group: "occupation", keywords: ["school counselor shirt", "school nurse shirt", "lunch lady shirt", "bus driver shirt"] },
    ],
  },
  {
    key: "gameDay",
    category: "lifestyle",
    spanDays: 120,
    liveByDays: 25,
    product: "both",
    colors: { cc: ["Black", "Ivory", "Navy", "Crimson", "Pepper"], gildan: ["Black", "White", "Navy", "Red", "Sport Grey"] },
    niches: [
      { group: "sports", keywords: ["football mom shirt", "game day shirt", "football season sweatshirt", "friday night lights shirt", "cheer mom shirt"] },
      { group: "personalized", keywords: ["custom football mom shirt with number", "custom team name shirt", "custom mascot shirt"] },
      { group: "family", keywords: ["football grandma shirt", "football sister shirt"] },
      { group: "aesthetic", keywords: ["coquette football shirt", "retro game day sweatshirt"] },
    ],
  },
  {
    key: "laborDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 18,
    product: "tee",
    colors: { cc: ["Navy", "Red", "Khaki", "Grey"], gildan: ["Navy", "Sport Grey", "Red", "Sand"] },
    niches: [
      { group: "occupation", keywords: ["labor day shirt", "blue collar shirt", "union worker shirt", "lineman shirt"] },
      { group: "funny", keywords: ["funny labor day shirt", "last weekend of summer shirt"] },
    ],
  },
  {
    key: "grandparentsDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 21,
    product: "both",
    colors: { cc: ["Ivory", "Blossom", "Sage", "Blue Jean"], gildan: ["Natural", "Sand", "Light Pink", "Sport Grey"] },
    niches: [
      { group: "family", keywords: ["grandma shirt", "nana shirt", "gigi shirt", "grandpa shirt", "papa bear shirt"] },
      { group: "personalized", keywords: ["custom grandma shirt with grandkids names", "personalized nana sweatshirt", "custom grandpa shirt"] },
      { group: "funny", keywords: ["funny grandma shirt", "grandpa joke shirt"] },
    ],
  },
  {
    key: "hispanicHeritage",
    category: "awareness",
    spanDays: 31,
    liveByDays: 18,
    product: "tee",
    colors: { cc: ["Ivory", "Watermelon", "Mustard", "Black"], gildan: ["White", "Black", "Red", "Gold"] },
    niches: [
      { group: "cultural", keywords: ["hispanic heritage month shirt", "latina shirt", "chingona shirt", "mexicana shirt", "puerto rico shirt"] },
      { group: "teacher", keywords: ["bilingual teacher shirt", "spanish teacher shirt", "maestra shirt"] },
      { group: "family", keywords: ["mama latina shirt", "abuela shirt"] },
    ],
  },
  {
    key: "fallSeason",
    category: "lifestyle",
    spanDays: 60,
    liveByDays: 30,
    product: "sweatshirt",
    colors: { cc: ["Mustard", "Yam", "Brick", "Espresso", "Ivory", "Pepper", "Sage"], gildan: ["Sand", "Dark Chocolate", "Maroon", "Military Green", "Old Gold"] },
    niches: [
      { group: "aesthetic", keywords: ["fall sweatshirt", "pumpkin spice sweatshirt", "fall vibes shirt", "cozy season sweatshirt", "hello fall shirt", "retro fall shirt"] },
      { group: "teacher", keywords: ["fall teacher shirt", "teacher pumpkin shirt"] },
      { group: "family", keywords: ["fall mama sweatshirt", "pumpkin patch family shirts"] },
      { group: "religious", keywords: ["thankful grateful blessed shirt", "fall christian shirt"] },
      { group: "pets", keywords: ["fall dog mom sweatshirt"] },
    ],
  },
  {
    key: "breastCancer",
    category: "awareness",
    spanDays: 31,
    liveByDays: 25,
    product: "both",
    colors: { cc: ["Blossom", "Black", "Neon Pink", "White"], gildan: ["Light Pink", "Safety Pink", "Black", "White"] },
    niches: [
      { group: "awareness", keywords: ["breast cancer awareness shirt", "pink ribbon shirt", "in october we wear pink shirt", "cancer survivor shirt", "fight like a girl shirt"] },
      { group: "matching", keywords: ["breast cancer team shirts", "support squad shirts"] },
      { group: "occupation", keywords: ["oncology nurse shirt", "breast cancer teacher shirt"] },
      { group: "sports", keywords: ["pink out football shirt", "pink out game day shirt"] },
    ],
  },
  {
    key: "halloween",
    category: "holiday",
    spanDays: 1,
    liveByDays: 40,
    product: "both",
    colors: { cc: ["Black", "Pepper", "Burnt Orange", "Mustard", "Ivory", "Espresso"], gildan: ["Black", "Orange", "Charcoal", "Natural", "Dark Chocolate"] },
    niches: [
      { group: "aesthetic", keywords: ["halloween sweatshirt", "spooky season sweatshirt", "retro halloween shirt", "ghost shirt", "skeleton shirt", "witchy shirt"] },
      { group: "teacher", keywords: ["halloween teacher shirt", "spooky teacher shirt", "teacher halloween costume shirt"] },
      { group: "funny", keywords: ["funny halloween shirt", "this is my costume shirt", "lazy halloween costume shirt"] },
      { group: "matching", keywords: ["family halloween shirts", "couples halloween shirt", "group halloween costume shirts"] },
      { group: "occupation", keywords: ["halloween nurse shirt", "spooky nurse sweatshirt"] },
      { group: "pets", keywords: ["halloween dog mom shirt", "black cat halloween shirt"] },
      { group: "kids", keywords: ["kids halloween shirt", "toddler halloween shirt"] },
    ],
  },
  {
    key: "diaDeMuertos",
    category: "holiday",
    spanDays: 2,
    liveByDays: 25,
    product: "tee",
    colors: { cc: ["Black", "Bright Orange", "Watermelon", "Ivory"], gildan: ["Black", "Orange", "Heliconia", "White"] },
    niches: [
      { group: "cultural", keywords: ["dia de los muertos shirt", "day of the dead shirt", "sugar skull shirt", "calavera shirt", "catrina shirt"] },
      { group: "teacher", keywords: ["dia de muertos teacher shirt", "spanish teacher day of the dead shirt"] },
    ],
  },
  {
    key: "veteransDay",
    category: "holiday",
    spanDays: 1,
    liveByDays: 21,
    product: "tee",
    colors: { cc: ["Navy", "Moss", "Khaki", "Black"], gildan: ["Navy", "Military Green", "Black", "Sand"] },
    niches: [
      { group: "patriotic", keywords: ["veterans day shirt", "veteran shirt", "proud veteran shirt", "thank you veterans shirt"] },
      { group: "family", keywords: ["proud army mom shirt", "veteran wife shirt", "proud daughter of a veteran shirt"] },
      { group: "personalized", keywords: ["custom veteran shirt branch", "personalized military shirt"] },
    ],
  },
  {
    key: "thanksgiving",
    category: "holiday",
    spanDays: 1,
    liveByDays: 28,
    product: "both",
    colors: { cc: ["Mustard", "Yam", "Brick", "Ivory", "Espresso", "Khaki"], gildan: ["Sand", "Dark Chocolate", "Old Gold", "Maroon", "Natural"] },
    niches: [
      { group: "family", keywords: ["family thanksgiving shirts", "matching thanksgiving shirts", "thankful mama shirt"] },
      { group: "funny", keywords: ["funny thanksgiving shirt", "gobble gobble shirt", "turkey day shirt", "eat drink and be thankful shirt"] },
      { group: "religious", keywords: ["thankful grateful blessed sweatshirt", "give thanks shirt"] },
      { group: "teacher", keywords: ["thankful teacher shirt", "thanksgiving teacher shirt"] },
      { group: "party", keywords: ["friendsgiving shirt", "friendsgiving squad shirts"] },
    ],
  },
  {
    key: "blackFriday",
    category: "holiday",
    spanDays: 4,
    liveByDays: 14,
    product: "both",
    colors: { cc: ["Black", "Pepper", "Ivory", "Red"], gildan: ["Black", "Charcoal", "White", "Red"] },
    niches: [
      { group: "funny", keywords: ["black friday shopping shirt", "black friday squad shirts", "shopping crew shirt", "cyber monday shirt"] },
      { group: "matching", keywords: ["black friday matching shirts", "shopping team shirts"] },
    ],
  },
  {
    key: "hanukkah",
    category: "holiday",
    spanDays: 8,
    liveByDays: 25,
    product: "both",
    colors: { cc: ["Navy", "Ice Blue", "White", "Royal Caribe"], gildan: ["Navy", "Light Blue", "White", "Royal"] },
    niches: [
      { group: "religious", keywords: ["hanukkah shirt", "hanukkah sweatshirt", "chanukah shirt", "menorah shirt", "jewish shirt"] },
      { group: "funny", keywords: ["funny hanukkah shirt", "lets get lit hanukkah shirt", "oy to the world shirt"] },
      { group: "family", keywords: ["family hanukkah shirts", "matching hanukkah shirts"] },
    ],
  },
  {
    key: "christmas",
    category: "holiday",
    spanDays: 1,
    liveByDays: 50,
    product: "sweatshirt",
    colors: { cc: ["Red", "Crimson", "Ivory", "Blue Spruce", "Light Green", "Pepper", "Chalky Mint"], gildan: ["Red", "Forest Green", "Natural", "Black", "Sand", "Cardinal Red"] },
    niches: [
      { group: "aesthetic", keywords: ["christmas sweatshirt", "retro christmas sweatshirt", "christmas tree sweatshirt", "merry christmas shirt", "coquette christmas sweatshirt", "nutcracker shirt"] },
      { group: "family", keywords: ["family christmas shirts", "matching christmas shirts", "christmas pajama shirts", "christmas mama sweatshirt"] },
      { group: "personalized", keywords: ["custom family christmas shirts {year}", "personalized christmas sweatshirt", "custom grandma christmas sweatshirt"] },
      { group: "teacher", keywords: ["christmas teacher shirt", "teacher christmas sweatshirt", "merry teacher shirt"] },
      { group: "occupation", keywords: ["christmas nurse sweatshirt", "nurse christmas shirt"] },
      { group: "funny", keywords: ["funny christmas shirt", "christmas movie watching shirt", "ugly christmas sweater shirt"] },
      { group: "religious", keywords: ["christian christmas shirt", "jesus is the reason shirt", "nativity sweatshirt"] },
      { group: "pets", keywords: ["dog mom christmas sweatshirt", "christmas cat shirt"] },
    ],
  },
];

/** Her zaman satan (tarihsiz) nisler: sezon disinda bos kalan haftalari doldurmak icin. */
export const EVERGREEN_NICHES: readonly NicheIdeaGroup[] = [
  { group: "occupation", keywords: ["nurse shirt", "teacher shirt", "social worker shirt", "dental hygienist shirt", "pharmacist shirt", "vet tech shirt", "mechanic shirt", "electrician shirt", "realtor shirt", "hairstylist shirt"] },
  { group: "family", keywords: ["mama shirt", "girl dad shirt", "aunt shirt", "best aunt ever shirt", "pregnancy announcement shirt", "big sister shirt", "uncle shirt"] },
  { group: "hobby", keywords: ["fishing shirt", "camping shirt", "hiking shirt", "gardening shirt", "bookish shirt", "book lover sweatshirt", "crochet shirt", "plant lady shirt", "coffee lover shirt"] },
  { group: "pets", keywords: ["dog mom shirt", "cat mom shirt", "custom dog face shirt", "dog dad shirt", "horse girl shirt"] },
  { group: "religious", keywords: ["christian shirt", "faith shirt", "bible verse shirt", "jesus shirt", "church shirt"] },
  { group: "funny", keywords: ["sarcastic shirt", "funny introvert shirt", "funny mom shirt", "adulting shirt"] },
  { group: "party", keywords: ["bachelorette party shirts", "birthday squad shirts", "40th birthday shirt", "50th birthday shirt", "family reunion shirts"] },
  { group: "aesthetic", keywords: ["retro sweatshirt", "western shirt", "cowgirl shirt", "boho shirt", "minimalist shirt", "comfort colors shirt"] },
  { group: "awareness", keywords: ["sobriety shirt", "recovery shirt", "mental health shirt", "dyslexia awareness shirt"] },
  { group: "personalized", keywords: ["custom name shirt", "custom text shirt", "custom photo shirt", "personalized sweatshirt"] },
];

const BY_KEY = new Map(SEASON_NICHES.map((s) => [s.key, s]));
export const seasonNiche = (key: SeasonKey): SeasonNicheInfo | undefined => BY_KEY.get(key);

/** "{year}" yer tutucusunu etkinlik yiliyla doldurur (ornek: "class of {year} shirt" -> "class of 2027 shirt"). */
export function nicheKeyword(keyword: string, year: number | null): string {
  return keyword
    .replace(/\{year\}/g, year === null ? "" : String(year))
    .replace(/\s+/g, " ")
    .trim();
}
