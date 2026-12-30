// 階段二才會用到。注意：不要把真的金鑰寫在前端並上傳，任何人都看得到。
const API_KEY = "";
const API_URL = ""; // 之後指向自己的後端，再轉呼叫 Gemini / OpenAI

(function () {
  "use strict";
  const BASE = "https://api.jolpi.ca/ergast/f1/current";
  const out = document.getElementById("pw-output");
  const input = document.getElementById("pw-input");
  const buttons = document.querySelectorAll(".pw button");
  const POWER_UNITS_2026 = {
    "Red Bull": "紅牛福特（Red Bull Ford）",
    "Red Bull Racing": "紅牛福特（Red Bull Ford）",
    "Racing Bulls": "紅牛福特（Red Bull Ford）",
    "RB F1 Team": "紅牛福特（Red Bull Ford）",
    "Mercedes": "梅賽德斯（Mercedes）",
    "McLaren": "梅賽德斯（Mercedes）",
    "Williams": "梅賽德斯（Mercedes）",
    "Alpine": "梅賽德斯（Mercedes）",
    "Alpine F1 Team": "梅賽德斯（Mercedes）",
    "Ferrari": "法拉利（Ferrari）",
    "Haas": "法拉利（Ferrari）",
    "Haas F1 Team": "法拉利（Ferrari）",
    "Cadillac": "法拉利（Ferrari）",
    "Cadillac F1 Team": "法拉利（Ferrari）",
    "Aston Martin": "本田（Honda）",
    "Audi": "奧迪（Audi）"
  };
  const POWER_UNIT_CHANGES = {
    "Red Bull": "2025 本田 RBPT → 2026 紅牛福特（Red Bull Ford）",
    "Red Bull Racing": "2025 本田 RBPT → 2026 紅牛福特（Red Bull Ford）",
    "Racing Bulls": "2025 本田 RBPT → 2026 紅牛福特（Red Bull Ford）",
    "RB F1 Team": "2025 本田 RBPT → 2026 紅牛福特（Red Bull Ford）",
    "Aston Martin": "2025 梅賽德斯（Mercedes）→ 2026 本田（Honda）",
    "Alpine": "2025 雷諾（Renault）→ 2026 梅賽德斯（Mercedes）",
    "Alpine F1 Team": "2025 雷諾（Renault）→ 2026 梅賽德斯（Mercedes）",
    "Audi": "索伯（Sauber）2025 法拉利 → 奧迪（Audi）2026 廠隊動力單元",
    "Cadillac": "2026 新加入車隊：使用法拉利（Ferrari）動力單元",
    "Cadillac F1 Team": "2026 新加入車隊：使用法拉利（Ferrari）動力單元"
  };

  async function getJSON(path) {
    const url = /^https?:\/\//.test(path) ? path : BASE + path;
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return (await res.json()).MRData;
  }

  async function loadData() {
    const [d, c, s, previous] = await Promise.all([
      getJSON("/driverstandings.json"),
      getJSON("/constructorstandings.json"),
      getJSON(".json"),
      getJSON("https://api.jolpi.ca/ergast/f1/" + (new Date().getFullYear() - 1) + "/driverstandings.json")
        .catch(() => ({ StandingsTable: { StandingsLists: [] } }))
    ]);
    const dl = d.StandingsTable.StandingsLists[0];
    const cl = c.StandingsTable.StandingsLists[0];
    if (!dl || !cl) throw new Error("本賽季還沒有積分資料");
    const done = Number(dl.round);
    const left = s.RaceTable.Races.filter(r => Number(r.round) > done);

    const recentRounds = [done, done - 1, done - 2].filter(round => round > 0);
    const recentRaces = await Promise.all(recentRounds.map(async round => {
      try {
        const result = await getJSON("https://api.jolpi.ca/ergast/f1/" + dl.season + "/" + round + "/results.json");
        return result.RaceTable.Races[0] || null;
      } catch (e) {
        return null;
      }
    }));

    const nextSeasonYear = Number(dl.season) + 1;
    let nextSeasonRace = null;
    try {
      const nextSeason = await getJSON("https://api.jolpi.ca/ergast/f1/" + nextSeasonYear + ".json?limit=30");
      const races = nextSeason.RaceTable.Races || [];
      if (races.length) {
        nextSeasonRace = races[0];
      } else if (nextSeasonYear === 2027) {
        nextSeasonRace = {
          round: "1",
          raceName: "Bahrain Grand Prix",
          date: "2027-03-12–14",
          Circuit: { circuitName: "Bahrain International Circuit" }
        };
      }
    } catch (e) {
      if (nextSeasonYear === 2027) nextSeasonRace = {
        round: "1",
        raceName: "Bahrain Grand Prix",
        date: "2027-03-12–14",
        Circuit: { circuitName: "Bahrain International Circuit" }
      };
    }

    const previousList = previous.StandingsTable.StandingsLists[0];
    return { season: dl.season, round: done, drivers: dl.DriverStandings,
         teams: cl.ConstructorStandings, previousSeason: previousList ? previousList.season : null,
         previousDrivers: previousList ? previousList.DriverStandings : [], left,
         recentRaces: recentRaces.filter(Boolean), nextSeasonYear, nextSeasonRace };
  }

  function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function driverName(row) {
    return row.Driver.givenName + " " + row.Driver.familyName;
  }

  function driverDisplayName(row) {
    const english = driverName(row);
    const chinese = translatedName("drivers", english);
    return chinese ? chinese + "（" + english + "）" : english;
  }

  function translatedName(type, englishName) {
    const dictionary = window.F1_ZH && window.F1_ZH[type];
    return dictionary && dictionary[englishName] ? dictionary[englishName] : "";
  }

  function findDriver(question, data) {
    const q = normalize(question);
    return data.drivers.find(row => {
      const name = driverName(row);
      const translated = translatedName("drivers", name);
      const family = row.Driver.familyName;
      return q.includes(normalize(name)) || q.includes(normalize(family)) ||
        (translated && question.includes(translated));
    });
  }

  function findTeam(question, data) {
    const q = normalize(question);
    return data.teams.find(row => {
      const name = row.Constructor.name;
      const translated = translatedName("teams", name);
      const shortName = name.replace(/\s+F1 Team$/i, "");
      return q.includes(normalize(name)) || q.includes(normalize(shortName)) ||
        (translated && question.includes(translated));
    });
  }

  function teamDisplayName(name) {
    const chinese = translatedName("teams", name);
    return chinese ? chinese + "（" + name + "）" : name;
  }

  function recentDriverResults(row, races) {
    return races.map(race => {
      const result = (race.Results || []).find(item => item.Driver.driverId === row.Driver.driverId);
      if (!result) return race.raceName + "：未完賽或無結果";
      return raceLabel(race.raceName) + "：P" + result.position + "，" + result.points + " 分";
    });
  }

  function recentTeamResults(row, races) {
    return races.map(race => {
      const results = (race.Results || []).filter(item => item.Constructor.constructorId === row.Constructor.constructorId);
      const points = results.reduce((sum, item) => sum + Number(item.points), 0);
      const finishers = results.map(item => driverDisplayName(item) + " P" + item.position).join("、");
      return raceLabel(race.raceName) + "：" + points + " 分" + (finishers ? "（" + finishers + "）" : "");
    });
  }

  function powerUnit(name) {
    return POWER_UNITS_2026[name] || "供應商資料待確認";
  }

  function powerUnitChange(name) {
    return POWER_UNIT_CHANGES[name] || "2025 至 2026 供應商未標記為更換；請以車隊官方公告確認 2027 合約";
  }

  function driverTeamChange(row, data) {
    const previous = data.previousDrivers.find(item => item.Driver.driverId === row.Driver.driverId);
    const currentTeam = row.Constructors && row.Constructors[0] ? row.Constructors[0].name : "目前車隊未提供";
    if (!previous || !previous.Constructors || !previous.Constructors.length) {
      return data.previousSeason + " 積分榜未找到相同車手 ID；可能是新秀、回歸車手或資料 ID 不同，需再核對官方名單。";
    }
    const previousNames = previous.Constructors.map(item => item.name);
    const previousTeams = previousNames.map(teamDisplayName).join(" / ");
    return previousNames.length === 1 && previousNames[0] === currentTeam
      ? data.previousSeason + "→" + data.season + "：仍效力 " + teamDisplayName(currentTeam)
      : data.previousSeason + "→" + data.season + "：" + previousTeams + " → " + teamDisplayName(currentTeam);
  }

  function raceLabel(name) {
    const translated = translatedName("races", name);
    if (translated) return translated;
    return name === "Bahrain Grand Prix" ? "巴林大獎賽" : name;
  }

  function nextRaceLabel(data) {
    if (data.left.length) {
      const race = data.left[0];
      return "下一站是 " + raceLabel(race.raceName) + "（" + race.date + "）。";
    }
    if (!data.nextSeasonRace) {
      return "目前尚未取得 " + data.nextSeasonYear + " 年官方賽曆；賽曆公布後會自動顯示下一站。";
    }
    return data.nextSeasonYear + " 年官方賽曆的下一站是 " + raceLabel(data.nextSeasonRace.raceName) +
      "，日期 " + data.nextSeasonRace.date + "；" +
      (data.nextSeasonRace.Circuit && data.nextSeasonRace.Circuit.circuitName
        ? "賽道為 " + data.nextSeasonRace.Circuit.circuitName + "。"
        : "") + data.nextSeasonYear + " 賽季積分與參賽名單尚未由 Jolpica 提供。";
  }

  function driverSummary(row, data) {
    const currentTeam = row.Constructors && row.Constructors[0] ? row.Constructors[0].name : "車隊待確認";
    const races = recentDriverResults(row, data.recentRaces);
    return [
      ["車手", driverDisplayName(row)],
      [data.season + " 賽季成績", "第 " + row.position + " 名，" + row.points + " 分，" + row.wins + " 勝；效力 " + teamDisplayName(currentTeam)],
      ["近期轉隊", driverTeamChange(row, data)],
      ["最近三站", races.length ? races.join("；") : "目前沒有可用的分站結果"],
      ["動力單元背景", currentTeam + " 使用 " + powerUnit(currentTeam) + " 動力單元（" + data.season + " 賽季資料；不代表下一季車手席位或性能已確認）"],
      ["如何看待下一季", "這些成績可作為參考，但新賽季的車手合約、賽車升級、可靠性與賽道適配都可能改變競爭力；目前不給未經證實的勝率。"]
    ];
  }

  function teamSummary(row, data) {
    const name = row.Constructor.name;
    const races = recentTeamResults(row, data.recentRaces);
    return [
      ["車隊", teamDisplayName(name)],
      [data.season + " 賽季成績", "第 " + row.position + " 名，" + row.points + " 分，" + row.wins + " 勝"],
      ["最近三站", races.length ? races.join("；") : "目前沒有可用的分站結果"],
      ["動力單元背景", data.season + " 賽季供應商：" + powerUnit(name) + "。動力單元是競爭力因素之一，但不能單獨代表整隊速度；可靠性、底盤、空力與車手執行同樣重要。"],
      ["近年動力單元變化", powerUnitChange(name)],
      ["新賽季提醒", data.nextSeasonYear + " 車手陣容與實際賽車性能需等官方確認及新賽季比賽資料，不會直接沿用 " + data.season + " 名次當作結論。"]
    ];
  }

  function contenders(data, list, type) {
    return list.slice(0, 3).map((row, index) => {
      if (type === "drivers") {
        const team = row.Constructors && row.Constructors[0] ? row.Constructors[0].name : "車隊未提供";
        const form = recentDriverResults(row, data.recentRaces).join("；");
        return (index + 1) + ". " + driverDisplayName(row) + "；車隊：" + teamDisplayName(team) + "；" + row.points + " 分、" + row.wins + " 勝；轉隊：" + driverTeamChange(row, data) + "；近況：" + form;
      }
      const name = row.Constructor.name;
      return (index + 1) + ". " + teamDisplayName(name) + "：" + row.points + " 分、" + row.wins + " 勝；" + data.season + " 動力單元：" + powerUnit(name) + "；變化：" + powerUnitChange(name);
    }).join("\n");
  }

  function analyze(question, data) {
    const driver = findDriver(question, data);
    const team = findTeam(question, data);
    if (driver) return driverSummary(driver, data);
    if (team) return teamSummary(team, data);

    if (/下一站|下場|下一場|賽程/.test(question)) {
      const rows = [["接下來的比賽", nextRaceLabel(data)],
        ["預測更新方式", "賽季開始後會以最新積分、最近分站結果和車隊資訊更新；公布前只提供已確認的賽曆與背景。"]];
      if (/fantasy|夢幻|選角|預算|車手選擇/i.test(question)) {
        rows.push(["Fantasy 觀察重點", "比較官方 Fantasy 當季價格與近幾站得分，留意排位／正賽穩定度、車隊雙車手總分、預算餘額和可用晶片。本站目前沒有 Fantasy 即時價格或積分 API，因此不會替你編造最佳陣容；請以官方 Fantasy 頁面當季資料為準。"]);
      }
      return rows;
    }

    const driverList = data.drivers.slice().sort((a, b) => Number(b.points) - Number(a.points));
    const teamList = data.teams.slice().sort((a, b) => Number(b.points) - Number(a.points));
    return [
      ["先看哪些車手", contenders(data, driverList, "drivers")],
      ["先看哪些車隊", contenders(data, teamList, "teams")],
      ["為什麼是這些人選", "依據最近已完成賽季的積分、勝場和最近三站實際結果整理。這是候選觀察，不是冠軍預言或真實機率。"],
      ["引擎與變動", data.season + " 動力單元供應商資訊列在各車隊分析中。" + data.nextSeasonYear + " 賽季的車手名單、升級套件與可靠性仍待官方公告和比賽驗證。"],
      ["下一站", nextRaceLabel(data)]
    ];
  }

  function show(rows) {
    const card = document.createElement("dl");
    card.className = "pw-card";
    rows.forEach(([k, v]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = "【" + k + "】";
      if ((k === "車手" || k === "車隊") && !v.includes("\n")) {
        const name = document.createElement("strong");
        name.textContent = v;
        dd.appendChild(name);
      } else if (k === "近年動力單元變化" && /→|新加入/.test(v)) {
        const badge = document.createElement("span");
        badge.className = "pw-change-badge";
        badge.textContent = "動力單元變更";
        const details = document.createElement("span");
        details.className = "pw-change-details";
        details.textContent = v;
        dd.append(badge, details);
      } else if (k === "先看哪些車手" || k === "先看哪些車隊") {
        v.split("\n").forEach(line => {
          const item = document.createElement("div");
          const teamMarker = "；車隊：";
          const teamStart = line.indexOf(teamMarker);
          const teamEnd = teamStart > -1 ? line.indexOf("；", teamStart + teamMarker.length) : -1;
          if (k === "先看哪些車手" && teamStart > -1 && teamEnd > -1) {
            const name = document.createElement("strong");
            name.textContent = line.slice(0, teamStart);
            const team = document.createElement("strong");
            team.textContent = line.slice(teamStart + teamMarker.length, teamEnd);
            item.append(name, document.createTextNode(teamMarker), team, document.createTextNode(line.slice(teamEnd)));
          } else {
            const separator = line.indexOf("：");
            if (separator > -1) {
              const name = document.createElement("strong");
              name.textContent = line.slice(0, separator);
              item.append(name, document.createTextNode(line.slice(separator)));
            } else {
              item.textContent = line;
            }
          }
          dd.appendChild(item);
        });
      } else {
        dd.textContent = v;
      }
      card.append(dt, dd);
    });
    out.replaceChildren(card);
  }

  async function ask(question) {
    out.textContent = "Pit Wall 策略系統運算中…";
    buttons.forEach(b => b.disabled = true);
    try {
      const [data] = await Promise.all([loadData(), new Promise(r => setTimeout(r, 800))]);
      show(analyze(question, data));
    } catch (e) {
      out.textContent = "資料載入失敗：" + e.message + "，請稍後再試。";
    } finally {
      buttons.forEach(b => b.disabled = false);
    }
  }

  document.querySelectorAll(".pw-quick button").forEach(b =>
    b.addEventListener("click", () => { input.value = b.textContent; ask(b.textContent); }));
  document.getElementById("pw-form").addEventListener("submit", e => {
    e.preventDefault();
    if (input.value.trim()) ask(input.value.trim());
  });
})();
