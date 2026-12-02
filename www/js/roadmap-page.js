// =======================
// QUESTS
// =======================

const completedQuests = quests.filter((q) => q.completed).length;

const completionRate =
  quests.length === 0 ? 0 : Math.round((completedQuests / quests.length) * 100);

const roadmapTitle = document.getElementById("roadmapTitle");
const breadcrumb = document.getElementById("breadcrumb");
const roadmapCanvas = document.getElementById("roadmapCanvas");
const addRoadmapNodeBtn = document.getElementById("addRoadmapNodeBtn");

// =======================
// PLAYER
// =======================

document.getElementById("playerLevelCard").textContent = playerData.level;

document.getElementById("playerXPCard").textContent = playerData.xp;

document.getElementById("completedQuestCard").textContent = completedQuests;

document.getElementById("completionRateCard").textContent =
  completionRate + "%";

let currentSkill = null;
let navigationStack = [];
let editingSkill = false;

// =======================
// ROOT NODE
// =======================

// The root is not a real skill. It only exists so the top level of the
// roadmap can be drawn like any other page.
function makeRoot() {
  return {
    id: "root",
    name: "My Roadmap",
    level: 1,
    xp: 0,
    description: "Your overall roadmap.",
    children: skillTree,
  };
}

// =======================
// RENAME / DELETE / OPEN
// =======================

function renameSkill(id) {
  const skill = findSkillById(skillTree, id);

  if (!skill) return;

  const newName = prompt("New skill name:", skill.name);

  if (!newName) return;

  skill.name = newName;

  saveSkillTree();

  renderInspector();
  renderRoadmap();
}

function deleteSkill(id) {
  const skill = findSkillById(skillTree, id);

  if (!skill) return;

  // Prevent deleting the final skill
  if (skillTree.length === 1 && skillTree[0].id === id) {
    alert("You need at least one skill.");
    return;
  }

  const confirmed = confirm(`Delete ${skill.name} and all its sub-skills?`);

  if (!confirmed) return;

  const parent = findParent(skillTree, id);

  // Top-level skill
  if (!parent) {
    skillTree = skillTree.filter((node) => node.id !== id);
  }
  // Nested skill
  else {
    parent.children = parent.children.filter((child) => child.id !== id);
  }

  saveSkillTree();

  navigationStack = [makeRoot()];

  currentSkill = navigationStack[0];

  renderInspector();
  renderRoadmap();
}

function openSkill(id) {
  const skill = findSkillById(skillTree, id);

  if (!skill) return;

  navigationStack.push(skill);

  currentSkill = skill;

  renderInspector();
  renderRoadmap();
}

function goBack() {
  navigationStack.pop();

  currentSkill = navigationStack[navigationStack.length - 1];

  renderInspector();
  renderRoadmap();
}

// =======================
// STEPS
// =======================

// A step is { id, title, project, done }. Steps are an ordered list on a
// skill: you finish them one at a time, so later steps stay locked until
// the earlier ones are done.

function addStep(skill) {
  const title = prompt("Step name:");

  if (!title || !title.trim()) return;

  const project = prompt("Small project for this step (optional):") || "";

  if (!skill.steps) {
    skill.steps = [];
  }

  skill.steps.push({
    id: crypto.randomUUID(),
    title: title.trim(),
    project: project.trim(),
    done: false,
  });

  saveSkillTree();

  renderRoadmap();
}

function removeStep(skill, stepId) {
  const step = (skill.steps || []).find((s) => s.id === stepId);

  if (!step) return;

  const confirmed = confirm(`Remove "${step.title}"?`);

  if (!confirmed) return;

  skill.steps = skill.steps.filter((s) => s.id !== stepId);

  saveSkillTree();

  renderRoadmap();
}

function toggleStep(skill, stepId, done) {
  const step = (skill.steps || []).find((s) => s.id === stepId);

  if (!step) return;

  step.done = done;

  saveSkillTree();

  renderRoadmap();
}

function renderOverview(container, skill) {
  const section = document.createElement("section");

  section.className = "skill-block skill-overview";

  const label = document.createElement("h3");

  label.className = "skill-section-label";
  label.textContent = "Overview";

  section.appendChild(label);

  const text = document.createElement("p");

  if (skill.description) {
    text.textContent = skill.description;
  } else {
    text.className = "skill-empty-text";
    text.textContent = "No overview yet. Use Edit on the right to add one.";
  }

  section.appendChild(text);

  container.appendChild(section);
}

function renderSteps(container, skill) {
  if (!skill.steps) {
    skill.steps = [];
  }

  const steps = skill.steps;

  const doneCount = steps.filter((s) => s.done).length;

  // The first step that is not done is the one you are working on.
  const currentIndex = steps.findIndex((s) => !s.done);

  const section = document.createElement("section");

  section.className = "skill-block skill-steps";

  container.appendChild(section);

  // -------------------------
  // HEADER
  // -------------------------

  const head = document.createElement("div");

  head.className = "skill-steps-head";

  section.appendChild(head);

  const label = document.createElement("h3");

  label.className = "skill-section-label";
  label.textContent = "Steps";

  head.appendChild(label);

  const count = document.createElement("span");

  count.className = "skill-steps-count";
  count.textContent = `${doneCount} of ${steps.length} done`;

  head.appendChild(count);

  const addBtn = document.createElement("button");

  addBtn.type = "button";
  addBtn.className = "add-step-btn";
  addBtn.textContent = "+ Add Step";

  addBtn.onclick = () => {
    addStep(skill);
  };

  head.appendChild(addBtn);

  // -------------------------
  // PROGRESS BAR
  // -------------------------

  const bar = document.createElement("div");

  bar.className = "skill-steps-bar";

  const fill = document.createElement("div");

  fill.className = "skill-steps-fill";

  const percent = steps.length === 0 ? 0 : (doneCount / steps.length) * 100;

  fill.style.width = `${percent}%`;

  bar.appendChild(fill);

  section.appendChild(bar);

  // -------------------------
  // EMPTY
  // -------------------------

  if (steps.length === 0) {
    const empty = document.createElement("p");

    empty.className = "skill-empty-text";
    empty.textContent =
      "No steps yet. Add the first one, like a topic to learn with a small project.";

    section.appendChild(empty);

    return;
  }

  // -------------------------
  // LIST
  // -------------------------

  const list = document.createElement("ol");

  list.className = "skill-steps-list";

  section.appendChild(list);

  steps.forEach((step, index) => {
    const isDone = step.done;
    const isCurrent = !isDone && index === currentIndex;
    const isLocked = !isDone && !isCurrent;

    const item = document.createElement("li");

    item.className = "skill-step";

    if (isDone) item.classList.add("is-done");
    if (isCurrent) item.classList.add("is-current");
    if (isLocked) item.classList.add("is-locked");

    // Checkbox

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.id = `step-${step.id}`;
    checkbox.checked = isDone;
    checkbox.disabled = isLocked;

    checkbox.onchange = () => {
      toggleStep(skill, step.id, checkbox.checked);
    };

    item.appendChild(checkbox);

    // Body

    const body = document.createElement("div");

    body.className = "skill-step-body";

    const title = document.createElement("label");

    title.className = "skill-step-title";
    title.htmlFor = checkbox.id;

    const num = document.createElement("span");

    num.className = "skill-step-num";
    num.textContent = index + 1;

    title.appendChild(num);
    title.appendChild(document.createTextNode(step.title));

    body.appendChild(title);

    if (step.project) {
      const project = document.createElement("div");

      project.className = "skill-step-project";
      project.textContent = `Project: ${step.project}`;

      body.appendChild(project);
    }

    item.appendChild(body);

    // Side: status + remove

    const side = document.createElement("div");

    side.className = "skill-step-side";

    const pill = document.createElement("span");

    pill.className = "skill-step-pill";
    pill.textContent = isDone ? "Done" : isCurrent ? "In progress" : "Locked";

    side.appendChild(pill);

    const removeBtn = document.createElement("button");

    removeBtn.type = "button";
    removeBtn.className = "skill-step-remove";
    removeBtn.textContent = "Remove";

    removeBtn.onclick = () => {
      removeStep(skill, step.id);
    };

    side.appendChild(removeBtn);

    item.appendChild(side);

    list.appendChild(item);
  });
}

// =======================
// INSPECTOR HELPERS
// =======================

function createDropdown(options, value, onChange) {
  const select = document.createElement("select");

  options.forEach((option) => {
    const opt = document.createElement("option");

    opt.value = option;
    opt.textContent = option;

    if (option === value) {
      opt.selected = true;
    }

    select.appendChild(opt);
  });

  select.onchange = () => onChange(select.value);

  return select;
}

function createNumberInput(value, onChange) {
  const input = document.createElement("input");

  input.type = "number";
  input.value = value;

  input.oninput = () => onChange(Number(input.value));

  return input;
}

function createTextArea(value, onChange) {
  const textarea = document.createElement("textarea");

  textarea.className = "description-input";

  textarea.value = value;

  textarea.oninput = () => onChange(textarea.value);

  return textarea;
}

function createTextInput(value, onChange) {
  const input = document.createElement("input");

  input.type = "text";

  input.value = value;

  input.oninput = () => onChange(input.value);

  return input;
}

// =======================
// INSPECTOR
// =======================

function renderInspector() {
  const inspector = document.querySelector(".inspector-panel");

  inspector.innerHTML = "";

  // =========================
  // BACK
  // =========================

  if (navigationStack.length > 1) {
    const back = document.createElement("div");

    back.className = "stats-card stat-selectable";
    back.textContent = "← Back";

    back.onclick = goBack;

    inspector.appendChild(back);
  }

  // =========================
  // TITLE
  // =========================

  const title = document.createElement("h2");

  title.className = "inspector-title";
  title.textContent = currentSkill.name;

  inspector.appendChild(title);

  if (currentSkill.id === "root") {
    const info = document.createElement("p");

    info.className = "inspector-description";
    info.textContent = "Select a skill to view details.";

    inspector.appendChild(info);

    return;
  }

  // =========================
  // LEVEL + XP
  // =========================

  const level = document.createElement("p");

  level.className = "inspector-stat";
  level.textContent = `Level: ${currentSkill.level}`;

  inspector.appendChild(level);

  const xpContainer = document.createElement("div");

  xpContainer.className = "xp-container";

  const xpBar = document.createElement("div");

  xpBar.className = "xp-bar";

  const xpFill = document.createElement("div");

  xpFill.className = "xp-fill";

  const requiredXP = currentSkill.level * 100;

  const xpPercent = Math.min((currentSkill.xp / requiredXP) * 100, 100);

  xpFill.style.width = `${xpPercent}%`;

  xpBar.appendChild(xpFill);

  const xpText = document.createElement("p");

  xpText.className = "xp-text";
  xpText.textContent = `${currentSkill.xp} / ${requiredXP} XP`;

  xpContainer.appendChild(xpBar);
  xpContainer.appendChild(xpText);

  inspector.appendChild(xpContainer);

  // =========================
  // OVERVIEW (edit mode only,
  // the skill page shows it)
  // =========================

  if (editingSkill) {
    const overviewLabel = document.createElement("h3");

    overviewLabel.className = "inspector-heading";
    overviewLabel.textContent = "Overview";

    inspector.appendChild(overviewLabel);

    inspector.appendChild(
      createTextArea(currentSkill.description || "", (value) => {
        currentSkill.description = value;
      }),
    );
  }

  // =========================
  // MASTERY
  // =========================

  const masteryLabel = document.createElement("h3");

  masteryLabel.className = "inspector-heading";
  masteryLabel.textContent = "Mastery";

  inspector.appendChild(masteryLabel);

  const stages = [
    ["learn", "Learn"],
    ["understand", "Understand"],
    ["apply", "Apply"],
    ["explain", "Explain"],
    ["practice", "Practice"],
    ["master", "Master"],
  ];

  stages.forEach(([key, label], index) => {
    const row = document.createElement("label");

    row.className = "skill-progression-row";

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.checked = currentSkill.progression?.[key] || false;

    // Lock stages until the previous stage is complete.
    if (index > 0) {
      const previousKey = stages[index - 1][0];

      checkbox.disabled = !currentSkill.progression?.[previousKey];
    }

    checkbox.onchange = () => {
      setSkillProgression(currentSkill, key, checkbox.checked);

      renderInspector();
    };

    const text = document.createElement("span");

    text.textContent = label;

    row.appendChild(checkbox);
    row.appendChild(text);

    inspector.appendChild(row);
  });

  // =========================
  // SKILL DETAILS
  // =========================

  const detailsLabel = document.createElement("h3");

  detailsLabel.className = "inspector-heading";
  detailsLabel.textContent = "Skill Details";

  inspector.appendChild(detailsLabel);

  // Difficulty

  const difficultyLabel = document.createElement("h4");

  difficultyLabel.textContent = "Difficulty";

  inspector.appendChild(difficultyLabel);

  if (editingSkill) {
    inspector.appendChild(
      createDropdown(
        ["Easy", "Medium", "Hard", "Extreme"],
        currentSkill.difficulty || "Medium",
        (value) => {
          currentSkill.difficulty = value;
        },
      ),
    );
  } else {
    const difficulty = document.createElement("p");

    difficulty.className = "inspector-stat";
    difficulty.textContent = currentSkill.difficulty || "Not set";

    inspector.appendChild(difficulty);
  }

  // Estimated Hours

  const estimatedHoursLabel = document.createElement("h4");

  estimatedHoursLabel.textContent = "Estimated Hours";

  inspector.appendChild(estimatedHoursLabel);

  if (editingSkill) {
    inspector.appendChild(
      createNumberInput(currentSkill.estimatedHours || 0, (value) => {
        currentSkill.estimatedHours = value;
      }),
    );
  } else {
    const estimatedHours = document.createElement("p");

    estimatedHours.className = "inspector-stat";
    estimatedHours.textContent = currentSkill.estimatedHours || "Not set";

    inspector.appendChild(estimatedHours);
  }

  // =========================
  // RESOURCES
  // =========================

  const resourcesLabel = document.createElement("h3");

  resourcesLabel.className = "inspector-heading";
  resourcesLabel.textContent = "Resources";

  inspector.appendChild(resourcesLabel);

  const resources = currentSkill.resources || [];

  // =========================
  // VIEW MODE
  // =========================

  if (!editingSkill) {
    if (resources.length === 0) {
      const empty = document.createElement("p");

      empty.className = "inspector-empty";
      empty.textContent = "No resources added yet.";

      inspector.appendChild(empty);
    } else {
      resources.forEach((resource) => {
        const resourceCard = document.createElement("div");

        resourceCard.className = "inspector-resource";

        const resourceName =
          typeof resource === "string"
            ? resource
            : resource.name || "Unnamed resource";

        const resourceUrl =
          typeof resource === "string" ? "" : resource.url || "";

        // Resource name
        const name = document.createElement("div");

        name.className = "inspector-resource-name";
        name.textContent = resourceName;

        resourceCard.appendChild(name);

        // URL / type
        if (resourceUrl) {
          const link = document.createElement("a");

          link.className = "inspector-resource-link";
          link.href = resourceUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = resourceUrl;

          resourceCard.appendChild(link);
        }

        inspector.appendChild(resourceCard);
      });
    }
  }

  // =========================
  // EDIT MODE
  // =========================
  else {
    if (resources.length === 0) {
      const empty = document.createElement("p");

      empty.className = "inspector-empty";
      empty.textContent = "No resources added yet.";

      inspector.appendChild(empty);
    }

    resources.forEach((resource, index) => {
      const resourceContainer = document.createElement("div");

      resourceContainer.className = "inspector-resource-editor";

      // -------------------------
      // NAME
      // -------------------------

      const nameLabel = document.createElement("h4");

      nameLabel.textContent = "Resource Name";

      resourceContainer.appendChild(nameLabel);

      const resourceName =
        typeof resource === "string" ? resource : resource.name || "";

      resourceContainer.appendChild(
        createTextInput(resourceName, (value) => {
          if (typeof currentSkill.resources[index] === "string") {
            currentSkill.resources[index] = {
              name: value,
              url: "",
            };
          } else {
            currentSkill.resources[index].name = value;
          }
        }),
      );

      // -------------------------
      // URL
      // -------------------------

      const urlLabel = document.createElement("h4");

      urlLabel.textContent = "URL";

      resourceContainer.appendChild(urlLabel);

      const resourceUrl =
        typeof resource === "string" ? "" : resource.url || "";

      resourceContainer.appendChild(
        createTextInput(resourceUrl, (value) => {
          if (typeof currentSkill.resources[index] === "string") {
            currentSkill.resources[index] = {
              name: currentSkill.resources[index],
              url: value,
            };
          } else {
            currentSkill.resources[index].url = value;
          }
        }),
      );

      // -------------------------
      // REMOVE
      // -------------------------

      const removeBtn = document.createElement("button");

      removeBtn.textContent = "Remove";

      removeBtn.className = "resource-remove-btn";

      removeBtn.onclick = () => {
        currentSkill.resources.splice(index, 1);

        saveSkillTree();

        renderInspector();
      };

      resourceContainer.appendChild(removeBtn);

      inspector.appendChild(resourceContainer);
    });

    // =========================
    // ADD RESOURCE
    // =========================

    const addResourceBtn = document.createElement("button");

    addResourceBtn.textContent = "+ Add Resource";

    addResourceBtn.className = "add-resource-btn";

    addResourceBtn.onclick = () => {
      if (!currentSkill.resources) {
        currentSkill.resources = [];
      }

      currentSkill.resources.push({
        name: "",
        url: "",
      });

      saveSkillTree();

      renderInspector();
    };

    inspector.appendChild(addResourceBtn);
  }

  // =========================
  // ACTIONS
  // =========================

  const buttonGroup = document.createElement("div");

  buttonGroup.className = "inspector-actions";

  inspector.appendChild(buttonGroup);

  const editBtn = document.createElement("button");

  editBtn.textContent = editingSkill ? "Done" : "Edit";

  editBtn.onclick = () => {
    editingSkill = !editingSkill;

    if (!editingSkill) {
      saveSkillTree();

      // The overview shows on the skill page, so refresh it too.
      renderRoadmap();
    }

    renderInspector();
  };

  buttonGroup.appendChild(editBtn);


  const deleteBtn = document.createElement("button");

  deleteBtn.textContent = "Delete";

  deleteBtn.onclick = () => {
    deleteSkill(currentSkill.id);
  };

  buttonGroup.appendChild(deleteBtn);
}

// =======================
// LAYOUT HELPER
// =======================

function layoutTree(root) {
  const layout = [];

  function traverse(node, depth = 0) {
    layout.push({
      id: node.id,
      name: node.name,
      depth,
    });

    node.children.forEach((child) => {
      traverse(child, depth + 1);
    });
  }

  traverse(root);

  return layout;
}

// =======================
// ROADMAP (LEFT PANEL)
// =======================

function updateHeader() {
  roadmapTitle.textContent = currentSkill.name;

  if (currentSkill.id === "root") {
    breadcrumb.textContent =
      "Broad at the top, more specific as you go down. Select a skill to open it.";
  } else {
    breadcrumb.textContent = navigationStack
      .map((skill) => skill.name)
      .join(" / ");
  }
  addRoadmapNodeBtn.textContent =
    currentSkill.id === "root" ? "+ Add Skill" : "+ Add Sub-skill";

}

function renderRoadmap() {
  if (!currentSkill) return;

  roadmapCanvas.innerHTML = "";

  updateHeader();

  // ==========================================
  // ROOT PAGE
  // ==========================================

  if (currentSkill.id === "root") {
    renderRootRoadmap();
    return;
  }

  // ==========================================
  // SKILL PAGE
  // ==========================================

  const content = document.createElement("div");

  content.className = "roadmap-content";

  roadmapCanvas.appendChild(content);

  renderOverview(content, currentSkill);

  renderSteps(content, currentSkill);

  // ==========================================
  // ROADMAP
  // ==========================================

  const roadmapSection = document.createElement("section");

  roadmapSection.className = "roadmap-navigation";

  content.appendChild(roadmapSection);

  // Divider

  const roadmapDivider = document.createElement("div");

  roadmapDivider.className = "roadmap-divider";

  roadmapSection.appendChild(roadmapDivider);

  // Heading

  const roadmapHeading = document.createElement("h3");

  roadmapHeading.className = "skill-section-label";
  roadmapHeading.textContent = "Roadmap";

  roadmapSection.appendChild(roadmapHeading);

  // ==========================================
  // TREE WRAPPER
  // ==========================================

  const treeWrapper = document.createElement("div");

  treeWrapper.className = "roadmap-tree-wrapper";

  roadmapSection.appendChild(treeWrapper);

  // ==========================================
  // LEAF NODE
  // ==========================================

  if (!currentSkill.children || currentSkill.children.length === 0) {
    const leafMessage = document.createElement("div");

    leafMessage.className = "roadmap-leaf-message";

    leafMessage.innerHTML = `
      <strong>No sub-skills yet</strong>
      <span>
        Use "+ Add Sub-skill" at the top to break this skill into smaller ones.
      </span>
    `;

    treeWrapper.appendChild(leafMessage);

    return;
  }

  // ==========================================
  // TREE
  // ==========================================

  const treeCanvas = document.createElement("div");

  treeCanvas.className = "roadmap-tree";

  treeWrapper.appendChild(treeCanvas);

  // ==========================================
  // SVG CONNECTION LINES
  // ==========================================

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

  svg.classList.add("roadmap-lines");

  treeCanvas.appendChild(svg);

  // ==========================================
  // CURRENT SKILL NODE
  // ==========================================

  const currentNode = document.createElement("button");

  currentNode.type = "button";

  currentNode.className = "roadmap-node current-node";

  currentNode.textContent = currentSkill.name;

  treeCanvas.appendChild(currentNode);

  // ==========================================
  // CHILDREN
  // ==========================================

  const childrenContainer = document.createElement("div");

  childrenContainer.className = "roadmap-children";

  treeCanvas.appendChild(childrenContainer);

  currentSkill.children.forEach((child) => {
    const node = document.createElement("button");

    node.type = "button";

    node.className = "roadmap-node child-node";

    node.textContent = child.name;

    node.onclick = () => {
      openSkill(child.id);
    };

    childrenContainer.appendChild(node);
  });

  // ==========================================
  // DRAW CONNECTION LINES
  // ==========================================

  requestAnimationFrame(() => {
    const currentRect = currentNode.getBoundingClientRect();

    const treeRect = treeCanvas.getBoundingClientRect();

    const startX = currentRect.left + currentRect.width / 2 - treeRect.left;

    const startY = currentRect.bottom - treeRect.top;

    const childNodes = childrenContainer.querySelectorAll(".child-node");

    childNodes.forEach((node) => {
      const rect = node.getBoundingClientRect();

      const endX = rect.left + rect.width / 2 - treeRect.left;

      const endY = rect.top - treeRect.top;

      const line = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line",
      );

      line.setAttribute("x1", startX);

      line.setAttribute("y1", startY);

      line.setAttribute("x2", endX);

      line.setAttribute("y2", endY);

      line.setAttribute("stroke", "currentColor");

      line.setAttribute("stroke-width", "2");

      line.setAttribute("opacity", "0.35");

      svg.appendChild(line);
    });

    svg.setAttribute("width", treeCanvas.scrollWidth);

    svg.setAttribute("height", treeCanvas.scrollHeight);
  });
}

function renderRootRoadmap() {
  // ==========================================
  // ROOT ROADMAP
  // ==========================================

  roadmapCanvas.innerHTML = "";

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

  svg.classList.add("roadmap-lines");

  roadmapCanvas.appendChild(svg);

  // ==========================================
  // ROOT NODE
  // ==========================================

  const parentX = roadmapCanvas.clientWidth / 2;

  const parentY = 70;

  const parentNode = document.createElement("div");

  parentNode.className = "roadmap-node current-node";

  parentNode.style.left = `${parentX}px`;

  parentNode.style.top = `${parentY}px`;

  roadmapCanvas.appendChild(parentNode);

  const parentLabel = document.createElement("div");

  parentLabel.className = "roadmap-label";

  parentLabel.textContent = currentSkill.name;

  parentLabel.style.left = `${parentX}px`;

  parentLabel.style.top = `${parentY + 45}px`;

  roadmapCanvas.appendChild(parentLabel);

  // ==========================================
  // ROOT CHILDREN
  // ==========================================

  if (!currentSkill.children || currentSkill.children.length === 0) {
    const empty = document.createElement("p");

    empty.className = "empty-tree";

    empty.textContent = "No skills yet. Use + Add Skill to start.";

    roadmapCanvas.appendChild(empty);

    return;
  }

  const spacing = 170;

  const totalWidth = (currentSkill.children.length - 1) * spacing;

  const startX = roadmapCanvas.clientWidth / 2 - totalWidth / 2;

  const childY = 190;

  currentSkill.children.forEach((child, index) => {
    const x = startX + index * spacing;

    // ======================================
    // NODE
    // ======================================

    const node = document.createElement("div");

    node.className = "roadmap-node";

    node.style.left = `${x}px`;

    node.style.top = `${childY}px`;

    node.onclick = () => {
      openSkill(child.id);
    };

    roadmapCanvas.appendChild(node);

    // ======================================
    // LABEL
    // ======================================

    const label = document.createElement("div");

    label.className = "roadmap-label";

    label.textContent = child.name;

    label.style.left = `${x}px`;

    label.style.top = `${childY + 40}px`;

    roadmapCanvas.appendChild(label);

    // ======================================
    // CONNECTION
    // ======================================

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");

    line.setAttribute("x1", parentX);

    line.setAttribute("y1", parentY);

    line.setAttribute("x2", x);

    line.setAttribute("y2", childY);

    line.setAttribute("stroke", "currentColor");

    line.setAttribute("stroke-width", "2");

    line.setAttribute("opacity", "0.35");

    svg.appendChild(line);
  });

  svg.setAttribute("width", roadmapCanvas.scrollWidth);

  svg.setAttribute("height", roadmapCanvas.scrollHeight);
}

// =======================
// ADD SKILL
// =======================

function addChildSkill(parentSkill) {
  const name = prompt("Skill name:");

  if (!name) return;

  parentSkill.children.push({
    id: crypto.randomUUID(),

    name,

    description: "",

    lessonSummary: "",

    level: 1,

    xp: 0,

    progress: 0,

    status: "Not Started",

    difficulty: "Medium",

    estimatedHours: 0,

    resources: [],

    quests: [],

    steps: [],

    notes: "",

    children: [],
  });

  saveSkillTree();

  renderInspector();
  renderRoadmap();
}

addRoadmapNodeBtn.onclick = function () {
  if (!currentSkill) {
    alert("Select a skill first.");
    return;
  }

  addChildSkill(currentSkill);
};

// =======================
// MIGRATE OLD SKILLS
// =======================

// Fills in any field an older saved skill is missing, so the rest of the
// page can rely on it being there.
function migrateSkills(nodes) {
  nodes.forEach((skill) => {
    if (!skill.description) {
      skill.description = "";
    }

    if (!skill.lessonSummary) {
      skill.lessonSummary = "";
    }

    if (!skill.level) {
      skill.level = 1;
    }

    if (skill.xp === undefined) {
      skill.xp = 0;
    }

    if (!skill.children) {
      skill.children = [];
    }

    if (skill.completed === undefined) {
      skill.completed = false;
    }

    if (skill.unlocked === undefined) {
      skill.unlocked = true;
    }

    if (!skill.icon) {
      skill.icon = "";
    }

    if (skill.prerequisite === undefined) {
      skill.prerequisite = null;
    }

    if (!skill.resources) {
      skill.resources = [];
    }

    if (skill.progress === undefined) {
      skill.progress = 0;
    }

    if (!skill.status) {
      skill.status = "Not Started";
    }

    if (!skill.difficulty) {
      skill.difficulty = "Medium";
    }

    if (skill.estimatedHours === undefined) {
      skill.estimatedHours = 0;
    }

    if (!skill.notes) {
      skill.notes = "";
    }

    if (!skill.quests) {
      skill.quests = [];
    }

    if (!skill.steps) {
      skill.steps = [];
    }

    migrateSkills(skill.children);
  });
}

// =======================
// IMPORT ROADMAP (JSON FILE)
// =======================

const importBtn = document.getElementById("importRoadmapBtn");
const roadmapFile = document.getElementById("roadmapFile");

importBtn.onclick = () => {
  roadmapFile.click();
};

roadmapFile.onchange = (event) => {
  const file = event.target.files[0];

  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      const json = JSON.parse(reader.result);

      importRoadmap(json);

      migrateSkills(skillTree);
      saveSkillTree();

      navigationStack = [makeRoot()];
      currentSkill = navigationStack[0];

      renderInspector();
      renderRoadmap();

      alert("Roadmap imported!");
    } catch (err) {
      alert("Invalid roadmap JSON.");
      console.error(err);
    }
  };

  reader.readAsText(file);
};

// =======================
// START
// =======================

migrateSkills(skillTree);
saveSkillTree();

navigationStack = [makeRoot()];

currentSkill = navigationStack[0];

renderInspector();
renderRoadmap();