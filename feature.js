function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>\"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[char]);
}

let posts = [];
let publicPosts = [];
let selectedAction = { type: "Report Blocked Drain" };
let uploadedMedia = { type: "", url: "" };
let photoSelection = 0;
let preparingPhoto = false;
let submittingReport = false;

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
  const selection = ++photoSelection;
  if (uploadedMedia.url) URL.revokeObjectURL(uploadedMedia.url);
  uploadedMedia = { type: "", url: "" };
  document.getElementById("mediaPreview").replaceChildren();
  preparingPhoto = false;
  const file = event.target.files[0];
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    alert("Choose a JPG, PNG, or WebP photo.");
    event.target.value = "";
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    alert("Choose a photo smaller than 8 MB.");
    event.target.value = "";
    return;
  }
  preparingPhoto = true;
  createImageBitmap(file).then(bitmap => {
    if (selection !== photoSelection) { bitmap.close(); return; }
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    canvas.toBlob(blob => {
      if (selection !== photoSelection) return;
      preparingPhoto = false;
      if (!blob) return alert("Could not prepare that photo. Try another image.");
      uploadedMedia = { type: "image", blob, url: URL.createObjectURL(blob) };
      const preview = document.getElementById("mediaPreview"); preview.replaceChildren();
      const image = document.createElement("img"); image.src = uploadedMedia.url; image.alt = "Photo preview"; image.className = "feed-media"; preview.appendChild(image);
    }, "image/jpeg", 0.82);
  }).catch(() => {
    if (selection !== photoSelection) return;
    preparingPhoto = false;
    event.target.value = "";
    alert("Could not open that photo. Try a JPG, PNG, or WebP image.");
  });
}

async function submitEcoAction() {
  if (submittingReport) return;
  if (preparingPhoto) return alert("Please wait for the photo preview to appear.");
  submittingReport = true;
  const submitButton = document.getElementById("submitActionBtn");
  submitButton.disabled = true;
  try {
    await saveEcoReport();
  } finally {
    submittingReport = false;
    submitButton.disabled = false;
  }
}

async function saveEcoReport() {
  const state = document.getElementById("actionState").value;
  const location = document.getElementById("actionLocation").value.trim() || `${state}, Nigeria`;
  const notes = document.getElementById("actionNotes").value.trim() || `${selectedAction.type} logged in ${state}.`;

  if (!supabaseClient || !currentUser) return alert("Sign in is required to submit a report.");
  const sharePublic = document.getElementById("sharePublic").checked;
  const nickname = document.getElementById("publicNickname").value.trim() || "Eco member";
  if (uploadedMedia.blob && !sharePublic) return alert("A photo can only be uploaded with a public post. Check Share this report publicly, or remove the photo.");
  if (sharePublic && (nickname.length > 30 || notes.length > 1000)) return alert("Keep your public nickname under 30 characters and post text under 1,000 characters.");
  if (notes.length > 2000 || location.length > 200) return alert("Keep the location under 200 characters and the description under 2,000 characters.");
  const { error } = await supabaseClient.from("action_reports").insert({ owner_id: currentUser.id, state, action_type: selectedAction.type, location, notes });
  if (error) return alert(`Could not save your report: ${error.message}`);

  if (sharePublic) {
    let imagePath = null;
    if (uploadedMedia.blob) {
      imagePath = `${currentUser.id}/${crypto.randomUUID()}.jpg`;
      const { error: uploadError } = await supabaseClient.storage.from("community-photos").upload(imagePath, uploadedMedia.blob, { contentType: "image/jpeg", upsert: false });
      if (uploadError) return alert(`Your private report was saved, but its photo upload failed: ${uploadError.message}`);
    }
    const { error: postError } = await supabaseClient.from("community_posts").insert({ owner_id: currentUser.id, nickname, state, action_type: selectedAction.type, notes, image_path: imagePath });
    if (postError) {
      if (imagePath) await supabaseClient.storage.from("community-photos").remove([imagePath]);
      return alert(`Your private report was saved, but public sharing failed: ${postError.message}`);
    }
  }

  document.getElementById("actionLocation").value = "";
  document.getElementById("actionNotes").value = "";
  document.getElementById("mediaPreview").innerHTML = "";
  document.querySelector('input[type="file"][accept^="image/"]').value = "";
  document.getElementById("sharePublic").checked = false;
  if (uploadedMedia.url) URL.revokeObjectURL(uploadedMedia.url);
  uploadedMedia = { type: "", url: "" };

  await Promise.all([loadReports(), loadPublicPosts()]);
  alert(sharePublic ? "Your report was saved privately and shared with the community." : "Your report was saved privately to your account.");
}

async function loadPublicPosts() {
  const { data, error } = await supabaseClient.from("community_posts").select("id,owner_id,nickname,state,action_type,notes,image_path,created_at").order("created_at", { ascending: false }).limit(100);
  if (error) { document.getElementById("feedList").innerHTML = `<div class="glass-card">Community feed could not load: ${escapeHTML(error.message)}</div>`; return; }
  publicPosts = data.map(p => ({ ...p, imageUrl: p.image_path ? supabaseClient.storage.from("community-photos").getPublicUrl(p.image_path).data.publicUrl : "" }));
  renderFeed();
}

async function deleteCommunityPost(id, imagePath) {
  if (!confirm("Delete this public post and its photo?")) return;
  const { error } = await supabaseClient.from("community_posts").delete().eq("id", id);
  if (error) return alert(`Could not delete post: ${error.message}`);
  if (imagePath) await supabaseClient.storage.from("community-photos").remove([imagePath]);
  await loadPublicPosts();
}

async function loadReports() {
  if (!supabaseClient || !currentUser) return;
  const { data, error } = await supabaseClient.from("action_reports").select("id,state,action_type,location,notes,created_at").order("created_at", { ascending: false });
  if (error) return alert(`Could not load your reports: ${error.message}`);
  posts = data.map(p => ({ id:p.id, user:"My report", state:p.state, type:p.action_type, location:p.location, notes:p.notes, time:new Date(p.created_at).toLocaleString(), likes:0 }));
  renderMapPins();
  renderPrivateReports();
}

function renderPrivateReports() {
  const list = document.getElementById("privateReportList");
  list.innerHTML = posts.length ? posts.map(p => `
    <div class="glass-card"><strong>${escapeHTML(p.type)} • ${escapeHTML(p.state)}</strong>
    <p>${escapeHTML(p.notes)}</p><small>${escapeHTML(p.time)}</small></div>
  `).join("") : `<div class="glass-card">You have no saved reports yet.</div>`;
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
  updateGoogleMap(st === "Nigeria" ? "Nigeria" : st === "FCT Abuja" ? "Abuja, Nigeria" : `${st} State, Nigeria`);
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
  if (!publicPosts.length) {
    container.innerHTML = `<div class="glass-card">No public posts yet. Share a report publicly to start the community feed.</div>`;
    return;
  }
  container.innerHTML = publicPosts.map(p => `
    <div class="glass-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${escapeHTML(p.nickname)} • ${escapeHTML(p.state)}</strong>
      </div>
      <div style="font-size:12px;color:#a7f3d0;margin-top:4px;">${escapeHTML(p.action_type)} • ${escapeHTML(new Date(p.created_at).toLocaleString())}</div>
      ${renderPostMedia(p)}
      <p style="font-size:14px;margin-bottom:10px;">${escapeHTML(p.notes)}</p>
      ${p.owner_id === currentUser?.id ? `<button class="btn btn-danger delete-community-post" data-post-id="${escapeHTML(p.id)}" data-image-path="${escapeHTML(p.image_path || "")}">Delete my post</button>` : ""}
    </div>
  `).join("");
  container.querySelectorAll(".delete-community-post").forEach(button => button.addEventListener("click", () => deleteCommunityPost(button.dataset.postId, button.dataset.imagePath)));
}

function renderPostMedia(post) {
  return post.imageUrl ? `<img src="${escapeHTML(post.imageUrl)}" class="feed-media" alt="Community environmental action photo" loading="lazy">` : "";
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
  loadPublicPosts();
}
