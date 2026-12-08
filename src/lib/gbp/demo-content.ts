/** Sample content for DEMO data only. Names and texts are fictional. */
export const DEMO_NAMES = [
  "Priya Reddy", "Arjun Rao", "Sneha Kulkarni", "Rahul Varma", "Ananya Iyer", "Karthik Nair", "Divya Sharma",
  "Vikram Goud", "Lakshmi Prasanna", "Sai Teja", "Harsha Vardhan", "Meghana Rao", "Rohit Jain", "Pooja Menon",
  "Aditya Chowdary", "Kavya Srinivas", "Nikhil Patel", "Swathi Reddy", "Manoj Kumar", "Ritika Singh",
  "Farhan Ali", "Deepika Naidu", "Srikanth Yadav", "Anjali Desai", "Varun Bhat", "Bhavana K", "Imran Shaikh",
  "Tejaswini M", "Ravi Shankar", "Nandini Gupta", "Akhil Reddy", "Shreya Ghosh", "Gautham Krishna",
];

const POS = [
  "Loved the {dish}, and the ambience was so relaxing. Staff were very friendly and attentive.",
  "Excellent {dish}! Service was quick and the place is beautifully done up.",
  "One of the best {dish} I have had in Hyderabad. Great music and lovely vibe.",
  "Wonderful evening with family. The {dish} was delicious and hospitality was top notch.",
  "Amazing experience, the {dish} were fresh and tasty. Will definitely visit again.",
  "Superb place for a weekend outing. Highly recommend the {dish}.",
];
const MID = [
  "The {dish} was good but the wait time was a bit long on a Saturday.",
  "Nice ambience, {dish} was okay. Service could be faster.",
  "Decent experience overall. The {dish} could be a little better.",
];
const NEG = [
  "The {dish} was cold when served and the service was slow.",
  "Disappointing visit, the {dish} was bland and overpriced.",
  "Waited a long time for the {dish}. Staff seemed busy and did not check on us.",
];

export const DISHES: Record<string, string[]> = {
  default: ["biryani", "starters", "desserts", "mocktails", "filter coffee"],
  bar: ["cocktails", "starters", "rooftop view", "DJ night", "mocktails"],
  cafe: ["coffee", "brunch", "pasta", "desserts", "sandwiches"],
  south: ["dosa", "filter coffee", "thali", "idli", "Chettinad chicken"],
  venue: ["lake view", "decoration", "event hall", "catering", "hospitality"],
  fine: ["tasting menu", "desserts", "wine pairing", "pasta", "service"],
};

export function demoComment(rating: number, title: string, rand: () => number): string {
  const t = title.toLowerCase();
  const key = /bar|sky|noir/.test(t) ? "bar" : /brew|cafe/.test(t) ? "cafe" : /native|dravida|roots/.test(t) ? "south" : /shobha|collective/.test(t) ? "venue" : /mirabilis/.test(t) ? "fine" : "default";
  const dishes = DISHES[key];
  const dish = dishes[Math.floor(rand() * dishes.length)];
  const pool = rating >= 4 ? POS : rating === 3 ? MID : NEG;
  return pool[Math.floor(rand() * pool.length)].replace("{dish}", dish);
}
