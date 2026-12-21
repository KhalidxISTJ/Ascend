function importRoadmap(data) {
  function buildSkill(skill) {
    return {
      id: crypto.randomUUID(),

      name: skill.name || "New Skill",

      description: skill.description || "",

      lessonSummary: skill.lessonSummary || "",

      level: 1,

      xp: 0,

      progress: 0,

      status: "Not Started",

      difficulty: skill.difficulty || "Medium",

      estimatedHours: skill.estimatedHours || 0,

      resources: skill.resources || [],

      quests: skill.quests || [],

      notes: skill.notes || "",

      steps: (skill.steps || []).map((step) => ({
        id: crypto.randomUUID(),
        title: step.title || "Step",
        project: step.project || "",
        notes: step.notes || "",
        done: false,
      })),

      children: (skill.children || []).map(buildSkill),
    };
  }

  const rootSkill = buildSkill(data);

  // Add under the skill that is currently selected (for example Craft).
  // With nothing selected, or the top "My Roadmap" node, it goes at the top.
  const target =
    typeof currentSkill !== "undefined" &&
    currentSkill &&
    currentSkill.id !== "root" &&
    Array.isArray(currentSkill.children)
      ? currentSkill.children
      : skillTree;

  target.push(rootSkill);

  saveSkillTree();

  return rootSkill;
}
