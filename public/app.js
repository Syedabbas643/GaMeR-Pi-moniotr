function numOrZero(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function fmtMB(val) {
  return `${numOrZero(val)} MB`;
}

const centerTextPlugin = {
  id: "centerText",
  afterDraw: (chart) => {
    const options = chart.config.options.plugins.centerText;
    if (!options || !options.display) return;
    const { ctx, chartArea: { top, right, bottom, left, width, height } } = chart;
    ctx.save();
    ctx.font = options.font || "bold 24px Arial";
    ctx.fillStyle = options.color || "#eee";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(options.text || "", left + width / 2, top + height / 2);
    ctx.restore();
  }
};

async function loadStats() {
  try {
    const res = await fetch("/api/stats");
    const data = await res.json();

    document.getElementById("uptime").textContent = data.uptime.formatted;

    const memRow = document.getElementById("mem-table-row");

    if (memRow) {
      const mem = data.memory || {};

      const total = fmtMB(mem.total);
      const available = fmtMB(mem.available);

      const totalMB = Number(mem.total) || 0;
      const availableMB = Number(mem.available) || 0;
      const usedMB = Math.max(0, totalMB - availableMB);

      const usedPercent = totalMB > 0
        ? ((usedMB / totalMB) * 100).toFixed(1)
        : "0.0";
      const usage = Number(usedPercent);

      const usageClass =
        usage >= 80
      ? "alert-crit"
      : usage >= 50
        ? "alert-warn"
        : "alert-ok";

      memRow.innerHTML = `
        <div class="network-interface">
          <span class="metric-label">Total:</span> ${total}<br>
          <span class="metric-label">Used:</span> ${usedMB} MB<br>
          <span class="metric-label">Usage:</span>
          <span class="${usageClass}">${usedPercent}%</span><br>
          <span class="metric-label">Available:</span> ${available}
        </div>
      `;
    }

    const cpuTemp = Number(data.temperature.cpu);
    const gpuTemp = Number(data.temperature.gpu);
    const cpuload = Number(data.cpu.load1min);

    const cpuClass =
      cpuTemp > 75
        ? "alert-crit"
        : cpuTemp > 55
          ? "alert-warn"
          : "alert-ok";

    const gpuClass =
      gpuTemp > 75
        ? "alert-crit"
        : gpuTemp > 55
          ? "alert-warn"
          : "alert-ok";

    const cpuloadClass =
      cpuload > 65
        ? "alert-crit"
        : cpuload > 45
          ? "alert-warn"
          : "alert-ok";

    document.getElementById("cpu-load").innerHTML =
      `<span class="${cpuloadClass}">${data.cpu.load1min}%</span>`;

    document.getElementById("temp-cpu").innerHTML =
      `<span class="${cpuClass}">${data.temperature.cpu}</span>`;

    document.getElementById("temp-gpu").innerHTML =
      `<span class="${gpuClass}">${data.temperature.gpu}</span>`;

    function renderStorage(list, containerId) {
      const el = document.getElementById(containerId);
      if (!el) return;
      if (!Array.isArray(list) || list.length === 0) {
        el.innerHTML = '<div class="metric-value">Not Detected</div>';
        return;
      }
      const html = list.map(d => {
        const st = d.alert?.status || "ok";
        const cls = st === "crit" ? "alert-crit" : (st === "warn" ? "alert-warn" : "alert-ok");
        return `
          <div class="network-interface">
            <span class="metric-label">Directory:</span> ${d.fs}<br>
            <span class="metric-label">Used %:</span> <span class="${cls}">${d.usePercent}%</span><br>
            <span class="metric-label">Total:</span> ${d.total}<br>
            <span class="metric-label">Used:</span> ${d.used}
          </div>
        `;
      }).join("");
      el.innerHTML = html;
    }
    const hddStorage = (data.storage?.hdd || []).filter(d => d.mount !== "/boot/firmware");
    renderStorage(hddStorage, "storage-hdd");
    updateHddPie(hddStorage);
    const sdStorage = (data.storage?.sd || []).filter(d => d.mount !== "/boot/firmware");
    renderStorage(sdStorage, "storage-hdd");
    updateHddPie(sdStorage);

    const networkDiv = document.getElementById("network");
    const bandwidth = data.network.bandwidth || {};
    const totals = data.network.totals || {};
    if (Object.keys(bandwidth).length === 0) {
      networkDiv.innerHTML = '<div class="metric-value">Collecting data...</div>';
    } else {
      let networkHTML = "";
      for (const [interfaceName, stats] of Object.entries(bandwidth)) {
        const ifaceTotals = totals.perInterface ? totals.perInterface[interfaceName] : null;
        networkHTML += `
          <div class="network-interface">
            <span class="metric-label">↓ Speed:</span> ${stats.rx}<br>
            <span class="metric-label">↑ Speed:</span> ${stats.tx}<br>
            ${ifaceTotals ? `
              <span class="metric-label">Total ↓:</span> ${ifaceTotals.rxTotal}<br>
              <span class="metric-label">Total ↑:</span> ${ifaceTotals.txTotal}
            ` : ``}
          </div>
        `;
      }
      networkDiv.innerHTML = networkHTML || '<div class="metric-value">No active interfaces</div>';
    }

    document.getElementById("public-ip").textContent = data.ipAddresses.public;

    const ipv4Div = document.getElementById("local-ipv4");
    if (data.ipAddresses.local.ipv4.length === 0) {
      ipv4Div.innerHTML = '<div class="ip-item">None</div>';
    } else {
      ipv4Div.innerHTML = data.ipAddresses.local.ipv4
        .map(ip => `<div class="ip-item">${ip.interface}: ${ip.address}</div>`)
        .join("");
    }

    const throttlingDiv = document.getElementById("throttling");
    const throttlingStatus = data.throttling.status;
    let throttlingClass = "throttling-normal";
    if (throttlingStatus !== "Normal") {
      throttlingClass = throttlingStatus.includes("Throttled") || throttlingStatus.includes("Undervoltage")
        ? "throttling-error"
        : "throttling-warning";
    }
    throttlingDiv.className = `metric-value ${throttlingClass}`;
    throttlingDiv.textContent = throttlingStatus;
  } catch (error) {
    console.error("Error loading stats:", error);
  }
}

function updateHddPie(hddList) {
  if (!hddList || hddList.length === 0) return;
  // Usamos el primer disco HDD para el gráfico circular
  const hdd = hddList[0];
  const used = numOrZero(hdd.usePercent);
  const free = 100 - used;

  const ctx = document.getElementById("chart-hdd-pie");
  if (!ctx) return;

  if (!charts.hddPie) {
    charts.hddPie = new Chart(ctx, {
      type: "doughnut",
      plugins: [centerTextPlugin],
      data: {
        labels: ["Usado", "Libre"],
        datasets: [{
          data: [used, free],
          backgroundColor: ["#FFC107", "#333"],
          borderWidth: 0,
        }]
      },
      options: {
        cutout: "70%",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.label}: ${item.raw}%`
            }
          },
          centerText: {
            display: true,
            text: `${used}%`
          }
        }
      }
    });
  } else {
    charts.hddPie.data.datasets[0].data = [used, free];
    charts.hddPie.options.plugins.centerText.text = `${used}%`;
    charts.hddPie.update();
  }
}

function updateSdPie(sdList) {
  if (!sdList || sdList.length === 0) return;
  const sd = sdList[0];
  const used = numOrZero(sd.usePercent);
  const free = 100 - used;

  const ctx = document.getElementById("chart-sd-pie");
  if (!ctx) return;

  if (!charts.sdPie) {
    charts.sdPie = new Chart(ctx, {
      type: "doughnut",
      plugins: [centerTextPlugin],
      data: {
        labels: ["Usado", "Libre"],
        datasets: [{
          data: [used, free],
          backgroundColor: ["#03A9F4", "#333"],
          borderWidth: 0,
        }]
      },
      options: {
        cutout: "70%",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.label}: ${item.raw}%`
            }
          },
          centerText: {
            display: true,
            text: `${used}%`
          }
        }
      }
    });
  } else {
    charts.sdPie.data.datasets[0].data = [used, free];
    charts.sdPie.options.plugins.centerText.text = `${used}%`;
    charts.sdPie.update();
  }
}

loadStats();

setInterval(loadStats, 3000);

async function checkPCStatus() {

  const statusElement = document.getElementById("pcStatus");
  const button = document.getElementById("powerOnBtn");
  const motorONbutton = document.getElementById("powerOnMotor");
  const motorOFFbutton = document.getElementById("powerOffMotor");
  const motorstatus = document.getElementById("motorStatus");

  const roomStatusElement = document.getElementById("pcroomStatus");
  const roomRangeElement = document.getElementById("pcroomStatusrange");
  const motorStatusElement = document.getElementById("motorrunhistory");

  try {

    const response = await fetch("/api/netrunner");
    const data = await response.json();


    // ==========================================
    // PC / NETRUNNER STATUS
    // ==========================================

    if (data.netrunner?.connected) {

      statusElement.textContent = "🟢 Connected";

      button.disabled = false;
      button.innerHTML = "⚡ Power Off PC";

    } else {

      statusElement.textContent = "🔴 Disconnected";

      button.disabled = false;
      button.textContent = "⚡ Power On PC";

    }


    // ==========================================
    // ROOM / HUMAN DETECTION
    // ==========================================

    if (data.sensor?.humanDetected) {

      roomStatusElement.textContent = "🟢 Human Detected";

    } else {

      roomStatusElement.textContent = "🔵 No Human";

    }


    // ==========================================
    // SENSOR RANGE
    // ==========================================

    if (data.sensor?.rangeCm !== null &&
        data.sensor?.rangeCm !== undefined) {

      roomRangeElement.textContent =
        `${data.sensor.rangeCm} cm`;

    } else {

      roomRangeElement.textContent = "-- cm";

    }


  const tank = data?.tank;

    if (tank) {

        if (tank.percentage != null && Number.isFinite(Number(tank.percentage))) {

            const percentage = Math.max(0, Math.min(100, Number(tank.percentage)));

            document.getElementById("tankPercentage").textContent =
                percentage + "%";

            const arc = document.getElementById("tankGaugeArc");

            if (arc) {
                const arcLength = 376.99;

                arc.style.strokeDashoffset =
                    arcLength - (percentage / 100 * arcLength);
            }
        }

        if (tank.distance_cm != null && Number.isFinite(Number(tank.distance_cm))) {

            document.getElementById("tankDistance").textContent =
                Number(tank.distance_cm).toFixed(2) + " cm";
        }

        if (tank.motorstatus != null) {

            const onButton = document.getElementById("motorOnBtn");
            const offButton = document.getElementById("motorOffBtn");
            const status = document.getElementById("motorStatus");

            if (tank.motorstatus === "ON") {

                onButton.disabled = true;
                offButton.disabled = false;

                status.style.color = "red";

            } 
            else if (tank.motorstatus === "OFF") {

                onButton.disabled = false;
                offButton.disabled = true;

                status.style.color = "green";
            }

            status.textContent = "MOTOR : " + tank.motorstatus;
        }
    }

    const motorHistory = data?.motorhistory;

if (motorStatusElement && Array.isArray(motorHistory) && motorHistory.length > 0) {
    const lastThree = motorHistory.slice(0, 3);

    motorStatusElement.innerHTML = lastThree
        .map((run) => {
            return `
                <div class="history-item">
                    <span>${run.startTime || "-"}</span>
                    <span><strong>${run.runningTime || "-"}</strong></span>
                </div>
            `;
        })
        .join("");
} else if (motorStatusElement) {
    motorStatusElement.innerHTML = "<div>No motor history yet.</div>";
}


  } catch (error) {

    console.error("PC status error:", error);


    // PC status
    statusElement.textContent = "⚠️ Unknown";

    button.disabled = false;
    button.textContent = "⚡ Power On PC";


    // Room status
    roomStatusElement.textContent = "⚠️ Unknown";

    // Range
    roomRangeElement.textContent = "-- cm";

  }
}

async function powerOnPC() {
    const button = document.getElementById("powerOnBtn");

    button.disabled = true;
    button.textContent = "⚡ Powering On...";

    try {
      const response = await fetch("/gpio17");
      const data = await response.json();

      if (data.success) {
        button.textContent = "✅ Power Signal Sent";

      } else {
        throw new Error(data.error || "Power-on failed");
      }

    } catch (error) {
      console.error("Power on error:", error);

      button.textContent = "❌ Failed";
    }
}

// Function to Turn Motor ON
async function turnMotorOn() {
    const button = document.getElementById("motorOnBtn");

    button.disabled = true;
    button.textContent = "Power On Motor";

    try {
        const response = await fetch("/motorrelay/on");

        // If the server returns an error status (like 404 or 500), grab the text first
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Server error (${response.status}): ${errorText}`);
        }

        const data = await response.json();

        if (data.success) {
            button.textContent = "Power On Motor";
        } else {
            throw new Error(data.error || "Failed to turn motor ON");
        }

    } catch (error) {
        // This will print the exact, detailed error in your browser console
        console.error("Motor ON error details:", error.message);
        
        // Optionally show a short snippet of the error on the button temporarily
        button.textContent = "❌ Error (See Console)";
    }
}

async function turnMotorOff() {
    const button = document.getElementById("motorOffBtn");

    button.disabled = true;
    button.textContent = "Power off Motor";

    try {
        const response = await fetch("/motorrelay/off");

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Server error (${response.status}): ${errorText}`);
        }

        const data = await response.json();

        if (data.success) {
            button.textContent = "Power off Motor";
        } else {
            throw new Error(data.error || "Failed to turn motor OFF");
        }

    } catch (error) {
        console.error("Motor OFF error details:", error.message);
        button.textContent = "❌ Error (See Console)";
    }
}

async function ServerRestart() {
    try {
    await fetch("/restartserver");
  } catch (error) {
    console.error("Restart request failed:", error);
  }
}

  // Check immediately
checkPCStatus();

  // Check every 1 seconds
setInterval(checkPCStatus, 2000);

let charts = { cpu: null, ram: null, swap: null, net: null, tx: null, hddPie: null, sdPie: null };

function makeLineChart(ctx, label, datasets) {
  return new Chart(ctx, {
    type: "line",
    data: { labels: [], datasets },
    options: {
      responsive: true,
      animation: false,
      scales: {
        x: { ticks: { color: "#aaa" }, grid: { color: "#333" } },
        y: { ticks: { color: "#aaa" }, grid: { color: "#333" } },
      },
      plugins: {
        legend: { labels: { color: "#eee" } },
      },
    },
  });
}

/* =========================
   SIMPLE ROUTER
========================= */

const pages = {
  system: document.getElementById("page-system"),
  network: document.getElementById("page-network"),
  more: document.getElementById("page-more")
};

const navItems = document.querySelectorAll(".nav-item");

const pageOrder = ["system", "network", "more"];

function showPage(pageName) {

  const currentPageName =
    Object.keys(pages).find(
      key => pages[key].classList.contains("active")
    ) || "system";

  const currentIndex = pageOrder.indexOf(currentPageName);
  const newIndex = pageOrder.indexOf(pageName);

  if (currentPageName === pageName) return;

  const direction =
    newIndex > currentIndex ? "left" : "right";

  const currentPage = pages[currentPageName];
  const newPage = pages[pageName];

  /* Animate current page out */
  currentPage.classList.remove(
    "slide-in-left",
    "slide-in-right"
  );

  currentPage.classList.add(
    direction === "left"
      ? "slide-out-left"
      : "slide-out-right"
  );

  setTimeout(() => {

    /* Hide old page */
    currentPage.classList.remove(
      "active",
      "slide-out-left",
      "slide-out-right"
    );

    /* Show new page */
    newPage.classList.add("active");

    newPage.classList.remove(
      "slide-in-left",
      "slide-in-right"
    );

    newPage.classList.add(
      direction === "left"
        ? "slide-in-left"
        : "slide-in-right"
    );

  }, 150);


  /* Update navigation */
  navItems.forEach(item => {
    item.classList.toggle(
      "active",
      item.dataset.page === pageName
    );
  });


  /* Change URL */
  history.pushState(
    { page: pageName },
    "",
    "#" + pageName
  );
}

/* Navigation click */

navItems.forEach(item => {

  item.addEventListener("click", () => {

    const page = item.dataset.page;

    showPage(page);

  });

});

/* Browser back / forward */

window.addEventListener("popstate", () => {

  const page =
    window.location.hash.substring(1) || "system";

  showPageWithoutHistory(page);

});


/* Show page without adding another history entry */

function showPageWithoutHistory(pageName) {

  Object.values(pages).forEach(page => {
    page.classList.remove("active");
  });

  if (pages[pageName]) {
    pages[pageName].classList.add("active");
  }

  navItems.forEach(item => {

    item.classList.toggle(
      "active",
      item.dataset.page === pageName
    );

  });

}

/* Open correct page when loading */

const initialPage =
  window.location.hash.substring(1) || "system";

showPageWithoutHistory(initialPage);