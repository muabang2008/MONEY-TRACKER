let state = loadState();
if (!state.onboarded) {
  window.location.replace("index.html");
}

function save() {
  saveState(state);
}

function compute() {
  const today = localDay();
  const days = listDays(state.cycle.startDate, state.cycle.endDate);
  const vaultCents = state.vaultMoves.reduce((s, m) => s + m.deltaCents, 0);
  const poolStart = state.cycle.allowanceCents - state.cycle.fixedReserveCents - vaultCents;

  const spentByDay = {};
  for (const e of state.expenses) {
    spentByDay[e.day] = (spentByDay[e.day] || 0) + e.amountCents;
  }

  let cumulativeBefore = 0;
  let todaySnap = null;
  let resolvedCount = 0;
  const cells = [];

  days.forEach((day, idx) => {
    const daysLeftIncl = days.length - idx;
    const remainingDays = daysLeftIncl - 1;
    const spendableBefore = poolStart - cumulativeBefore;
    const startOfDay = Math.floor(Math.max(0, spendableBefore) / daysLeftIncl);
    const spent = spentByDay[day] || 0;
    const leftAfter = startOfDay - spent;
    const tomorrowAfter =
      remainingDays === 0
        ? 0
        : Math.floor(Math.max(0, spendableBefore - spent) / remainingDays);

    const hasExpense = spent > 0;
    const resolved = hasExpense || state.checkedInDays.includes(day);
    if (day <= today && resolved) resolvedCount++;

    let status = "future";
    if (day === today) {
      status = "today";
    } else if (day < today) {
      if (!resolved) status = "unresolved";
      else if (leftAfter >= 0) status = "green";
      else if (remainingDays > 0 && tomorrowAfter >= FLOOR_CENTS) status = "yellow";
      else status = "red";
    }

    if (day === today) {
      const tomorrowNow =
        remainingDays === 0
          ? 0
          : Math.floor(Math.max(0, spendableBefore - spent) / remainingDays);
      todaySnap = {
        spendableBefore,
        spentToday: spent,
        daysLeftIncl,
        remainingDays,
        startOfDay,
        leftToday: leftAfter,
        tomorrowNow
      };
    }

    cells.push({ day, num: Number(day.slice(-2)), status, spent });
    cumulativeBefore += spent;
  });

  if (!todaySnap) {
    const last = Math.max(1, days.length);
    const remainingDays = Math.max(0, last - 1);
    const spent = spentByDay[today] || 0;
    todaySnap = {
      spendableBefore: poolStart,
      spentToday: spent,
      daysLeftIncl: last,
      remainingDays,
      startOfDay: Math.floor(Math.max(0, poolStart) / last),
      leftToday: Math.floor(Math.max(0, poolStart) / last) - spent,
      tomorrowNow:
        remainingDays === 0
          ? 0
          : Math.floor(Math.max(0, poolStart - spent) / remainingDays)
    };
  }

  const futureCount = cells.filter((c) => c.status === "future").length;
  const flatPace = Math.floor(Math.max(0, poolStart) / Math.max(1, days.length));
  return { today, days, vaultCents, todaySnap, cells, futureCount, resolvedCount, flatPace };
}

function previewSpend(snap, candidateCents) {
  const leftTodayAfter = snap.leftToday - candidateCents;
  const tomorrowAfter =
    snap.remainingDays === 0
      ? 0
      : Math.floor(
          Math.max(0, snap.spendableBefore - snap.spentToday - candidateCents) /
            snap.remainingDays
        );

  let verdict = "red";
  if (leftTodayAfter >= 0) verdict = "green";
  else if (snap.remainingDays > 0 && tomorrowAfter >= FLOOR_CENTS) verdict = "yellow";

  return {
    leftTodayAfter,
    tomorrowAfter,
    deltaPerDay: tomorrowAfter - snap.tomorrowNow,
    verdict
  };
}

let lastSnap = null;

function renderPreview() {
  const el = $("preview");
  const cents = toCents($("amount").value);
  if (!Number.isFinite(cents) || cents <= 0) {
    el.className = "preview";
    el.textContent = "Type an amount to check tomorrow ($10.00/day floor).";
    return;
  }
  const p = previewSpend(lastSnap, cents);
  el.className = `preview ${p.verdict}`;
  el.textContent =
    lastSnap.remainingDays === 0
      ? `Last day — left after: ${fmt(p.leftTodayAfter)}`
      : `Tomorrow ${fmt(lastSnap.tomorrowNow)} -> ${fmt(p.tomorrowAfter)} (${fmt(p.deltaPerDay)}/day)`;
}

function render() {
  const data = compute();
  lastSnap = data.todaySnap;
  const zeroChecked = state.checkedInDays.includes(data.today);

  $("cycleLabel").textContent = `${state.cycle.startDate} to ${state.cycle.endDate}`;
  $("resolvedLabel").textContent = `${data.resolvedCount} / ${data.days.length} resolved`;
  $("leftToday").textContent = fmt(data.todaySnap.leftToday);
  $("startLimit").textContent = `Start of day: ${fmt(data.todaySnap.startOfDay)}`;
  $("tomorrowNow").textContent = `Tomorrow: ${fmt(data.todaySnap.tomorrowNow)}`;
  $("paceLabel").textContent = `Flat pace: ${fmt(data.flatPace)}/day`;
  $("vaultLabel").textContent = `Vault: ${fmt(data.vaultCents)}`;
  $("daysLeftLabel").textContent = `${data.futureCount} left after today`;

  $("zeroBtn").disabled = zeroChecked;
  $("zeroBtn").textContent = zeroChecked ? "Logged: $0" : "Log: $0";

  $("calendar").innerHTML = data.cells
    .map(
      (c) => `
      <div class="cell ${c.status}" title="${c.day}: ${fmt(c.spent)}">
        <span>${c.num}</span>
        <small>${c.spent > 0 ? `$${Math.round(c.spent / 100)}` : ""}</small>
      </div>`
    )
    .join("");

  const todays = state.expenses.filter((e) => e.day === data.today);
  const listEl = $("todayList");
  listEl.innerHTML = "";

  if (zeroChecked) {
    const row = document.createElement("div");
    row.className = "item";

    const label = document.createElement("span");
    label.textContent = "no-spend check-in";

    const right = document.createElement("span");
    const amt = document.createElement("strong");
    amt.textContent = "$0.00";

    const del = document.createElement("button");
    del.className = "del-btn";
    del.dataset.delZero = data.today;
    del.textContent = "x";

    right.append(amt, del);
    row.append(label, right);
    listEl.appendChild(row);
  }

  if (!todays.length && !zeroChecked) {
    const empty = document.createElement("span");
    empty.className = "muted";
    empty.textContent = "Nothing logged today.";
    listEl.appendChild(empty);
  } else {
    for (const e of todays) {
      const row = document.createElement("div");
      row.className = "item";

      const label = document.createElement("span");
      label.textContent = e.place ? `${e.kind} · ${e.place}` : e.kind;

      const right = document.createElement("span");
      const amt = document.createElement("strong");
      amt.textContent = fmt(e.amountCents);

      const del = document.createElement("button");
      del.className = "del-btn";
      del.dataset.del = e.id;
      del.textContent = "x";

      right.append(amt, del);
      row.append(label, right);
      listEl.appendChild(row);
    }
  }

  $("startDate").value = state.cycle.startDate;
  $("endDate").value = state.cycle.endDate;
  $("allowance").value = (state.cycle.allowanceCents / 100).toFixed(2);
  $("fixedReserve").value = (state.cycle.fixedReserveCents / 100).toFixed(2);
  renderPreview();
}

$("amount").addEventListener("input", renderPreview);

$("logBtn").addEventListener("click", () => {
  const amountCents = toCents($("amount").value);
  if (!Number.isFinite(amountCents) || amountCents <= 0) return;
  const today = localDay();
  state.checkedInDays = state.checkedInDays.filter((d) => d !== today);
  state.expenses.push({
    id: crypto.randomUUID(),
    day: today,
    amountCents,
    kind: $("kind").value,
    place: $("place").value.trim()
  });
  $("amount").value = "";
  $("place").value = "";
  save();
  render();
});

$("zeroBtn").addEventListener("click", () => {
  const today = localDay();
  if (!state.checkedInDays.includes(today)) state.checkedInDays.push(today);
  save();
  render();
});

$("lockBtn").addEventListener("click", () => {
  const cents = toCents($("vaultAmt").value);
  if (!Number.isFinite(cents) || cents <= 0) return;
  state.vaultMoves.push({ at: new Date().toISOString(), deltaCents: cents, reason: "lock" });
  $("vaultAmt").value = "";
  save();
  render();
});

$("pullBtn").addEventListener("click", () => {
  const cents = toCents($("vaultAmt").value);
  const reason = $("raidReason").value.trim();
  const vaultCents = state.vaultMoves.reduce((s, m) => s + m.deltaCents, 0);

  if (!Number.isFinite(cents) || cents <= 0) {
    alert("Enter an amount to pull out.");
    return;
  }
  if (!reason) {
    alert("Enter a reason to pull from the vault.");
    return;
  }
  if (cents > vaultCents) {
    alert(`Vault only has ${fmt(vaultCents)}.`);
    return;
  }

  state.vaultMoves.push({ at: new Date().toISOString(), deltaCents: -cents, reason });
  $("vaultAmt").value = "";
  $("raidReason").value = "";
  save();
  render();
});

$("todayList").addEventListener("click", (e) => {
  const zeroDay = e.target.getAttribute("data-del-zero");
  if (zeroDay) {
    state.checkedInDays = state.checkedInDays.filter((d) => d !== zeroDay);
    save();
    render();
    return;
  }
  const id = e.target.getAttribute("data-del");
  if (!id) return;
  state.expenses = state.expenses.filter((x) => x.id !== id);
  save();
  render();
});

$("saveSetupBtn").addEventListener("click", () => {
  const allowanceCents = toCents($("allowance").value);
  const fixedReserveCents = toCents($("fixedReserve").value);
  const startDate = $("startDate").value;
  const endDate = $("endDate").value;
  if (!startDate || !endDate || startDate > endDate) return;
  if (!Number.isFinite(allowanceCents) || !Number.isFinite(fixedReserveCents)) return;
  state.cycle = { startDate, endDate, allowanceCents, fixedReserveCents };
  save();
  render();
});

$("resetBalanceBtn").addEventListener("click", () => {
  state.onboarded = false;
  save();
  window.location.href = "index.html";
});

function checkNightReminder() {
  const hour = new Date().getHours();
  if (hour < 20 || hour > 23) return;
  const today = localDay();
  const resolved =
    state.checkedInDays.includes(today) ||
    state.expenses.some((e) => e.day === today && e.amountCents > 0);
  if (resolved) return;

  const stampKey = `mula_ping_${today}_${hour}`;
  if (localStorage.getItem(stampKey)) return;
  localStorage.setItem(stampKey, "1");

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(`Mula (${hour}:00)`, {
      body: "Log today's spend or tap $0 today."
    });
  }
}

if ("Notification" in window && Notification.permission === "default") {
  Notification.requestPermission();
}

render();
checkNightReminder();
setInterval(checkNightReminder, 60_000);
