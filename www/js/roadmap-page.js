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
// RECENT SKILLS
// =======================

// A skill counts as "recent" once it has been open for at least 10 seconds.
// The list is kept per device. The inspector shows the newest 5.
const RECENT_MIN_MS = 10000;
const RECENT_SHOW = 5;
const RECENT_KEEP = 12;
let recentTimer = null;
let recentTimerFor = null;

function recentKey() {
  return (localStorage.getItem("currentUserEmail") || "") + "_ascendRecentSkills";
}

function readRecentSkills() {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey()) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function noteRecentSkill(id) {
  const list = readRecentSkills().filter((x) => x !== id);
  list.unshift(id);
  try {
    localStorage.setItem(recentKey(), JSON.stringify(list.slice(0, RECENT_KEEP)));
  } catch (e) { }
}

// Called every time the inspector is drawn. A redraw of the same skill (after an
// edit, for example) keeps the clock running instead of restarting it.
function trackRecentSkill() {
  const id = currentSkill ? currentSkill.id : null;
  if (!id || id === "root") {
    clearTimeout(recentTimer);
    recentTimer = null;
    recentTimerFor = null;
    return;
  }
  if (recentTimerFor === id) return;
  clearTimeout(recentTimer);
  recentTimerFor = id;
  recentTimer = setTimeout(() => {
    if (currentSkill && currentSkill.id === id) noteRecentSkill(id);
  }, RECENT_MIN_MS);
}

// The chain of skills from the top down to the one with this id (or null)
function findSkillPath(nodes, id, trail) {
  for (const node of nodes || []) {
    const here = trail.concat(node);
    if (node.id === id) return here;
    const found = findSkillPath(node.children, id, here);
    if (found) return found;
  }
  return null;
}

function jumpToSkill(id) {
  const path = findSkillPath(skillTree, id, []);
  if (!path) return;
  navigationStack = [makeRoot(), ...path];
  currentSkill = path[path.length - 1];
  renderInspector();
  renderRoadmap();
}

function buildRecentBlock() {
  const here = currentSkill ? currentSkill.id : null;
  const items = [];
  for (const id of readRecentSkills()) {
    if (id === here) continue;
    const path = findSkillPath(skillTree, id, []);
    if (path) items.push({ id, path });
    if (items.length >= RECENT_SHOW) break;
  }
  if (!items.length) return null;

  const box = document.createElement("details");
  box.className = "stats-card recent-skills";
  box.open = here === "root";
  box.style.cssText = "margin-bottom:12px";

  const summary = document.createElement("summary");
  summary.textContent = "Recent (" + items.length + ")";
  summary.style.cssText = "cursor:pointer;font-weight:700";
  box.appendChild(summary);

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "recent-skill-item";
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    row.style.cssText = "padding:8px 4px;border-top:1px solid rgba(255,255,255,.08);cursor:pointer";

    const name = document.createElement("div");
    name.textContent = item.path[item.path.length - 1].name;
    name.style.cssText = "font-weight:600";
    row.appendChild(name);

    if (item.path.length > 1) {
      const where = document.createElement("div");
      where.textContent = item.path.slice(0, -1).map((n) => n.name).join(" / ");
      where.style.cssText = "font-size:.8rem;opacity:.65";
      row.appendChild(where);
    }

    row.onclick = () => jumpToSkill(item.id);
    row.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        jumpToSkill(item.id);
      }
    };
    box.appendChild(row);
  });

  return box;
}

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

  const newName = (prompt("New skill name:", skill.name) || "").trim();

  if (!newName || newName === skill.name) return;

  skill.name = newName;

  saveByPerson();

  renderInspector();
  renderRoadmap();
}

// saveSkillTree does not tell the cloud during the first 2 seconds (the page saves by itself then).
// Something he tapped himself always counts, once the first sync is done.
function saveByPerson() {
  if (window.syncReady) skillTreeSyncReady = true;
  saveSkillTree();
}

// Moves a skill with all its steps and sub-skills. newParentId "" = the top of the roadmap.
function moveSkill(id, newParentId) {
  const skill = findSkillById(skillTree, id);
  const target = newParentId ? findSkillById(skillTree, newParentId) : null;

  // Never into itself or into one of its own sub-skills
  if (!skill || (newParentId && !target)) return;
  if (target && (target === skill || findSkillById(skill.children, target.id))) return;

  const parent = findParent(skillTree, id);
  if (parent === target) return;

  if (parent) parent.children = parent.children.filter((child) => child !== skill);
  else skillTree = skillTree.filter((node) => node !== skill);

  if (target) target.children.push(skill);
  else skillTree.push(skill);

  saveByPerson();

  // Stay on the skill, with the way back leading through its new place
  const path = [skill];
  for (let up = findParent(skillTree, id); up; up = findParent(skillTree, up.id)) path.unshift(up);
  navigationStack = [makeRoot(), ...path];
  currentSkill = skill;

  renderInspector();
  renderRoadmap();
}

// The list behind "Move to...": every place this skill can go
function openMoveList(skill, afterElement) {
  const old = document.getElementById("moveSkillBox");
  if (old) {
    old.remove();
    return;
  }

  const parent = findParent(skillTree, skill.id);
  const box = document.createElement("div");
  box.id = "moveSkillBox";

  const label = document.createElement("label");
  label.textContent = "Put this skill under";
  const select = document.createElement("select");
  label.appendChild(select);

  const add = (id, text, isHere) => {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = isHere ? `${text} (it is here now)` : text;
    option.disabled = isHere;
    select.appendChild(option);
  };

  add("", "My Roadmap (top)", !parent);
  const list = (nodes, depth) => nodes.forEach((node) => {
    if (node === skill) return; // leaves out its own sub-skills too
    add(node.id, "\u00a0\u00a0\u00a0".repeat(depth) + node.name, node === parent);
    list(node.children, depth + 1);
  });
  list(skillTree, 1);
  select.selectedIndex = [...select.options].findIndex((option) => !option.disabled);

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Move";
  button.disabled = select.selectedIndex < 0;
  button.onclick = () => moveSkill(skill.id, select.value);

  box.append(label, button);
  afterElement.after(box);
  select.focus();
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

// Which step is open in the editor (one at a time)
let editingStepId = null;

function startEditStep(stepId) {
  editingStepId = stepId;
  renderRoadmap();
}

function cancelEditStep() {
  editingStepId = null;
  renderRoadmap();
}

function saveEditStep(skill, stepId, title, project, notes) {
  const step = (skill.steps || []).find((s) => s.id === stepId);

  if (!step) return false;

  if (!title.trim()) return false;

  step.title = title.trim();
  step.project = project.trim();
  step.notes = notes.trim();

  editingStepId = null;

  saveSkillTree();

  renderRoadmap();

  return true;
}

// direction: -1 = up, +1 = down
function moveStep(skill, stepId, direction) {
  const steps = skill.steps || [];

  const index = steps.findIndex((s) => s.id === stepId);

  const target = index + direction;

  if (index === -1 || target < 0 || target >= steps.length) return;

  const moved = steps[index];

  steps[index] = steps[target];
  steps[target] = moved;

  saveSkillTree();

  renderRoadmap();
}

// =======================
// QUESTS LINKED TO A STEP
// =======================
// A quest keeps stepLink = { skillId, stepId, skillName, stepTitle }.
// The quests live in the same saved list the Quests page uses.


// Collapsed steps (only the title shows). Remembered on this device only.
let collapsedSteps = new Set();

try {
  collapsedSteps = new Set(JSON.parse(localStorage.getItem("ascendCollapsedSteps") || "[]"));
} catch (e) {}

function saveCollapsedSteps() {
  try {
    localStorage.setItem("ascendCollapsedSteps", JSON.stringify([...collapsedSteps]));
  } catch (e) {}
}

function toggleStepCollapsed(stepId) {
  if (collapsedSteps.has(stepId)) collapsedSteps.delete(stepId);
  else collapsedSteps.add(stepId);

  saveCollapsedSteps();

  renderRoadmap();
}

function setAllStepsCollapsed(skill, collapsed) {
  (skill.steps || []).forEach((s) => {
    if (collapsed) collapsedSteps.add(s.id);
    else collapsedSteps.delete(s.id);
  });

  saveCollapsedSteps();

  renderRoadmap();
}

function readSavedQuestList() {
  try {
    const list = JSON.parse(
      localStorage.getItem(localStorage.getItem("currentUserEmail") + "_savedQuests") || "[]",
    );
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function writeSavedQuestList(list) {
  const user = localStorage.getItem("currentUserEmail");

  if (typeof stampQuestChanges === "function") stampQuestChanges(readSavedQuestList(), list);
  localStorage.setItem(user + "_savedQuests", JSON.stringify(list));
  localStorage.setItem(user + "_savedQuests_modifiedAt", Date.now());

  if (typeof syncPush === "function") syncPush();

  // Keep the quests list inside quests.js (loaded on this page) up to date
  if (typeof loadQuests === "function") loadQuests();
}

function getStepQuests(skill, step) {
  return readSavedQuestList().filter(
    (q) => q.stepLink && q.stepLink.skillId === skill.id && q.stepLink.stepId === step.id,
  );
}

function unlinkStepQuest(questId) {
  const list = readSavedQuestList();

  const quest = list.find((q) => String(q.createdAt) === String(questId));

  if (!quest) return;

  quest.stepLink = null;

  writeSavedQuestList(list);

  renderRoadmap();
}

function buildStepQuestsBlock(skill, step) {
  const quests = getStepQuests(skill, step);

  if (quests.length === 0) return null;

  const block = document.createElement("div");

  block.className = "skill-step-quests";

  const label = document.createElement("span");

  label.className = "skill-step-label";
  label.textContent = "Quests";

  block.appendChild(label);

  quests.forEach((q) => {
    const row = document.createElement("div");

    row.className = "step-quest-item";

    const text = document.createElement("span");

    text.className = "step-quest-name";
    text.textContent = (q.completed ? "✓ " : "• ") + q.name;

    row.appendChild(text);

    const unlink = document.createElement("button");

    unlink.type = "button";
    unlink.className = "step-quest-unlink";
    unlink.textContent = "Unlink";
    unlink.title = "Stop linking this quest to the step (the quest stays)";
    unlink.onclick = () => unlinkStepQuest(q.createdAt);

    row.appendChild(unlink);

    block.appendChild(row);
  });

  return block;
}

// The edit form of one step (title, project, notes)
function buildStepEditor(skill, step) {
  const form = document.createElement("div");

  form.className = "skill-step-editor";

  function field(labelText, control) {
    const wrap = document.createElement("label");

    wrap.className = "skill-step-field";

    const span = document.createElement("span");

    span.textContent = labelText;

    wrap.appendChild(span);
    wrap.appendChild(control);

    form.appendChild(wrap);
  }

  const titleInput = document.createElement("input");

  titleInput.type = "text";
  titleInput.maxLength = 200;
  titleInput.value = step.title || "";

  // Project box is half as tall as the Notes box
  const projectInput = document.createElement("textarea");

  projectInput.rows = 3;
  projectInput.maxLength = 2000;
  projectInput.value = step.project || "";
  projectInput.placeholder = "A small project or drill for this step (optional)";

  const notesInput = document.createElement("textarea");

  notesInput.rows = 6;
  notesInput.maxLength = 5000;
  notesInput.value = step.notes || "";
  notesInput.placeholder = "Notes, rules, what to remember... (optional)";

  field("Step name", titleInput);
  field("Project", projectInput);
  field("Notes", notesInput);

  const error = document.createElement("div");

  error.className = "skill-step-error";
  error.hidden = true;
  error.textContent = "The step needs a name.";

  form.appendChild(error);

  const buttons = document.createElement("div");

  buttons.className = "skill-step-editor-buttons";

  const saveBtn = document.createElement("button");

  saveBtn.type = "button";
  saveBtn.className = "add-step-btn";
  saveBtn.textContent = "Save";

  saveBtn.onclick = () => {
    const ok = saveEditStep(
      skill,
      step.id,
      titleInput.value,
      projectInput.value,
      notesInput.value,
    );

    if (!ok) {
      error.hidden = false;
      titleInput.focus();
    }
  };

  const cancelBtn = document.createElement("button");

  cancelBtn.type = "button";
  cancelBtn.className = "skill-step-cancel";
  cancelBtn.textContent = "Cancel";

  cancelBtn.onclick = cancelEditStep;

  buttons.appendChild(saveBtn);
  buttons.appendChild(cancelBtn);

  form.appendChild(buttons);

  setTimeout(() => titleInput.focus(), 0);

  return form;
}

function removeStep(skill, stepId) {
  const step = (skill.steps || []).find((s) => s.id === stepId);

  if (!step) return;

  const confirmed = confirm(`Remove "${step.title}"?`);

  if (!confirmed) return;

  skill.steps = skill.steps.filter((s) => s.id !== stepId);

  if (editingStepId === stepId) editingStepId = null;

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

  if (steps.length > 0) {
    const allCollapsed = steps.every((s) => collapsedSteps.has(s.id));

    const collapseAllBtn = document.createElement("button");

    collapseAllBtn.type = "button";
    collapseAllBtn.className = "add-step-btn collapse-all-btn";
    collapseAllBtn.textContent = allCollapsed ? "Expand all" : "Collapse all";

    collapseAllBtn.onclick = () => {
      setAllStepsCollapsed(skill, !allCollapsed);
    };

    head.appendChild(collapseAllBtn);
  }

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

    const isCollapsed = collapsedSteps.has(step.id) && editingStepId !== step.id;

    if (isCollapsed) item.classList.add("is-collapsed");

    const collapseBtn = document.createElement("button");

    collapseBtn.type = "button";
    collapseBtn.className = "skill-step-collapse";
    collapseBtn.textContent = isCollapsed ? "▸" : "▾";
    collapseBtn.title = isCollapsed ? "Show details" : "Hide details";
    collapseBtn.setAttribute("aria-label", collapseBtn.title);
    collapseBtn.onclick = () => toggleStepCollapsed(step.id);

    item.appendChild(collapseBtn);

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

    // Editor (replaces the normal view of this step)

    if (editingStepId === step.id) {
      item.classList.add("is-editing");

      checkbox.disabled = true;

      item.appendChild(buildStepEditor(skill, step));

      list.appendChild(item);

      return;
    }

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

      const projectLabel = document.createElement("span");

      projectLabel.className = "skill-step-label";
      projectLabel.textContent = "Project";

      const projectText = document.createElement("div");

      projectText.className = "skill-step-text";
      projectText.textContent = step.project;

      project.appendChild(projectLabel);
      project.appendChild(projectText);

      body.appendChild(project);
    }

    if (step.notes) {
      const notes = document.createElement("div");

      notes.className = "skill-step-notes";

      const notesLabel = document.createElement("span");

      notesLabel.className = "skill-step-label";
      notesLabel.textContent = "Notes";

      const notesText = document.createElement("div");

      notesText.className = "skill-step-text";
      notesText.textContent = step.notes;

      notes.appendChild(notesLabel);
      notes.appendChild(notesText);

      body.appendChild(notes);
    }

    const questsBlock = buildStepQuestsBlock(skill, step);

    if (questsBlock) body.appendChild(questsBlock);

    item.appendChild(body);

    // Side: status + remove

    const side = document.createElement("div");

    side.className = "skill-step-side";

    const pill = document.createElement("span");

    pill.className = "skill-step-pill";
    pill.textContent = isDone ? "Done" : isCurrent ? "In progress" : "Locked";

    side.appendChild(pill);

    const actions = document.createElement("div");

    actions.className = "skill-step-actions";

    function actionButton(text, label, onClick, disabled) {
      const btn = document.createElement("button");

      btn.type = "button";
      btn.className = "skill-step-action";
      btn.textContent = text;
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.disabled = !!disabled;
      btn.onclick = onClick;

      actions.appendChild(btn);

      return btn;
    }

    actionButton("↑", "Move up", () => moveStep(skill, step.id, -1), index === 0);
    actionButton("↓", "Move down", () => moveStep(skill, step.id, 1), index === steps.length - 1);
    actionButton("Edit", "Edit this step", () => startEditStep(step.id));
    actionButton("+ Quest", "Make a quest for this step", () => {
      window.location.href =
        "quests.html?stepSkill=" + encodeURIComponent(skill.id) + "&stepId=" + encodeURIComponent(step.id);
    });

    const removeBtn = actionButton("Remove", "Remove this step", () => {
      removeStep(skill, step.id);
    });

    removeBtn.classList.add("skill-step-remove");

    side.appendChild(actions);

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

  trackRecentSkill();
  const recentBlock = buildRecentBlock();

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

  // Recent skills: on a skill page the list sits above the title (closed); on the top page it is open below
  if (recentBlock && currentSkill.id !== "root") inspector.appendChild(recentBlock);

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

    if (recentBlock) inspector.appendChild(recentBlock);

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

  const renameBtn = document.createElement("button");
  renameBtn.textContent = "Rename";
  renameBtn.onclick = () => renameSkill(currentSkill.id);
  buttonGroup.appendChild(renameBtn);

  const moveBtn = document.createElement("button");
  moveBtn.textContent = "Move to...";
  moveBtn.onclick = () => openMoveList(currentSkill, buttonGroup);
  buttonGroup.appendChild(moveBtn);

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

  const sidePanel = getMiniRoadmapPanel();

  // ==========================================
  // ROOT PAGE
  // ==========================================

  if (currentSkill.id === "root") {
    sidePanel.hidden = true;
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

  // The mini roadmap lives in its own panel on the left, like the details panel on the right
  sidePanel.hidden = false;
  sidePanel.innerHTML = "";

  renderMiniRoadmap(sidePanel, currentSkill);
}

// The panel to the left of the roadmap (made once, then reused)
function getMiniRoadmapPanel() {
  let panel = document.getElementById("miniRoadmapPanel");

  if (panel) return panel;

  panel = document.createElement("aside");

  panel.id = "miniRoadmapPanel";
  panel.className = "mini-roadmap-panel";
  panel.hidden = true;

  const layout = document.querySelector(".stats-layout");
  const main = document.querySelector(".roadmap-panel");

  if (layout && main) {
    layout.insertBefore(panel, main);
  } else {
    document.body.appendChild(panel);
  }

  return panel;
}

// The mini roadmap: the skill you are on, with its sub-skills under it.
// Click a sub-skill to open it.
function renderMiniRoadmap(container, skill) {
  const section = document.createElement("nav");

  section.className = "mini-roadmap";

  section.setAttribute("aria-label", "Roadmap");

  container.appendChild(section);

  const heading = document.createElement("h3");

  heading.className = "skill-section-label";
  heading.textContent = "Roadmap";

  section.appendChild(heading);

  const current = document.createElement("div");

  current.className = "mini-node mini-current";
  current.textContent = skill.name;

  section.appendChild(current);

  const children = skill.children || [];

  if (children.length === 0) {
    const empty = document.createElement("p");

    empty.className = "mini-empty";
    empty.textContent = 'No sub-skills yet. Use "+ Add Sub-skill" at the top.';

    section.appendChild(empty);

    return;
  }

  const list = document.createElement("ul");

  list.className = "mini-children";

  section.appendChild(list);

  children.forEach((child) => {
    const li = document.createElement("li");

    const btn = document.createElement("button");

    btn.type = "button";
    btn.className = "mini-node mini-child";
    btn.textContent = child.name;

    btn.onclick = () => {
      openSkill(child.id);
    };

    li.appendChild(btn);

    list.appendChild(li);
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

  // One row when it fits. On a narrow screen the skills wrap onto more rows,
  // so none of them end up outside the edges where they can't be reached.
  const count = currentSkill.children.length;

  const canvasWidth = roadmapCanvas.clientWidth;

  const mostInARow = Math.max(1, Math.floor(canvasWidth / (canvasWidth < 600 ? 110 : 130)));

  const perRow = Math.min(count, mostInARow);

  const spacing = Math.min(170, canvasWidth / perRow);

  const rowHeight = 145;

  currentSkill.children.forEach((child, index) => {
    const row = Math.floor(index / perRow);

    const inThisRow = Math.min(perRow, count - row * perRow);

    const x = canvasWidth / 2 + ((index % perRow) - (inThisRow - 1) / 2) * spacing;

    const childY = 190 + row * rowHeight;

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

  // the CSS height is only the visible part; the lines must reach the last row
  svg.style.height = `${roadmapCanvas.scrollHeight}px`;
}

// Turning the phone or resizing the window changes how many skills fit in a row
let rootWidthDrawn = window.innerWidth;

window.addEventListener("resize", () => {
  if (window.innerWidth === rootWidthDrawn) return;

  rootWidthDrawn = window.innerWidth;

  if (roadmapCanvas.querySelector(".roadmap-lines")) renderRoadmap();
});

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