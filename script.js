"use strict";

const SAVE_KEY = "gameState";
const SAVE_VERSION = 2;
const AUTOSAVE_INTERVAL = 5000;
const MAX_OFFLINE_SECONDS = 8 * 60 * 60;
const PRESTIGE_THRESHOLD = 10000000;
const SPICE_BONUS_PERCENT = 25;
const BUILDINGS = [
  { id: "prep", name: "Noodle prep", description: "A pair of extra hands", icon: "🥢", baseCost: 15, baseRate: 1, unlockAt: 0 },
  { id: "cart", name: "Street cart", description: "Broth on the go", icon: "🏮", baseCost: 100, baseRate: 8, unlockAt: 100 },
  { id: "shop", name: "Little ramen shop", description: "A seat for every neighbor", icon: "🍥", baseCost: 750, baseRate: 55, unlockAt: 1000 },
  { id: "house", name: "Noodle house", description: "The whole block is talking", icon: "🏯", baseCost: 6500, baseRate: 400, unlockAt: 10000 },
  { id: "factory", name: "Broth works", description: "Noodles as far as you can see", icon: "🏭", baseCost: 65000, baseRate: 3000, unlockAt: 100000 }
];
const MASCOTS = [
  { id: "shio-shiba", name: "Shio Shiba", icon: "🐕", unlockAt: 1000, effect: "click", bonus: 5, description: "+5% broth per bowl" },
  { id: "nori-cat", name: "Nori Cat", icon: "🐈", unlockAt: 25000, effect: "production", bonus: 5, description: "+5% kitchen output" },
  { id: "tamago-chick", name: "Tamago Chick", icon: "🐣", unlockAt: 1000000, effect: "click", bonus: 10, description: "+10% broth per bowl" },
  { id: "broth-tanuki", name: "Broth Tanuki", icon: "🦝", unlockAt: 100000000, effect: "production", bonus: 10, description: "+10% kitchen output" },
  { id: "miso-fox", name: "Miso Fox", icon: "🦊", unlockAt: 10000000000, effect: "all", bonus: 10, description: "+10% all broth" }
];
const RANKS = [
  { name: "STREET STALL", threshold: 0, description: "Unlock the street cart at 100 lifetime broth" },
  { name: "LOCAL FAVORITE", threshold: 1000, description: "Your neighborhood knows your name" },
  { name: "RAMEN REGULAR", threshold: 10000, description: "People are bringing their friends" },
  { name: "NOODLE LEGEND", threshold: 100000, description: "The whole city is lining up" },
  { name: "BROTH ICON", threshold: 1000000, description: "An empire built one bowl at a time" },
  { name: "RAMEN ROYALTY", threshold: 10000000, description: "Your name belongs in the history books" }
];

const state = {
  bank: 0,
  clickPower: 1,
  clickCount: 0,
  buildings: Object.fromEntries(BUILDINGS.map(({ id }) => [id, 0])),
  upgradeCost: 25,
  spice: 0,
  runEarned: 0,
  lifetimeEarned: 0,
  legacyRate: 0,
  savedAt: Date.now()
};

const elements = {
  bank: document.getElementById("bank"),
  rate: document.getElementById("rate"),
  clickPower: document.getElementById("clickPower"),
  clickCount: document.getElementById("clickCount"),
  clickHint: document.getElementById("clickHint"),
  spiceCount: document.getElementById("spiceCount"),
  rankName: document.getElementById("rankName"),
  progressTitle: document.getElementById("progressTitle"),
  milestoneLabel: document.getElementById("milestoneLabel"),
  milestoneProgress: document.getElementById("milestoneProgress"),
  progressTrack: document.querySelector(".progress-track"),
  nextRank: document.getElementById("nextRank"),
  lifetimeEarned: document.getElementById("lifetimeEarned"),
  prestigeReward: document.getElementById("prestigeReward"),
  prestigeButton: document.getElementById("prestigeButton"),
  shopList: document.getElementById("shopList"),
  upgradeButton: document.getElementById("upgradeButton"),
  upgradeCost: document.getElementById("upgradeCost"),
  upgradeDescription: document.getElementById("upgradeDescription"),
  saveStatus: document.getElementById("saveStatus"),
  saveLabel: document.getElementById("saveLabel"),
  saveMenu: document.getElementById("saveMenu"),
  importFile: document.getElementById("importFile"),
  toast: document.getElementById("toast"),
  bowlStage: document.querySelector(".bowl-stage"),
  mascotDisplay: document.getElementById("mascotDisplay"),
  mascotSummary: document.getElementById("mascotSummary"),
  mascotNext: document.getElementById("mascotNext")
};

let toastTimeout;
let toastIdentity = 0;
let saveBlocked = false;
let saveErrorShown = false;
let lastTick = Date.now();
let renderedMascots = null;

function formatValue(value) {
  if (!Number.isFinite(value)) return "∞";
  if (value < 1000) {
    const rounded = Math.round(value * 10) / 10;
    return rounded.toLocaleString("en-US", { maximumFractionDigits: 1 });
  }

  const suffixes = [
    "", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No",
    "Dc", "Ud", "Dd", "Td", "Qad", "Qid", "Sxd", "Spd", "Ocd", "Nod", "Vg"
  ];
  const tier = Math.min(Math.floor(Math.log10(value) / 3), suffixes.length - 1);
  if (tier === suffixes.length - 1 && value >= 1e3 ** suffixes.length) {
    return value.toExponential(2);
  }
  const shortValue = value / 1000 ** tier;
  return `${shortValue.toFixed(shortValue < 10 ? 2 : 1).replace(/\.?0+$/, "")} ${suffixes[tier]}`;
}

function multiplier() {
  return Math.pow(1 + SPICE_BONUS_PERCENT / 100, state.spice);
}

function mascotBonus(type) {
  return MASCOTS.reduce((total, mascot) => {
    if (state.lifetimeEarned < mascot.unlockAt || (mascot.effect !== type && mascot.effect !== "all")) {
      return total;
    }
    return total + mascot.bonus;
  }, 0);
}

function mascotMultiplier(type) {
  return 1 + mascotBonus(type) / 100;
}

function isBuildingUnlocked(building) {
  return state.buildings[building.id] > 0 || state.lifetimeEarned >= building.unlockAt;
}

function buildingRate(building) {
  return building.baseRate * multiplier() * mascotMultiplier("production");
}

function productionPerSecond() {
  const baseProduction = state.legacyRate + BUILDINGS.reduce((total, building) => {
    return total + state.buildings[building.id] * building.baseRate;
  }, 0);
  return baseProduction * multiplier() * mascotMultiplier("production");
}

function clickValue() {
  return state.clickPower * multiplier() * mascotMultiplier("click");
}

function buildingCost(building) {
  return Math.floor(building.baseCost * Math.pow(1.15, state.buildings[building.id]));
}

function renderShop() {
  elements.shopList.innerHTML = BUILDINGS.map((building) => `
    <article class="shop-item${isBuildingUnlocked(building) ? "" : " is-locked"}">
      <span class="building-icon" aria-hidden="true">${building.icon}</span>
      <span class="building-info">
        <span class="building-name">${building.name}</span>
        <span class="building-description">${isBuildingUnlocked(building) ? building.description : `Unlock at ${formatValue(building.unlockAt)} lifetime broth`}</span>
        <span class="building-level">${isBuildingUnlocked(building) ? `${formatValue(state.buildings[building.id])} owned · ${formatValue(buildingRate(building))}/s each` : "Kitchen milestone reward"}</span>
      </span>
      <button class="building-buy" type="button" data-building="${building.id}" aria-label="${isBuildingUnlocked(building) ? `Buy ${building.name} for ${formatValue(buildingCost(building))} broth` : `${building.name} unlocks at ${formatValue(building.unlockAt)} lifetime broth`}" ${isBuildingUnlocked(building) ? "" : "disabled"}>
        <strong>${isBuildingUnlocked(building) ? formatValue(buildingCost(building)) : "LOCKED"}</strong><span>${isBuildingUnlocked(building) ? "broth · buy" : `${formatValue(building.unlockAt)} total`}</span>
      </button>
    </article>
  `).join("");
}

function renderMascots() {
  const unlocked = MASCOTS.filter((mascot) => state.lifetimeEarned >= mascot.unlockAt);
  const nextMascot = MASCOTS.find((mascot) => state.lifetimeEarned < mascot.unlockAt);
  const signature = unlocked.map(({ id }) => id).join(",");
  if (signature === renderedMascots) return;
  renderedMascots = signature;

  elements.mascotDisplay.hidden = unlocked.length === 0;
  elements.mascotDisplay.innerHTML = unlocked.length
    ? `<span class="mascot-caption">YOUR MASCOTS</span>${unlocked.map((mascot, index) => `
      <span class="mascot-buddy" role="img" aria-label="${mascot.name}: ${mascot.description}" title="${mascot.name} · ${mascot.description}" style="--mascot-delay: ${index * -0.28}s">${mascot.icon}</span>
    `).join("")}`
    : "";

  elements.mascotSummary.hidden = unlocked.length === 0;
  if (unlocked.length) {
    const bowlBonus = mascotBonus("click");
    const kitchenBonus = mascotBonus("production");
    elements.mascotSummary.textContent = `Helping out: +${bowlBonus}% per bowl · +${kitchenBonus}% kitchen`;
  }
  elements.mascotNext.textContent = nextMascot
    ? `Next friend: ${nextMascot.name} at ${formatValue(nextMascot.unlockAt)} lifetime broth`
    : "Every ramen mascot is home!";
}

function announceNewUnlocks(previousLifetime, currentLifetime) {
  const newBusinesses = BUILDINGS.filter((building) => {
    return building.unlockAt > 0 && previousLifetime < building.unlockAt && currentLifetime >= building.unlockAt;
  }).map(({ name }) => name);
  const newMascots = MASCOTS.filter((mascot) => {
    return previousLifetime < mascot.unlockAt && currentLifetime >= mascot.unlockAt;
  }).map(({ name }) => name);
  const newlyUnlocked = [...newBusinesses, ...newMascots];
  if (newlyUnlocked.length) {
    showToast(`New unlocks: ${newlyUnlocked.join(", ")}.`, 6500);
  }
}

function currentRankIndex() {
  for (let index = RANKS.length - 1; index >= 0; index -= 1) {
    if (state.lifetimeEarned >= RANKS[index].threshold) return index;
  }
  return 0;
}

function render() {
  const rate = productionPerSecond();
  const rankIndex = currentRankIndex();
  const currentRank = RANKS[rankIndex];
  const next = RANKS[rankIndex + 1];
  const spiceReward = Math.floor(Math.sqrt(state.runEarned / PRESTIGE_THRESHOLD));
  const nextSpiceReward = spiceReward + 1;
  const nextSpiceThreshold = PRESTIGE_THRESHOLD * Math.pow(nextSpiceReward, 2);
  const progress = next
    ? Math.min(100, Math.max(0, ((state.lifetimeEarned - currentRank.threshold) / (next.threshold - currentRank.threshold)) * 100))
    : Math.min(100, Math.max(0, (state.runEarned / nextSpiceThreshold) * 100));
  const prestigeReady = spiceReward > 0;

  elements.bank.textContent = formatValue(state.bank);
  elements.rate.textContent = formatValue(rate);
  elements.clickPower.textContent = `${formatValue(clickValue())} broth`;
  elements.clickCount.textContent = formatValue(state.clickCount);
  elements.spiceCount.textContent = formatValue(state.spice);
  elements.rankName.textContent = currentRank.name;
  elements.progressTitle.textContent = next ? "Next neighborhood favorite" : "Next spice reward";
  elements.milestoneProgress.style.width = `${progress}%`;
  elements.progressTrack.setAttribute("aria-valuenow", String(Math.floor(progress)));
  elements.progressTrack.setAttribute("aria-label", next ? "Progress to next restaurant rank" : "Progress to next spice reward");
  elements.milestoneLabel.textContent = next
    ? `${formatValue(state.lifetimeEarned)} / ${formatValue(next.threshold)}`
    : `${formatValue(state.runEarned)} / ${formatValue(nextSpiceThreshold)}`;
  elements.nextRank.textContent = next
    ? next.description
    : `Earn ${formatValue(nextSpiceReward)} spice at ${formatValue(nextSpiceThreshold)} broth this run`;
  elements.lifetimeEarned.textContent = next
    ? `${formatValue(state.lifetimeEarned)} lifetime broth`
    : `${formatValue(state.runEarned)} broth this run`;
  elements.prestigeReward.textContent = prestigeReady
    ? `Start fresh for ${formatValue(spiceReward)} spice · +${SPICE_BONUS_PERCENT}% per spice`
    : `Earn your first spice at ${formatValue(PRESTIGE_THRESHOLD)} broth this run`;
  elements.prestigeButton.disabled = !prestigeReady;
  elements.prestigeButton.textContent = prestigeReady ? `New chapter · +${formatValue(spiceReward)} ✿` : "Not yet";
  renderMascots();

  elements.upgradeCost.textContent = formatValue(state.upgradeCost);
  elements.upgradeButton.disabled = state.bank < state.upgradeCost;
  elements.upgradeButton.setAttribute("aria-label", `Improve your knife for ${formatValue(state.upgradeCost)} broth`);
  elements.upgradeDescription.textContent = `Improve your knife · +1 broth per bowl (now ${formatValue(state.clickPower)}).`;

  for (const building of BUILDINGS) {
    const button = elements.shopList.querySelector(`[data-building="${building.id}"]`);
    const unlocked = isBuildingUnlocked(building);
    const cost = buildingCost(building);
    button.disabled = !unlocked || state.bank < cost;
    button.setAttribute("aria-label", unlocked
      ? `Buy ${building.name} for ${formatValue(cost)} broth`
      : `${building.name} unlocks at ${formatValue(building.unlockAt)} lifetime broth`);
    button.querySelector("strong").textContent = unlocked ? formatValue(cost) : "LOCKED";
    button.querySelector("span").textContent = unlocked ? "broth · buy" : `${formatValue(building.unlockAt)} total`;
    const level = button.parentElement.querySelector(".building-level");
    const description = button.parentElement.querySelector(".building-description");
    button.parentElement.classList.toggle("is-locked", !unlocked);
    description.textContent = unlocked ? building.description : `Unlock at ${formatValue(building.unlockAt)} lifetime broth`;
    level.textContent = unlocked
      ? `${formatValue(state.buildings[building.id])} owned · ${formatValue(buildingRate(building))}/s each`
      : "Kitchen milestone reward";
  }
}

function showToast(message, duration = 3500) {
  const identity = ++toastIdentity;
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    if (toastIdentity === identity) elements.toast.hidden = true;
  }, duration);
}

function markSaveStatus(status, label) {
  elements.saveStatus.classList.toggle("is-saving", status === "saving");
  elements.saveStatus.classList.toggle("is-error", status === "error");
  elements.saveLabel.textContent = label;
}

function saveGame() {
  if (saveBlocked) return;

  markSaveStatus("saving", "Saving…");
  state.savedAt = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, ...state }));
    saveErrorShown = false;
    markSaveStatus("saved", "Autosaved");
  } catch (error) {
    markSaveStatus("error", "Save failed");
    if (!saveErrorShown) {
      showToast("Your browser couldn’t save this game. Check your storage settings and free up some space.", 8000);
      console.error("Could not save the game to local storage.", error);
      saveErrorShown = true;
    }
  }
}

function parseSavedState(rawSave) {
  try {
    return JSON.parse(rawSave);
  } catch (error) {
    try {
      return JSON.parse(atob(rawSave));
    } catch {
      throw new Error("The saved game is not valid JSON or a recognized older save.", { cause: error });
    }
  }
}

function loadGame() {
  let rawSave;
  try {
    rawSave = localStorage.getItem(SAVE_KEY);
  } catch (error) {
    saveBlocked = true;
    markSaveStatus("error", "Storage unavailable");
    showToast("This browser is blocking local storage, so game progress cannot be saved.", 8000);
    console.error("Could not read the game save from local storage.", error);
    return;
  }
  if (!rawSave) return;

  try {
    const loaded = parseSavedState(rawSave);
    if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) {
      throw new Error("The saved game must be an object.");
    }
    if (Number.isInteger(loaded.version) && loaded.version > SAVE_VERSION) {
      saveBlocked = true;
      markSaveStatus("error", "Newer save found");
      showToast("This save belongs to a newer version of the game. It has been left untouched.", 8000);
      return;
    }

    const isLegacySave = loaded.version !== SAVE_VERSION;
    const getNumber = (value, fallback) => Number.isFinite(Number(value)) && Number(value) >= 0
      ? Number(value)
      : fallback;

    state.bank = getNumber(loaded.bank, 0);
    state.clickPower = Math.max(1, getNumber(loaded.clickPower ?? loaded.power, 1));
    state.clickCount = getNumber(loaded.clickCount ?? loaded.manualClicks, 0);
    state.upgradeCost = Math.max(1, getNumber(loaded.upgradeCost, 25));
    state.spice = getNumber(loaded.spice, 0);
    state.runEarned = getNumber(loaded.runEarned, state.bank);
    state.lifetimeEarned = getNumber(loaded.lifetimeEarned, state.runEarned);
    state.legacyRate = getNumber(loaded.legacyRate, 0);
    state.savedAt = getNumber(loaded.savedAt, Date.now());

    if (loaded.buildings && typeof loaded.buildings === "object") {
      for (const { id } of BUILDINGS) {
        state.buildings[id] = Math.floor(getNumber(loaded.buildings[id], 0));
      }
    } else if (isLegacySave) {
      const oldClickers = Math.floor(getNumber(loaded.clickers, 0));
      const oldPower = Math.max(1, getNumber(loaded.power, 1));
      state.legacyRate = oldClickers * oldPower;
    }

    const offlineSeconds = Math.min(
      MAX_OFFLINE_SECONDS,
      Math.max(0, (Date.now() - state.savedAt) / 1000)
    );
    const previousLifetime = state.lifetimeEarned;
    const offlineEarnings = productionPerSecond() * offlineSeconds;
    if (offlineEarnings > 0) {
      state.bank += offlineEarnings;
      state.runEarned += offlineEarnings;
      state.lifetimeEarned += offlineEarnings;
      announceNewUnlocks(previousLifetime, state.lifetimeEarned);
      showToast(`Welcome back! Your kitchen made ${formatValue(offlineEarnings)} broth while you were away.`, 6000);
    } else if (isLegacySave) {
      showToast("Welcome back! Your old clickers are still cooking. Your save has been upgraded.", 6000);
    }
  } catch (error) {
    saveBlocked = true;
    markSaveStatus("error", "Save unreadable");
    showToast("Your save couldn’t be loaded. It has been left untouched; check the browser console for details.", 8000);
    console.error("Could not load the saved game.", error);
  }
}

function createExportedSave() {
  return {
    format: "midnight-ramen-club-save",
    version: 1,
    exportedAt: new Date().toISOString(),
    game: {
      bank: state.bank,
      clickPower: state.clickPower,
      clickCount: state.clickCount,
      buildings: { ...state.buildings },
      upgradeCost: state.upgradeCost,
      spice: state.spice,
      runEarned: state.runEarned,
      lifetimeEarned: state.lifetimeEarned,
      legacyRate: state.legacyRate
    }
  };
}

function validateExportedSave(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
      || payload.format !== "midnight-ramen-club-save" || payload.version !== 1) {
    throw new Error("This is not a supported Midnight Ramen Club save file.");
  }

  const game = payload.game;
  if (!game || typeof game !== "object" || Array.isArray(game)) {
    throw new Error("The save file is missing its game data.");
  }

  function numberField(name, { integer = false, positive = false } = {}) {
    const value = game[name];
    if (typeof value !== "number" || !Number.isFinite(value)
        || value < 0 || (positive && value === 0)
        || (integer && !Number.isSafeInteger(value))) {
      throw new Error(`The save file contains an invalid ${name}.`);
    }
    return value;
  }

  const bank = numberField("bank");
  const clickPower = numberField("clickPower", { integer: true, positive: true });
  const clickCount = numberField("clickCount", { integer: true });
  const upgradeCost = numberField("upgradeCost", { integer: true, positive: true });
  const spice = numberField("spice", { integer: true });
  const runEarned = numberField("runEarned");
  const lifetimeEarned = numberField("lifetimeEarned");
  const legacyRate = numberField("legacyRate");

  if (bank > runEarned + Math.max(1, runEarned) * 1e-12 || lifetimeEarned < runEarned) {
    throw new Error("The save file contains inconsistent earnings.");
  }

  const sourceBuildings = game.buildings;
  if (!sourceBuildings || typeof sourceBuildings !== "object" || Array.isArray(sourceBuildings)
      || Object.keys(sourceBuildings).length !== BUILDINGS.length) {
    throw new Error("The save file contains an invalid kitchen.");
  }

  const buildings = {};
  for (const { id } of BUILDINGS) {
    const count = sourceBuildings[id];
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
      throw new Error("The save file contains an invalid kitchen.");
    }
    buildings[id] = count;
  }

  const outputMultiplier = Math.pow(1 + SPICE_BONUS_PERCENT / 100, spice);
  const rate = legacyRate + BUILDINGS.reduce((total, building) => {
    return total + buildings[building.id] * building.baseRate;
  }, 0) * outputMultiplier;
  if (!Number.isFinite(outputMultiplier) || !Number.isFinite(clickPower * outputMultiplier)
      || !Number.isFinite(rate)) {
    throw new Error("The save file contains values that are too large.");
  }

  return {
    bank,
    clickPower,
    clickCount,
    buildings,
    upgradeCost,
    spice,
    runEarned,
    lifetimeEarned,
    legacyRate,
    savedAt: Date.now()
  };
}

function exportSave() {
  elements.saveMenu.open = false;
  try {
    const contents = JSON.stringify(createExportedSave(), null, 2);
    const file = new Blob([contents], { type: "application/json" });
    const downloadUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.href = downloadUrl;
    link.download = `midnight-ramen-save-${timestamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    showToast("Your save file is ready to download.");
  } catch (error) {
    showToast("Could not export your save. Check the browser console for details.", 8000);
    console.error("Could not export the game save.", error);
  }
}

async function importSave(file) {
  if (file.size > 256 * 1024) {
    throw new Error("Save files must be smaller than 256 KB.");
  }

  const payload = JSON.parse(await file.text());
  const importedState = validateExportedSave(payload);
  if (!window.confirm("Replace your current progress with this save file? Save files are validated but cannot be authenticated in a browser-only game.")) {
    return false;
  }

  Object.assign(state, importedState);
  saveBlocked = false;
  saveErrorShown = false;
  lastTick = Date.now();
  render();
  saveGame();
  showToast("Save imported successfully.");
  return true;
}

function earn(amount) {
  const previousLifetime = state.lifetimeEarned;
  state.bank += amount;
  state.runEarned += amount;
  state.lifetimeEarned += amount;
  announceNewUnlocks(previousLifetime, state.lifetimeEarned);
}

function serveBowl() {
  const earnings = clickValue();
  state.clickCount += 1;
  earn(earnings);

  if (state.clickCount === 1) {
    elements.clickHint.textContent = "Your first bowl! Broth added above.";
  }

  const text = document.createElement("span");
  text.className = "float-text";
  text.textContent = `+${formatValue(earnings)}`;
  text.style.left = `${40 + Math.random() * 20}%`;
  text.style.top = "38%";
  elements.bowlStage.appendChild(text);
  text.addEventListener("animationend", () => text.remove(), { once: true });
  render();
  if (state.clickCount === 1) saveGame();
}

function buyBuilding(id) {
  const building = BUILDINGS.find((item) => item.id === id);
  if (!building || !isBuildingUnlocked(building)) return;
  const cost = buildingCost(building);
  if (state.bank < cost) return;

  state.bank -= cost;
  state.buildings[id] += 1;
  render();
  saveGame();
}

function improveKnife() {
  if (state.bank < state.upgradeCost) return;
  state.bank -= state.upgradeCost;
  state.clickPower += 1;
  state.upgradeCost = Math.ceil(state.upgradeCost * 1.17);
  render();
  saveGame();
}

function startNewChapter() {
  const reward = Math.floor(Math.sqrt(state.runEarned / PRESTIGE_THRESHOLD));
  if (!reward) return;

  const confirmed = window.confirm(
    `Open a new location for ${formatValue(reward)} spice?\n\nYour broth, kitchen, and knife will reset. Your spice, bowls served, and all-time progress stay with you.`
  );
  if (!confirmed) return;

  state.spice += reward;
  state.bank = 0;
  state.clickPower = 1;
  state.buildings = Object.fromEntries(BUILDINGS.map(({ id }) => [id, 0]));
  state.upgradeCost = 25;
  state.runEarned = 0;
  state.legacyRate = 0;
  render();
  saveGame();
  showToast(`A fresh start! ${formatValue(reward)} spice means your next bowls are worth more.`, 5500);
}

function resetGame() {
  if (!window.confirm("Start over from the very beginning? This permanently deletes your broth, kitchen, spice, and all-time progress.")) {
    return;
  }

  state.bank = 0;
  state.clickPower = 1;
  state.clickCount = 0;
  state.buildings = Object.fromEntries(BUILDINGS.map(({ id }) => [id, 0]));
  state.upgradeCost = 25;
  state.spice = 0;
  state.runEarned = 0;
  state.lifetimeEarned = 0;
  state.legacyRate = 0;
  render();
  saveGame();
  showToast("A fresh kitchen. Let’s make something wonderful.");
}

document.getElementById("serveButton").addEventListener("click", serveBowl);
elements.shopList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-building]");
  if (button) buyBuilding(button.dataset.building);
});
elements.upgradeButton.addEventListener("click", improveKnife);
elements.prestigeButton.addEventListener("click", startNewChapter);
document.getElementById("exportButton").addEventListener("click", exportSave);
document.getElementById("importButton").addEventListener("click", () => {
  elements.saveMenu.open = false;
  elements.importFile.click();
});
elements.importFile.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    await importSave(file);
  } catch (error) {
    showToast(`Could not import save: ${error.message}`, 8000);
    console.error("Could not import the game save.", error);
  } finally {
    elements.importFile.value = "";
  }
});
document.getElementById("resetButton").addEventListener("click", () => {
  elements.saveMenu.open = false;
  resetGame();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGame();
});
window.addEventListener("pagehide", saveGame);

renderShop();
loadGame();
render();
window.setInterval(() => {
  const now = Date.now();
  const elapsed = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, (now - lastTick) / 1000));
  lastTick = now;
  if (elapsed > 0) earn(productionPerSecond() * elapsed);
  render();
}, 100);
window.setInterval(saveGame, AUTOSAVE_INTERVAL);
