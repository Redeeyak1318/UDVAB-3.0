export type FestivalEvent = {
  id: string;
  title: string;
  category: string;
  image: string;
  description: string;
  date: string | null;
  time: string | null;
  venue: string | null;
  registration: string;
};

const pending = {
  date: null, time: null, venue: null, registration: "Registration pending",
};

export const featuredEvents: readonly FestivalEvent[] = [
  {
    ...pending,
    id: "robo-race",
    title: "Robo Race",
    category: "Robotics",
    image: "/images/events/robo-race.webp",
    description: "Build a robot and guide it through a timed obstacle course. Balance speed with precision on each turn.",
  },
  {
    ...pending,
    id: "code-sprint",
    title: "Code Sprint",
    category: "Programming",
    image: "/images/events/code-sprint.webp",
    description: "Solve a series of programming challenges against the clock. Test your solutions against tricky inputs.",
  },
  {
    ...pending,
    id: "iot-workshop",
    title: "IoT Workshop",
    category: "Electronics",
    image: "/images/events/iot-workshop.webp",
    description: "Connect a sensor to a microcontroller and learn how to send its readings to a connected device.",
  },
];

export const updates = [
  { title: "Explore the sample event lineup", text: "The three featured events are previews. The final lineup and schedule are awaiting confirmation." },
];

export const registrationNotice = "Registration links aren’t available yet. Confirmed events will link directly to their Google Forms.";
