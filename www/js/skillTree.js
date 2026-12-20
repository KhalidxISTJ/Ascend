let skillTree = [
  {
    id: "faith",
    name: "Faith",
    description: "Develop and strengthen your faith.",
    level: 1,
    xp: 0,
    progression: {
      learn: false,
      understand: false,
      apply: false,
      explain: false,
      practice: false,
      master: false,
    },
    children: [],
  },
  {
    id: "mind",
    name: "Mind",
    description: "Develop knowledge, thinking, and mental skills.",
    level: 1,
    xp: 0,
    progression: {
      learn: false,
      understand: false,
      apply: false,
      explain: false,
      practice: false,
      master: false,
    },
    children: [],
  },
  {
    id: "body",
    name: "Body",
    description: "Develop physical health, fitness, and discipline.",
    level: 1,
    xp: 0,
    progression: {
      learn: false,
      understand: false,
      apply: false,
      explain: false,
      practice: false,
      master: false,
    },
    children: [],
  },
  {
    id: "craft",
    name: "Craft",
    description: "Develop useful skills and create things.",
    level: 1,
    xp: 0,
    progression: {
      learn: false,
      understand: false,
      apply: false,
      explain: false,
      practice: false,
      master: false,
    },
    children: [],
  },
  {
    id: "social",
    name: "Social",
    description: "Develop communication and relationships.",
    level: 1,
    xp: 0,
    progression: {
      learn: false,
      understand: false,
      apply: false,
      explain: false,
      practice: false,
      master: false,
    },
    children: [],
  },
];

const skillUser = localStorage.getItem("currentUserEmail");
const savedSkillTree = localStorage.getItem(skillUser + "_skillTree");

if (savedSkillTree) {
  skillTree = JSON.parse(savedSkillTree);
}

// The page itself saves the tree while it loads. Those saves must NOT tell the cloud
// "this is newer", or an out-of-date device could overwrite the newer Roadmap.
let skillTreeSyncReady = false;
setTimeout(() => { skillTreeSyncReady = true; }, 2000);

function saveSkillTree() {
  const json = JSON.stringify(skillTree);
  const changed = json !== localStorage.getItem(skillUser + "_skillTree");
  localStorage.setItem(skillUser + "_skillTree", json);
  // A real change after loading: tell the cloud, so the Roadmap shows up on the other devices too
  if (changed && skillTreeSyncReady) {
    localStorage.setItem(skillUser + "_skillTree_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
  }
}

function initializeSkillProgression(nodes) {
  nodes.forEach((skill) => {
    if (!skill.progression) {
      skill.progression = {
        learn: false,
        understand: false,
        apply: false,
        explain: false,
        practice: false,
        master: false,
      };
    }

    if (!skill.children) {
      skill.children = [];
    }

    initializeSkillProgression(skill.children);
  });
}

initializeSkillProgression(skillTree);
saveSkillTree();

function setSkillProgression(skill, stage, completed) {
  if (!skill || !skill.progression) {
    return;
  }

  const stages = [
    "learn",
    "understand",
    "apply",
    "explain",
    "practice",
    "master",
  ];

  const stageIndex = stages.indexOf(stage);

  if (stageIndex === -1) {
    return;
  }

  // Completing a stage requires the previous stage
  // to already be completed.
  if (completed && stageIndex > 0) {
    const previousStage = stages[stageIndex - 1];

    if (!skill.progression[previousStage]) {
      return;
    }
  }

  skill.progression[stage] = completed;

  // If a stage is unchecked, reset everything after it.
  if (!completed) {
    for (let i = stageIndex + 1; i < stages.length; i++) {
      skill.progression[stages[i]] = false;
    }
  }

  saveSkillTree();
}

function findSkillById(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }

    const found = findSkillById(node.children, id);

    if (found) {
      return found;
    }
  }

  return null;
}

function findSkillByName(nodes, name) {
  for (const node of nodes) {
    if (node.name === name) {
      return node;
    }

    const found = findSkillByName(node.children, name);

    if (found) {
      return found;
    }
  }

  return null;
}

function findParent(nodes, id) {
  for (const node of nodes) {
    if (node.children.some((child) => child.id === id)) {
      return node;
    }

    const found = findParent(node.children, id);

    if (found) {
      return found;
    }
  }

  return null;
}

function addSkillXP(skill, amount) {
  skill.xp += amount;

  while (skill.xp >= skill.level * 100) {
    skill.xp -= skill.level * 100;
    skill.level++;
  }

  saveSkillTree();
}
