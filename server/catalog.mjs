export const goals = [
  "Mindfulness",
  "Energy",
  "Flexibility",
  "Sleep",
  "Stress relief",
  "Strength",
];
export const prompts = [
  [
    "Settle in",
    "Find a comfortable spot. Let your hands rest wherever they feel at ease.",
  ],
  [
    "Listen nearby",
    "Pick out one nearby sound. Notice when it starts and fades.",
  ],
  [
    "Widen your focus",
    "Let other sounds come and go. Take a moment before moving on.",
  ],
  [
    "Look for light",
    "Find one bright shape in the room. Follow its outline with your eyes.",
  ],
  ["Notice a color", "Pick a color and see how many places you can find it."],
  [
    "Make some space",
    "Rest your hands and let your shoulders settle comfortably.",
  ],
  [
    "Move a little",
    "Choose a small, comfortable movement for your fingers or hands.",
  ],
  ["Return to stillness", "Pause and notice how your hands feel at rest."],
  ["Set the day down", "Think of one task that can wait until tomorrow."],
  [
    "A last look",
    "Choose a detail from today that you would like to remember.",
  ],
  [
    "Find a rhythm",
    "Notice a repeating sound, like a ticking clock or passing footsteps.",
  ],
  [
    "Choose what’s next",
    "Choose one small thing you want to do after this pause.",
  ],
  [
    "Gentle pressure",
    "If comfortable, bring your palms together. Press lightly and release at your own pace.",
  ],
  [
    "Find your footing",
    "Feel the surface under your feet. Gently press down, release, and pause.",
  ],
];
export const catalog = [
  [
    "Morning quiet",
    0,
    "Tune in to the sounds around you, one layer at a time.",
    [0, 1, 2],
    0,
  ],
  ["A change of pace", 1, "Follow the light and color in the room.", [3, 4], 1],
  [
    "Room to move",
    2,
    "A gentle pause for your hands, with room to move at your own pace.",
    [5, 6, 7, 0],
    2,
  ],
  [
    "Evening tide",
    3,
    "Take a little time to put the day down.",
    [0, 8, 9, 2, 7],
    3,
  ],
  [
    "In between",
    4,
    "Set one task down before you turn to the next.",
    [8, 11],
    4,
  ],
  ["Small sounds", 0, "A short listening break for a busy day.", [1, 10], 5],
  [
    "Steady ground",
    5,
    "Explore a little effort and release. Skip any movement that feels uncomfortable.",
    [13, 12, 7],
    2,
  ],
  [
    "Last light",
    3,
    "Recall one moment before you settle in for the night.",
    [9, 8],
    3,
  ],
  [
    "Fresh start",
    1,
    "Take a moment to notice the light and choose what comes next.",
    [3, 4, 11],
    1,
  ],
  ["Unwind", 2, "Give your hands a change of pace.", [6, 7], 2],
  [
    "A lighter minute",
    4,
    "Make some space between the tasks of your day.",
    [5],
    4,
  ],
  [
    "Hands together",
    5,
    "Explore a gentle hand press at your own pace.",
    [12, 7],
    5,
  ],
].map(([title, goal, description, ids, cover], i) => ({
  id: i + 1,
  title,
  goal: goals[goal],
  description,
  cover,
  seconds: 60 * ids.length,
  steps: ids.map((n) => ({
    title: prompts[n][0],
    instruction: prompts[n][1],
    seconds: 60,
  })),
}));
export const moods = ["Amazing", "Good", "Okay", "Tired", "Stressed"];
export const demoNames = [
  "My morning mix",
  "A quiet break",
  "Evening reset",
  "My focus mix",
  "Five minutes outside",
];
