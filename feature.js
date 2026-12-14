function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>\"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[char]);
}

let posts = [];
let selectedAction = { type: "Report Blocked Drain" };
let uploadedMedia = { type: "", url: "" };

function switchTab(tabId, btnEl) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(tabId).classList.add("active");
  if (btnEl) btnEl.classList.add("active");
}

function selectActionType(type, tileEl) {
  selectedAction = { type };
  document.querySelectorAll(".action-tile").forEach(t => t.classList.remove("selected"));
  tileEl.classList.add("selected");
  document.getElementById("submitActionBtn").textContent = "Submit Report";
}

function detectGPS() {
  const locInput = document.getElementById("actionLocation");
  locInput.value = "Locating GPS...";
  if (!navigator.geolocation) {
    locInput.value = "Government Secondary School, Nigeria";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      locInput.value = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
    },
    () => {
      locInput.value = `${document.getElementById("actionState").value}, Nigeria`;
    }
  );
}

function handleMediaUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
    alert("Choose an image or video file.");
    event.target.value = "";
    return;
  }
  if (file.size > 700 * 1024) {
    alert("For now, choose a photo or video smaller than 700 KB. Media is stored only in this browser.");
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    uploadedMedia = {
      type: file.type.startsWith("video") ? "video" : "image",
      url: e.target.result
    };
    const preview = document.getElementById("mediaPreview");
    preview.replaceChildren();
    const media = document.createElement(uploadedMedia.type === "video" ? "video" : "img");
    media.src = uploadedMedia.url;
    media.className = "feed-media";
    if (uploadedMedia.type === "video") media.controls = true;
    else media.alt = "Selected action preview";
    preview.appendChild(media);
  };
  reader.readAsDataURL(file);
}

async function submitEcoAction() {
  const state = document.getElementById("actionState").value;
  const location = document.getElementById("actionLocation").value.trim() || `${state}, Nigeria`;
  const notes = document.getElementById("actionNotes").value.trim() || `${selectedAction.type} logged in ${state}.`;

  if (!supabaseClient || !currentUser) return alert("Sign in is required to submit a report.");
  if (uploadedMedia.url) return alert("Photo and video uploads are not available yet. Remove the attachment and submit the written report.");
  if (notes.length > 2000 || location.length > 200) return alert("Keep the location under 200 characters and the description under 2,000 characters.");
  const { error } = await supabaseClient.from("action_reports").insert({ owner_id: currentUser.id, state, action_type: selectedAction.type, location, notes });
  if (error) return alert(`Could not save your report: ${error.message}`);

  document.getElementById("actionLocation").value = "";
  document.getElementById("actionNotes").value = "";
  document.getElementById("mediaPreview").innerHTML = "";
  document.querySelector('input[type="file"][accept="image/*,video/*"]').value = "";
  uploadedMedia = { type: "", url: "" };

  await loadReports();
  alert("Your report was saved to your account.");
}

async function loadReports() {
  if (!supabaseClient || !currentUser) return;
  const { data, error } = await supabaseClient.from("action_reports").select("id,state,action_type,location,notes,created_at").order("created_at", { ascending: false });
  if (error) return alert(`Could not load your reports: ${error.message}`);
  posts = data.map(p => ({ id:p.id, user:"My report", state:p.state, type:p.action_type, location:p.location, notes:p.notes, time:new Date(p.created_at).toLocaleString(), likes:0 }));
  renderFeed(); renderMapPins();
}

async function syncCurrentUser() {
  const { error } = await supabaseClient
    .from("profiles")
    .update({ points: currentUser.points, vouchers: currentUser.vouchers || [] })
    .eq("id", currentUser.id);
  if (error) {
    alert(`Could not save your account changes: ${error.message}`);
    return false;
  }
  return true;
}

function updateGoogleMap(queryText) {
  const q = encodeURIComponent(queryText || "Nigeria");
  document.getElementById("googleMapFrame").src = `https://maps.google.com/maps?q=${q}&z=13&output=embed`;
  document.getElementById("openRealMapsBtn").href = `https://www.google.com/maps/search/?api=1&query=${q}`;
}

function filterMapByState() {
  const st = document.getElementById("mapStateFilter").value;
  updateGoogleMap(st === "Nigeria" ? "Nigeria" : `${st} State, Nigeria`);
  renderMapPins();
}

function likePost(id) {
  alert("Reactions are not available yet.");
}

async function redeemReward(id) {
  const item = REWARDS_CATALOG.find(r => r.id === id);
  if (!item) {
    alert("There are no verified rewards available yet. Your demo points have not been spent.");
    return;
  }
  if (currentUser.points < item.cost) {
    alert(`You need ${item.cost - currentUser.points} more Eco-Points for this reward.`);
    return;
  }
  const code = "ECO-" + Math.random().toString(36).substring(2, 8).toUpperCase();
  currentUser.points -= item.cost;
  currentUser.vouchers.unshift({ title: item.title, code });
  if (!await syncCurrentUser()) {
    currentUser.points += item.cost;
    currentUser.vouchers.shift();
    return;
  }
  refreshDashboard();
  alert(`Reward Claimed! Your Voucher Code is: ${code}`);
}

function renderFeed() {
  const container = document.getElementById("feedList");
  if (!posts.length) {
    container.innerHTML = `<div class="glass-card">No reports in your account yet. Reports sync across your signed-in devices.</div>`;
    return;
  }
  container.innerHTML = posts.map(p => `
    <div class="glass-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${escapeHTML(p.user)} • ${escapeHTML(p.state)}</strong>
      </div>
      <div style="font-size:12px;color:#a7f3d0;margin-top:4px;">${escapeHTML(p.type)} • ${escapeHTML(p.location)} (${escapeHTML(p.time)})</div>
      ${renderPostMedia(p)}
      <p style="font-size:14px;margin-bottom:10px;">${escapeHTML(p.notes)}</p>
      <a class="btn btn-primary" style="padding:9px;text-decoration:none;" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${p.location}, ${p.state}, Nigeria`)}">Google Maps</a>
    </div>
  `).join("");
}

function renderPostMedia(post) {
  if (!post.mediaUrl) return "";
  const isVideo = post.mediaType === "video";
  const expectedDataType = isVideo ? "video" : "image";
  if (!new RegExp(`^data:${expectedDataType}\\/`).test(post.mediaUrl)) return "";
  const url = escapeHTML(post.mediaUrl);
  return isVideo
    ? `<video src="${url}" controls class="feed-media"></video>`
    : `<img src="${url}" class="feed-media" alt="Eco action">`;
}

function renderMapPins() {
  const filter = document.getElementById("mapStateFilter").value;
  const filtered = filter === "Nigeria" ? posts : posts.filter(p => p.state === filter);
  if (!filtered.length) {
    document.getElementById("mapPinList").innerHTML = `<div class="glass-card">No community reports are available on the map yet.</div>`;
    return;
  }
  document.getElementById("mapPinList").innerHTML = filtered.map(p => `
    <div class="glass-card" style="padding:13px;">
      <div style="display:flex;justify-content:space-between;">
        <strong>${escapeHTML(p.type)}</strong>
        <span class="badge">${escapeHTML(p.state)}</span>
      </div>
      <div style="font-size:13px;color:#a7f3d0;margin:4px 0 8px;">${escapeHTML(p.location)}</div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-glass focus-map" style="padding:8px;font-size:13px;">Focus Map</button>
        <a class="btn btn-primary" style="padding:8px;font-size:13px;text-decoration:none;" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(`${p.location}, ${p.state}, Nigeria`)}">Directions</a>
      </div>
    </div>
  `).join("");
  document.querySelectorAll("#mapPinList .focus-map").forEach((button, index) => {
    button.addEventListener("click", () => updateGoogleMap(`${filtered[index].location}, ${filtered[index].state}, Nigeria`));
  });
}

function renderLeaderboard() {
  document.getElementById("leaderboardList").innerHTML = `<div class="glass-card">Leaderboards are unavailable. This app does not currently share or verify activity between users.</div>`;
}

function renderRewards() {
  document.getElementById("rewardsList").innerHTML = `<div class="glass-card">No sponsored or verified rewards are available yet. Nothing here can be claimed.</div>`;
  document.getElementById("voucherList").innerHTML = `<div class="glass-card">This app does not issue real voucher codes. Any codes made by an older demo version are not redeemable.</div>`;
}

function renderDeveloperInfo() {
  document.getElementById("devProfileBox").innerHTML = `
    <p style="margin-bottom:6px;"><strong>Developer Name:</strong> ${DEVELOPER_INFO.name}</p>
    <p style="margin-bottom:6px;"><strong>School:</strong> ${DEVELOPER_INFO.school}</p>
    <p style="margin-bottom:10px;"><strong>Class:</strong> ${DEVELOPER_INFO.studentClass}</p>
    <p style="font-size:13px;line-height:1.5;color:#d1fae5;">${DEVELOPER_INFO.bio}</p>
  `;
}

function resetAppDemo() {
  alert("Reports are stored in your account. Deletion controls are not available yet.");
}

function refreshDashboard() {
  if (!currentUser) return;
  document.getElementById("userDisplayName").textContent = currentUser.name;
  document.getElementById("userStateBadge").textContent = `${currentUser.school} • ${currentUser.state}`;
  document.getElementById("pointsBalance").textContent = currentUser.points;
  renderFeed();
  renderMapPins();
  renderLeaderboard();
  renderRewards();
  renderDeveloperInfo();
  loadReports();
}
