const upgradeCostFactor = 1.05;
const clickerCostFactor = 1.1;
var bank = 0;
var power = 1;
var clickers = 0;
var manualClicks = 0;
var upgradeCost = 25;
var clickerCost = 1000;

var rate = 0;
var lastBank = 0;
var clicksThisSession = 0;
var timex;
var timey;

function clicker_click() {
  manualClicks += 1;
  clicksThisSession += 1;
  bank+=power;
  refresh();
}

function refresh()
{
  $("#bank").text(formatVal(Math.floor(bank.toString())));
  $("#upgradeCost").text(formatVal(Math.floor(upgradeCost.toString())));
  $("#clickerCost").text(formatVal(Math.floor(clickerCost.toString())));
  $("#clickers").text(formatVal(clickers.toString()));
  $("#clickPower").text(formatVal(power.toString()));

  timey = Date.now()
  if (timey > timex) {
    var deltaTime = (timey-timex) / 1000;
   // console.log(deltaTime);

  }

  // instead of deltaTime, this should probably average over a longer period.
  rate = (clickers * power) * 1 / deltaTime;

  //console.log(bank - lastBank) // it's per tick, not second..


  lastBank = bank;
  $("#rate").text(formatVal(Math.floor(rate.toString())));
  timex = Date.now();
}

function gameLoop() {
  // Auto clickers clicking
  bank += power * clickers;
  refresh();
}

function upgrade() {
  if (bank >=upgradeCost) {
    bank -= upgradeCost;
    upgradeCost *= upgradeCostFactor;
    power+=1;
    saveGame();
    refresh();
  }
}

function buyAutoClicker() {
  if (bank >= clickerCost) {
    bank -= clickerCost;
    clickerCost *= clickerCostFactor;
    clickers+=1;
    saveGame();
    refresh();
  }
}

function deleteSave() {
  bank = 0;
  power = 1;
  clickers = 0;
  manualClicks = 0;
  upgradeCost = 25;
  clickerCost = 1000;
  saveGame();
  refresh();
}

function saveGame() {
  var gameState = {
  bank: bank,
  power: power,
  clickers: clickers,
  upgradeCost: upgradeCost,
  clickerCost: clickerCost,
  manualClicks: manualClicks
};
  localStorage.setItem("gameState", btoa(JSON.stringify(gameState)));

  //{"bank":10945974.10519464,"power":122,"clickers":27,"upgradeCost":2549499.392490352,"clickerCost":3303784.7894656546}
}
function loadGame() {
  var gameState = JSON.parse(atob(localStorage.getItem("gameState")));

  if (gameState) {
    bank = gameState.bank;
    power = gameState.power;
    clickers = gameState.clickers;
    upgradeCost = gameState.upgradeCost;
    clickerCost = gameState.clickerCost;
    manualClicks = gameState.manualClicks ?? 0;
    console.debug('Savegame loaded...');
  }
}

// this is probably broken..
function formatVal(val) {
  // need to start with largest first
    if (val > 1e33) {
    val = (val / 1e33).toFixed(2) + ' gg'
  }
  else if (val > 1e30) {
    val = (val / 1e30).toFixed(2) + ' ff'
  }
  else if (val > 1e27) {
    val = (val / 1e27).toFixed(2) + ' ee'
  }
  else if (val > 1e24) {
    val = (val / 1e24).toFixed(2) + ' dd'
  }
  else if (val > 1e21) {
    val = (val / 1e21).toFixed(2) + ' cc'
  }
  else if (val > 1e18) {
    val = (val / 1e18).toFixed(2) + ' bb'
  }
  else if (val > 1e15) {
    val = (val / 1e15).toFixed(2) + ' aa'
  }
  else if (val > 1e12) {
    val = (val / 1e12).toFixed(2) + ' T'
  }
  else if (val > 1e9) {
    val = (val / 1e9).toFixed(2) + ' B'
  }
  else if (val > 1e6) {
    val = (val / 1e6).toFixed(2) + ' M'
  }
  else if (val > 1e3) {
    // toFixed(2) 2 decimal places
    val = (val / 1e3).toFixed(2) + ' K'
  }
  return val;
}

$(function() {
    refresh()
    console.log( "ready!" );
    loadGame();
    setInterval(function(){gameLoop();}, 200);
    setInterval(function(){saveGame();}, 10000);
});




