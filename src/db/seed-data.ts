import type { Profile } from "@/lib/profile";

/**
 * The ten demo brands from the brief (p.5), placed exactly like the square layout on p.10.
 * Plaza = cells (0,0),(1,0),(0,1),(1,1). Iso: top of screen = smallest x+y.
 * Only facts stated in the brief are used — no invented metrics or contact details.
 */
export type SeedBrand = {
  slug: string;
  x: number;
  y: number;
  icon: string; // used by placeholder art until Lane E ships real room art
  profile: Profile;
};

const p = (x: Partial<Profile> & Pick<Profile, "name" | "tagline" | "ownerName" | "category" | "country" | "story" | "cta">): Profile => ({
  contact: {},
  featuredWork: [],
  ...x,
});

export const SEED_BRANDS: SeedBrand[] = [
  {
    slug: "vestige",
    x: -1,
    y: -1,
    icon: "pillar",
    profile: p({
      building: { style: "landmark", floors: 2, rooftop: "dome", logoOnFacade: true },
      brand: { primary: "#8C6A43", accent: "#E9DCC3" },
      name: "Vestige",
      tagline: "Read or hear stories of history and myth.",
      ownerName: "Vestige",
      category: "Education",
      country: "Belgium",
      story: "Vestige turns history and mythology into stories you can read or listen to.",
      cta: { label: "Start a story", url: "https://learnvestige.app" },
      website: "https://learnvestige.app",
    }),
  },
  {
    slug: "breezedeploy",
    x: -1,
    y: 0,
    icon: "rocket",
    profile: p({
      building: { style: "glass-tower", floors: 4, rooftop: "antenna", logoOnFacade: true },
      brand: { primary: "#38A3F1", accent: "#E8F4FD" },
      name: "breezedeploy",
      tagline: "Deploy a web app from a chat command.",
      ownerName: "breezedeploy",
      category: "Developer tools",
      country: "Belgium",
      story: "Ask your agent to ship it. breezedeploy builds and deploys a web app straight from a chat command.",
      cta: { label: "Deploy something", url: "https://breezedeploy.dev" },
      website: "https://breezedeploy.dev",
    }),
  },
  {
    slug: "vital",
    x: 0,
    y: -1,
    icon: "dumbbell",
    profile: p({
      building: { style: "storefront", floors: 2, rooftop: "garden", logoOnFacade: true },
      brand: { primary: "#22C55E", accent: "#0F172A" },
      name: "VITAL",
      tagline: "Track workouts, food and water together.",
      ownerName: "VITAL",
      category: "Fitness",
      country: "Belgium",
      story: "One app for the whole routine: workouts, meals and water, tracked side by side.",
      cta: { label: "Open VITAL", url: "https://vital-web-sigma.vercel.app" },
      website: "https://vital-web-sigma.vercel.app",
    }),
  },
  {
    slug: "colateral",
    x: -1,
    y: 1,
    icon: "canvas",
    profile: p({
      building: { style: "brick-loft", floors: 3, rooftop: "terrace", logoOnFacade: true },
      brand: { primary: "#72C6BD", accent: "#F2C06B" },
      name: "CoLateral",
      tagline: "A shared canvas for AI-built tools.",
      ownerName: "Nic Vandewetering",
      category: "AI tools",
      country: "Canada",
      region: "Ontario",
      headline: "Inside Nic's basement studio",
      story:
        "A project can end up scattered across notes, files and chats. Nic brings them onto one canvas. He builds it live on YouTube, where viewers can suggest what he should tackle next.",
      price: "CA$139 one-time license",
      metric: { value: "10", label: "licenses sold", asOf: "2026-12-03" },
      cta: { label: "Explore the tools", url: "https://colateralai.com" },
      featuredWork: [{ title: "Watch a build with Nic", description: "Follow a feature from idea to demo." }],
      website: "https://colateralai.com",
    }),
  },
  {
    slug: "novafront",
    x: 1,
    y: -1,
    icon: "easel",
    profile: p({
      building: { style: "studio", floors: 2, rooftop: "garden", logoOnFacade: true },
      brand: { primary: "#7C5CFF", accent: "#F5F3FF" },
      name: "NovaFront",
      tagline: "Portfolio sites and bookings for freelancers.",
      ownerName: "NovaFront",
      category: "Web design",
      country: "Belgium",
      story: "Freelancers get a portfolio site that also takes bookings, so the work and the calendar live in one place.",
      cta: { label: "See NovaFront", url: "https://novafront.cc" },
      website: "https://novafront.cc",
    }),
  },
  {
    slug: "hey-quad",
    x: 0,
    y: 2,
    icon: "phone",
    profile: p({
      building: { style: "office", floors: 3, rooftop: "antenna", logoOnFacade: true },
      brand: { primary: "#F97316", accent: "#FFF7ED" },
      name: "Hey Quad",
      tagline: "Business phones with an AI receptionist.",
      ownerName: "Hey Quad",
      category: "Telephony",
      country: "Belgium",
      story: "A business phone line where an AI receptionist answers, routes and takes messages.",
      cta: { label: "Call the receptionist", url: "https://heyquad.com" },
      website: "https://heyquad.com",
    }),
  },
  {
    slug: "dollarvibeclub",
    x: 2,
    y: 0,
    icon: "square",
    profile: p({
      building: { style: "landmark", floors: 2, rooftop: "terrace", logoOnFacade: true },
      brand: { primary: "#F2C06B", accent: "#10151D" },
      name: "DollarVibeClub",
      tagline: "A virtual square for the Vibe Club community.",
      ownerName: "DollarVibeClub",
      category: "Community",
      country: "Belgium",
      story: "The home square of the Vibe Club community: builders meet, share launches and run buildathons like this one.",
      cta: { label: "Join the club", url: "https://dollarvibeclub.com" },
      website: "https://dollarvibeclub.com",
    }),
  },
  {
    slug: "tommyyipxyz",
    x: 1,
    y: 2,
    icon: "camera",
    profile: p({
      building: { style: "studio", floors: 3, rooftop: "billboard", signText: "TOMMYYIPXYZ", logoOnFacade: true },
      brand: { primary: "#E5322D", accent: "#FFFFFF" },
      name: "TOMMYYIPXYZ",
      tagline: "YouTube channel for people building with AI.",
      ownerName: "Tommy",
      category: "YouTube creator",
      country: "Belgium",
      story: "Watch a build from first prompt to working app, including the fixes that short tutorials skip.",
      metric: { value: "305K", label: "YouTube subscribers", asOf: "2026-12-03" },
      cta: { label: "Watch the channel", url: "https://youtube.com/@TOMMYYIPXYZ" },
      contact: { label: "Contact Tommy", url: "https://youtube.com/@TOMMYYIPXYZ" },
      featuredWork: [
        { title: "Live build replays", description: "Watch a build from scratch.", url: "https://youtube.com/@TOMMYYIPXYZ" },
        { title: "DollarVibeClub", description: "Meet the builder community.", url: "https://dollarvibeclub.com" },
      ],
      website: "https://youtube.com/@TOMMYYIPXYZ",
    }),
  },
  {
    slug: "b2g-pomodoro",
    x: 2,
    y: 1,
    icon: "stopwatch",
    profile: p({
      building: { style: "storefront", floors: 2, rooftop: "garden", logoOnFacade: true },
      brand: { primary: "#E8604C", accent: "#FDE7D9" },
      name: "B2G Pomodoro",
      tagline: "A focus timer set in painted scenery.",
      ownerName: "B2G Pomodoro",
      category: "Productivity",
      country: "Belgium",
      story: "A pomodoro timer that drops you into painted scenery while you focus.",
      cta: { label: "Start focusing", url: "https://b2gpomodoro.me" },
      website: "https://b2gpomodoro.me",
    }),
  },
  {
    slug: "yiplabs",
    x: 2,
    y: 2,
    icon: "laptop",
    profile: p({
      building: { style: "office", floors: 3, rooftop: "flat", logoOnFacade: true },
      brand: { primary: "#2563EB", accent: "#DBEAFE" },
      name: "YipLabs.be",
      tagline: "Hunter builds custom WordPress websites.",
      ownerName: "Hunter",
      category: "Web design",
      country: "Belgium",
      story: "Hunter designs and builds custom WordPress websites for businesses.",
      cta: { label: "Visit YipLabs", url: "https://yiplabs.be" },
      website: "https://yiplabs.be",
    }),
  },
];

/** Default mainframe hotspot used by placeholder art (front-right of the floor). */
export const DEFAULT_MAINFRAME = { x: 330, y: 300, w: 80, h: 80 };
