const PROJECT_ID = "ljwgwoghmyzwbosmjsjd";
const SUPABASE_KEY = "sb_publishable_H_sUyEVkt3xY3r3oUfZSng_KHnbmzE_";
const BASE_REST = "https://" + PROJECT_ID + ".supabase.co/rest/v1";
const PROFILE_API = BASE_REST + "/profiles";
const CHAT_API = BASE_REST + "/messages";
const ACTIVITY_API = BASE_REST + "/activities";
const RPC_VOUCH = BASE_REST + "/rpc/cast_vouch";
const RPC_GIFT = BASE_REST + "/rpc/gift_aura_coins";

const HEADERS = {
  "apikey": SUPABASE_KEY,
  "Authorization": "Bearer " + SUPABASE_KEY,
  "Content-Type": "application/json",
  "Prefer": "return=representation"
};

let currentProfile = null;
let myProfile = null;
let arenaQueue = [];
let replyingTo = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function computeToughIndex(profile) {
  if (!profile || profile.vote_count === 0) return "1.0";
  const rawQuality = (profile.total_drip + profile.total_outside + profile.total_clout) / (profile.vote_count * 3);
  const qualityFactor = Math.max(0.4, Math.min(1.15, rawQuality / 85));
  const volumeProgress = Math.log10(profile.vote_count + 1) / Math.log10(95);
  const score = 1.0 + 9.0 * Math.min(1, volumeProgress * qualityFactor);
  return Math.min(10.0, Math.max(1.0, score)).toFixed(1);
}

function isStoryActive(profile) {
  if (!profile || (!profile.status_text && !profile.status_image) || !profile.status_time) return false;
  const ageMs = Date.now() - new Date(profile.status_time).getTime();
  return ageMs < 24 * 60 * 60 * 1000;
}

window.addEventListener("DOMContentLoaded", async () => {
  await syncMyProfile();
  loadHomeLeaderboard();
  loadLoungeMessages();
  setInterval(loadLoungeMessages, 4000);

  const params = new URLSearchParams(window.location.search);
  const userSlug = params.get("u");

  if (userSlug) {
    loadProfile(userSlug);
  } else {
    openSmartHome();
  }
});

async function syncMyProfile() {
  const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
  if (owned.length === 0) return;
  const latestSlug = owned[owned.length - 1];
  try {
    const res = await fetch(PROFILE_API + "?slug=eq." + encodeURIComponent(latestSlug) + "&select=*", { headers: HEADERS });
    const data = await res.json();
    if (data && data.length > 0) {
      myProfile = data[0];
      document.getElementById("coin-badge").textContent = (myProfile.coins ?? 0) + " Coins";
    } else {
      localStorage.removeItem("my_owned_slugs");
    }
  } catch (e) {}
}

async function logActivity(actorName, actionText, campus = "Outside") {
  try {
    await fetch(ACTIVITY_API, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ actor_name: actorName, action_text: actionText, campus: campus })
    });
  } catch (e) {}
}

function openSmartHome() {
  window.history.pushState({}, "", window.location.pathname);
  const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
  if (owned.length > 0) {
    switchDock("arena");
  } else {
    switchDock("create");
  }
}

function switchDock(tab) {
  const chatPanel = document.getElementById("view-lounge");
  document.querySelectorAll(".tab-item, .rail-btn").forEach((b) => b.classList.remove("active"));

  const mobBtn = document.getElementById("dock-" + tab);
  const deskBtn = document.getElementById("dnav-" + tab);
  if (mobBtn) mobBtn.classList.add("active");
  if (deskBtn) deskBtn.classList.add("active");

  if (tab === "lounge") {
    document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
    chatPanel.classList.add("mobile-active");
    loadLoungeMessages();
    return;
  } else {
    chatPanel.classList.remove("mobile-active");
  }

  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  const targetView = document.getElementById("view-" + tab);
  if (targetView) targetView.classList.remove("hidden");

  if (tab === "arena") {
    loadStoriesAndArena();
    loadActivities();
    loadHomeLeaderboard();
  } else if (tab === "leaderboard") {
    loadLeaderboard();
  }
}

function openMyCard() {
  const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
  if (owned.length > 0) {
    const latestSlug = owned[owned.length - 1];
    window.history.pushState({}, "", "?u=" + latestSlug);
    loadProfile(latestSlug);
  } else {
    switchDock("create");
  }
}

function openSettings() {
  if (!myProfile) {
    switchDock("create");
    return;
  }
  switchDock("settings");
  document.getElementById("set-name").value = myProfile.name || "";
  document.getElementById("set-bio").value = myProfile.bio || "";
  document.getElementById("set-city").value = myProfile.city || "Abuja";
  document.getElementById("set-campus").value = myProfile.campus || "Street / Outside";
  document.getElementById("set-coins").textContent = (myProfile.coins ?? 0) + " Coins";
}

function compressImage(file, maxW = 360, maxH = 360) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = maxW;
        canvas.height = maxH;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, maxW, maxH);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

document.getElementById("btn-mint").addEventListener("click", async () => {
  const name = document.getElementById("inp-name").value.trim();
  let social_handle = document.getElementById("inp-social").value.trim();
  const bio = document.getElementById("inp-bio").value.trim() || "Proving my level.";
  const city = document.getElementById("inp-city").value;
  const campus = document.getElementById("inp-campus").value;
  const photoFile = document.getElementById("inp-photo").files[0];
  const coverFile = document.getElementById("inp-cover").files[0];

  if (!name || !photoFile) {
    alert("Please enter your name and choose a profile photo.");
    return;
  }

  if (social_handle && !social_handle.startsWith("@")) {
    social_handle = "@" + social_handle;
  }

  const btn = document.getElementById("btn-mint");
  btn.textContent = "Checking availability...";
  btn.disabled = true;

  try {
    const filterStr = social_handle
      ? "or=(name.ilike." + encodeURIComponent(name) + ",social_handle.ilike." + encodeURIComponent(social_handle) + ")"
      : "name=ilike." + encodeURIComponent(name);

    const dupCheck = await fetch(PROFILE_API + "?" + filterStr + "&select=id", { headers: HEADERS });
    const existing = await dupCheck.json();
    if (existing && existing.length > 0) {
      btn.textContent = "Create Profile";
      btn.disabled = false;
      alert("That name or handle is already claimed. Use your unique name.");
      return;
    }

    btn.textContent = "Creating profile...";
    const avatar = await compressImage(photoFile, 340, 340);
    const cover_photo = coverFile ? await compressImage(coverFile, 720, 320) : "";
    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "-") + "-" + Math.floor(100 + Math.random() * 900);

    const res = await fetch(PROFILE_API, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ slug, name, city, campus, social_handle, bio, avatar, cover_photo, coins: 0 })
    });

    const result = await res.json();
    btn.textContent = "Create Profile";
    btn.disabled = false;

    if (!res.ok) {
      alert("Error: " + (result.message || JSON.stringify(result)));
      return;
    }

    const profile = Array.isArray(result) ? result[0] : result;
    myProfile = profile;
    const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
    owned.push(slug);
    localStorage.setItem("my_owned_slugs", JSON.stringify(owned));

    await logActivity(name, "joined the index", campus !== "Street / Outside" ? campus : city);
    loadHomeLeaderboard();
    window.history.pushState({}, "", "?u=" + slug);
    renderProfile(profile);
  } catch (err) {
    btn.textContent = "Create Profile";
    btn.disabled = false;
    alert("Network Error: " + err.message);
  }
});

document.getElementById("btn-save-settings").addEventListener("click", async () => {
  if (!myProfile) return;
  const name = document.getElementById("set-name").value.trim() || myProfile.name;
  const bio = document.getElementById("set-bio").value.trim() || "Proving my level.";
  const city = document.getElementById("set-city").value;
  const campus = document.getElementById("set-campus").value;

  const btn = document.getElementById("btn-save-settings");
  btn.textContent = "Saving...";

  const res = await fetch(PROFILE_API + "?id=eq." + myProfile.id, {
    method: "PATCH",
    headers: HEADERS,
    body: JSON.stringify({ name, bio, city, campus })
  });
  const data = await res.json();
  btn.textContent = "Save Changes";
  if (res.ok && data[0]) {
    myProfile = data[0];
    currentProfile = data[0];
    alert("Settings saved.");
    openMyCard();
  }
});

function openStatusModal() {
  if (!myProfile) {
    switchDock("create");
    return;
  }
  document.getElementById("status-modal").classList.remove("hidden");
}

function closeStatusModal() {
  document.getElementById("status-modal").classList.add("hidden");
}

document.getElementById("btn-post-status").addEventListener("click", async () => {
  if (!myProfile) return;
  const status_text = document.getElementById("inp-status-text").value.trim();
  const file = document.getElementById("inp-status-img").files[0];

  if (!status_text && !file) {
    alert("Add a status note or choose a photo.");
    return;
  }

  const btn = document.getElementById("btn-post-status");
  btn.textContent = "Publishing...";
  btn.disabled = true;

const status_image = file ? await compressImage(file, 540, 540) : "";
const status_time = new Date().toISOString();
const res = await fetch(PROFILE_API + "?id=eq." + myProfile.id, {
method: "PATCH",
headers: HEADERS,
body: JSON.stringify({ status_text, status_image, status_time })
});
const data = await res.json();
btn.textContent = "Publish 24h Status";
btn.disabled = false;
if (res.ok && data[0]) {
myProfile = data[0];
document.getElementById("inp-status-text").value = "";
closeStatusModal();
await logActivity(myProfile.name, "posted a new status", myProfile.campus !== "Street / Outside" ? myProfile.campus : myProfile.city);
loadStoriesAndArena();
loadActivities();
loadHomeLeaderboard();
}
});
function openStoryViewer(profile) {
document.getElementById("sv-avatar").src = profile.avatar;
document.getElementById("sv-name").textContent = profile.name;
document.getElementById("sv-meta").textContent = profile.campus !== "Street / Outside" ? profile.campus : profile.city;
document.getElementById("sv-text").textContent = profile.status_text || "";
const imgEl = document.getElementById("sv-img");
if (profile.status_image) {
imgEl.src = profile.status_image;
imgEl.classList.remove("hidden");
} else {
imgEl.classList.add("hidden");
}
document.getElementById("sv-visit-btn").onclick = () => {
closeStoryViewer();
window.history.pushState({}, "", "?u=" + profile.slug);
renderProfile(profile);
};
document.getElementById("story-viewer").classList.remove("hidden");
}
function closeStoryViewer() {
document.getElementById("story-viewer").classList.add("hidden");
}
function viewProfileStory() {
if (currentProfile && isStoryActive(currentProfile)) {
openStoryViewer(currentProfile);
}
}
async function loadStoriesAndArena() {
const strip = document.getElementById("stories-strip");
const stage = document.getElementById("arena-stage");
try {
const res = await fetch(PROFILE_API + "?select=*&order=created_at.desc&limit=35", { headers: HEADERS });
const all = await res.json();
const profiles = all || [];
strip.innerHTML = "";
const activeStories = profiles.filter(isStoryActive);
if (activeStories.length === 0) {
const empty = el("p", "muted-text", 'No active status updates yet. Tap "+ Post Status" to go live.');
empty.style.padding = "4px 0";
strip.appendChild(empty);
} else {
activeStories.forEach((p) => {
const item = el("div", "story-item");
item.onclick = () => openStoryViewer(p);
const ring = el("div", "story-ring");
const img = el("img");
img.src = p.avatar;
img.alt = p.name;
ring.appendChild(img);
item.appendChild(ring);
item.appendChild(el("span", "", p.name));
strip.appendChild(item);
});
}
const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
arenaQueue = profiles.filter((p) => !owned.includes(p.slug) && !localStorage.getItem("voted_" + p.slug));
renderArenaChallenger();
} catch (e) {
stage.innerHTML = "";
stage.appendChild(el("p", "muted-text", "Unable to load feed right now."));
}
}
function renderArenaChallenger() {
const stage = document.getElementById("arena-stage");
stage.innerHTML = "";
if (arenaQueue.length === 0) {
const msg = el("p", "muted-text", "You have reviewed everyone currently in the feed. Share your link to invite more people.");
msg.style.marginBottom = "12px";
const btn = el("button", "btn-primary", "View My Profile");
btn.onclick = openMyCard;
stage.appendChild(msg);
stage.appendChild(btn);
return;
}
const p = arenaQueue[0];
const loc = p.campus && p.campus !== "Street / Outside" ? p.campus + " • " + p.city : p.city;
const idx = computeToughIndex(p);
const img = el("img", "discover-avatar");
img.src = p.avatar;
img.alt = p.name;
const nameEl = el("div", "discover-name", p.name);
const metaText = (p.social_handle ? p.social_handle + " • " : "") + loc + " • Index " + idx;
const metaEl = el("div", "discover-meta", metaText);
const grid = el("div", "verdict-grid");
const choices = [
{ label: "Certified Heavyweight", score: 88 },
{ label: "Unmatched Steeze", score: 84 },
{ label: "Main Character", score: 76 },
{ label: "Overhyped", score: 50 }
];
choices.forEach((c) => {
const b = el("button", "verdict-choice", c.label);
b.onclick = () => submitQuickArenaVote(c.score, c.label);
grid.appendChild(b);
});
const skipBtn = el("button", "btn-text", "Skip");
skipBtn.onclick = () => {
arenaQueue.shift();
renderArenaChallenger();
};
stage.appendChild(img);
stage.appendChild(nameEl);
stage.appendChild(metaEl);
stage.appendChild(grid);
stage.appendChild(skipBtn);
}
async function submitQuickArenaVote(score, tag) {
const target = arenaQueue[0];
if (!target) return;
localStorage.setItem("voted_" + target.slug, "true");
arenaQueue.shift();
renderArenaChallenger();
await fetch(RPC_VOUCH, {
method: "POST",
headers: HEADERS,
body: JSON.stringify({ target_id: target.id, score_val: score, new_tag: tag })
});
if (myProfile) {
await logActivity(myProfile.name, "vouched for " + target.name, target.campus !== "Street / Outside" ? target.campus : target.city);
loadActivities();
}
loadHomeLeaderboard();
}
async function loadActivities() {
const box = document.getElementById("activity-feed");
try {
const res = await fetch(ACTIVITY_API + "?select=*&order=created_at.desc&limit=10", { headers: HEADERS });
const rows = await res.json();
box.innerHTML = "";
if (!rows || rows.length === 0) {
box.appendChild(el("p", "muted-text", "No recent activity yet."));
return;
}
rows.forEach((a) => {
const row = el("div", "activity-row");
const left = el("span");
const strong = el("strong", "", a.actor_name);
left.appendChild(strong);
left.appendChild(document.createTextNode(" " + a.action_text));
const tag = el("span", "activity-tag", a.campus);
row.appendChild(left);
row.appendChild(tag);
box.appendChild(row);
});
} catch (e) {}
}

function getTierLabel(profile) {
  const idx = parseFloat(computeToughIndex(profile));
  if (idx >= 9.0) return "Apex 10";
  if (idx >= 6.5) return "Heavyweight";
  if (idx >= 3.5) return "Verified";
  return "New Member";
}

function setReply(name, previewText) {
  replyingTo = { name: name, previewText: previewText.slice(0, 35) };
  document.getElementById("reply-target-text").textContent = "Replying to " + name + ': "' + replyingTo.previewText + '..."';
  document.getElementById("reply-banner").classList.remove("hidden");
  document.getElementById("inp-chat").focus();
}

function cancelReply() {
  replyingTo = null;
  document.getElementById("reply-banner").classList.add("hidden");
}

async function loadLoungeMessages() {
  const feed = document.getElementById("chat-feed");
  try {
    const res = await fetch(CHAT_API + "?select=*&order=created_at.desc&limit=40", { headers: HEADERS });
    const rows = await res.json();
    const messages = (rows || []).reverse();

    const uniqueUsers = new Set(messages.map((m) => m.sender_slug)).size;
    document.getElementById("active-count").textContent = Math.max(4, uniqueUsers + 3) + " Online";

    feed.innerHTML = "";
    if (messages.length === 0) {
      feed.appendChild(el("p", "muted-text", "No messages yet. Say hello to start the feed."));
      return;
    }

    const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
    messages.forEach((m) => {
      const isMine = owned.includes(m.sender_slug);
      const bubble = el("div", "chat-bubble" + (isMine ? " mine" : ""));
      bubble.onclick = () => setReply(m.sender_name, m.body);

      const top = el("div", "chat-top");
      const author = el("span", "chat-user", m.sender_name);
      author.onclick = (e) => {
        e.stopPropagation();
        window.history.pushState({}, "", "?u=" + m.sender_slug);
        loadProfile(m.sender_slug);
      };
      const badge = el("span", "chat-badge", m.sender_tier);
      top.appendChild(author);
      top.appendChild(badge);

      const bodyEl = el("div", "chat-body", m.body);
      const socialPart = m.sender_social ? " • " + m.sender_social : "";
      const foot = el("div", "chat-foot", m.sender_campus + socialPart + " • Tap to reply");

      bubble.appendChild(top);
      bubble.appendChild(bodyEl);
      bubble.appendChild(foot);
      feed.appendChild(bubble);
    });

    feed.scrollTop = feed.scrollHeight;
  } catch (e) {}
}

async function sendLoungeMessage() {
  const input = document.getElementById("inp-chat");
  let body = input.value.trim();
  if (!body) return;

  if (!myProfile) {
    alert("Create your profile first to join the Lounge.");
    switchDock("create");
    return;
  }

  if (replyingTo) {
    body = "@" + replyingTo.name + " — " + body;
    cancelReply();
  }

  input.value = "";
  const tier = getTierLabel(myProfile);
  const campus = myProfile.campus && myProfile.campus !== "Street / Outside" ? myProfile.campus : myProfile.city;

  await fetch(CHAT_API, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({
      sender_slug: myProfile.slug,
      sender_name: myProfile.name,
      sender_tier: tier,
      sender_campus: campus,
      sender_social: myProfile.social_handle || "",
      body: body
    })
  });

  loadLoungeMessages();
}

document.getElementById("btn-send-chat").addEventListener("click", sendLoungeMessage);
document.getElementById("inp-chat").addEventListener("keypress", (e) => {
  if (e.key === "Enter") sendLoungeMessage();
});

async function loadProfile(slug) {
  try {
    const res = await fetch(PROFILE_API + "?slug=eq." + encodeURIComponent(slug) + "&select=*", { headers: HEADERS });
    const data = await res.json();
    if (!data || data.length === 0) {
      openSmartHome();
      return;
    }
    renderProfile(data[0]);
  } catch (err) {
    openSmartHome();
  }
}

function renderProfile(profile) {
  currentProfile = profile;
  switchDock("profile");

  document.getElementById("p-avatar").src = profile.avatar;
  document.getElementById("p-name").textContent = profile.name;
  document.getElementById("p-bio").textContent = profile.bio || "Proving my level.";

  const coverEl = document.getElementById("p-cover");
  if (profile.cover_photo) {
    coverEl.style.backgroundImage = "url(" + profile.cover_photo + ")";
  } else {
    coverEl.style.backgroundImage = "none";
  }

  const avatarRing = document.getElementById("p-avatar-ring");
  avatarRing.classList.toggle("has-story", isStoryActive(profile));

  const socialEl = document.getElementById("p-social");
  if (profile.social_handle) {
    socialEl.textContent = profile.social_handle;
    socialEl.style.display = "block";
  } else {
    socialEl.style.display = "none";
  }

  const campusLabel = profile.campus && profile.campus !== "Street / Outside" ? " • " + profile.campus : "";
  document.getElementById("p-city").textContent = profile.city + campusLabel;
  document.getElementById("p-votes").textContent = profile.vote_count;
  document.getElementById("p-coins-stat").textContent = profile.coins ?? 0;
  document.getElementById("p-tag").textContent = profile.top_tag;

  const toughIdx = computeToughIndex(profile);
  const idxNum = parseFloat(toughIdx);
  document.getElementById("m-overall").textContent = toughIdx;

  const card = document.getElementById("apex-card");
  card.className = "tk-profile-card";

  if (profile.vote_count === 0) {
    document.getElementById("m-drip").textContent = "1.0";
    document.getElementById("p-tier").textContent = "Starter 1.0";
  } else {
    const avgStyle = ((profile.total_drip / profile.vote_count) / 10).toFixed(1);
    document.getElementById("m-drip").textContent = avgStyle;

    if (idxNum >= 9.0) {
      document.getElementById("p-tier").textContent = "Apex Tier (" + toughIdx + ")";
      card.classList.add("tier-apex");
    } else if (idxNum >= 6.5) {
      document.getElementById("p-tier").textContent = "Heavyweight (" + toughIdx + ")";
    } else {
      document.getElementById("p-tier").textContent = "Verified (" + toughIdx + ")";
    }
  }

  document.getElementById("p-verified").classList.toggle("hidden", idxNum < 6.5);

  const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
  const isOwner = owned.includes(profile.slug);

  document.getElementById("btn-edit-cover").classList.toggle("hidden", !isOwner);
  document.getElementById("btn-edit-avatar").classList.toggle("hidden", !isOwner);

  const voterBox = document.getElementById("voter-controls");
  if (isOwner) {
    voterBox.innerHTML = "";
    const note = el("p", "subtext", 'Tap "Edit Cover" or "+" on your photo to customize, or post a 24h Status from Home.');
    note.style.textAlign = "center";
    voterBox.appendChild(note);
  } else if (localStorage.getItem("voted_" + profile.slug)) {
    voterBox.innerHTML = "";
    const note = el("p", "subtext", "Your vouch for " + profile.name + " is recorded.");
    note.style.textAlign = "center";
    note.style.marginBottom = "12px";
    const backBtn = el("button", "btn-primary", "Back to Feed");
    backBtn.onclick = openSmartHome;
    voterBox.appendChild(note);
    voterBox.appendChild(backBtn);
  }
}

document.getElementById("edit-avatar-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !currentProfile) return;
  const newAvatar = await compressImage(file, 340, 340);
  document.getElementById("p-avatar").src = newAvatar;

  const res = await fetch(PROFILE_API + "?id=eq." + currentProfile.id, {
    method: "PATCH",
    headers: HEADERS,
    body: JSON.stringify({ avatar: newAvatar })
  });
  const data = await res.json();
  if (res.ok && data[0]) {
    currentProfile = data[0];
    myProfile = data[0];
    loadHomeLeaderboard();
  }
});

document.getElementById("edit-cover-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !currentProfile) return;
  const newCover = await compressImage(file, 720, 320);
  document.getElementById("p-cover").style.backgroundImage = "url(" + newCover + ")";

  const res = await fetch(PROFILE_API + "?id=eq." + currentProfile.id, {
    method: "PATCH",
    headers: HEADERS,
    body: JSON.stringify({ cover_photo: newCover })
  });
  const data = await res.json();
  if (res.ok && data[0]) {
    currentProfile = data[0];
    myProfile = data[0];
  }
});

async function editStatusNote() {
  const owned = JSON.parse(localStorage.getItem("my_owned_slugs") || "[]");
  if (!currentProfile || !owned.includes(currentProfile.slug)) return;
  const nextNote = prompt("Update your thought bubble (max 28 chars):", currentProfile.bio || "");
  if (nextNote === null) return;
  const cleanNote = nextNote.trim().slice(0, 28) || "Proving my level.";
  document.getElementById("p-bio").textContent = cleanNote;

  await fetch(PROFILE_API + "?id=eq." + currentProfile.id, {
    method: "PATCH",
    headers: HEADERS,
    body: JSON.stringify({ bio: cleanNote })
  });
}

async function sendCoinGift(amount) {
  if (!myProfile) {
    alert("Create your profile first to send Aura Coins.");
    switchDock("create");
    return;
  }
  if (!currentProfile || myProfile.id === currentProfile.id) return;

  const res = await fetch(RPC_GIFT, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({
      sender_uuid: myProfile.id,
      receiver_uuid: currentProfile.id,
      gift_amount: amount
    })
  });

  const data = await res.json();
  if (!res.ok) {
    alert(data.message || "Not enough Aura Coins. Top up in Settings to gift!");
    return;
  }

  await syncMyProfile();
  const updated = Array.isArray(data) ? data[0] : data;
  if (updated) {
    await logActivity(myProfile.name, "gifted " + amount + " Aura Coins to " + currentProfile.name, currentProfile.campus !== "Street / Outside" ? currentProfile.campus : currentProfile.city);
    loadHomeLeaderboard();
    renderProfile(updated);
  }
}
document.getElementById("btn-submit-vote").addEventListener("click", async () => {
if (!currentProfile) return;
const tag = document.getElementById("rate-tag").value;
const btn = document.getElementById("btn-submit-vote");
btn.textContent = "Submitting...";
btn.disabled = true;
const score = tag === "Overhyped" ? 50 : 86;
const res = await fetch(RPC_VOUCH, {
method: "POST",
headers: HEADERS,
body: JSON.stringify({ target_id: currentProfile.id, score_val: score, new_tag: tag })
});
const data = await res.json();
const updated = Array.isArray(data) ? data[0] : data;
if (res.ok && updated) {
localStorage.setItem("voted_" + currentProfile.slug, "true");
if (myProfile) {
await logActivity(myProfile.name, "vouched for " + currentProfile.name, currentProfile.campus !== "Street / Outside" ? currentProfile.campus : currentProfile.city);
}
loadHomeLeaderboard();
renderProfile(updated);
}
});
function buildEditorialCardCanvas() {
return new Promise((resolve) => {
const canvas = document.createElement("canvas");
canvas.width = 720;
canvas.height = 960;
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#FFFFFF";
ctx.fillRect(0, 0, 720, 960);
const drawRestOfCard = () => {
const fadeGrad = ctx.createLinearGradient(0, 90, 0, 260);
fadeGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
fadeGrad.addColorStop(0.75, "rgba(255, 255, 255, 0.85)");
fadeGrad.addColorStop(1, "#FFFFFF");
ctx.fillStyle = fadeGrad;
ctx.fillRect(0, 90, 720, 175);
ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
ctx.fillRect(36, 28, 150, 38);
ctx.textAlign = "left";
ctx.fillStyle = "#111111";
ctx.font = "800 22px sans-serif";
ctx.fillText("Aura Apex", 48, 54);
const img = document.getElementById("p-avatar");
ctx.save();
ctx.beginPath();
ctx.arc(540, 250, 92, 0, Math.PI * 2);
ctx.closePath();
ctx.clip();
ctx.drawImage(img, 448, 158, 184, 184);
ctx.restore();
ctx.strokeStyle = "#FFFFFF";
ctx.lineWidth = 8;
ctx.beginPath();
ctx.arc(540, 250, 94, 0, Math.PI * 2);
ctx.stroke();
ctx.textAlign = "left";
ctx.fillStyle = "#111111";
ctx.font = "800 44px sans-serif";
ctx.fillText(currentProfile.name.toUpperCase(), 48, 310);
if (currentProfile.social_handle) {
ctx.fillStyle = "#0284C7";
ctx.font = "600 22px sans-serif";
ctx.fillText(currentProfile.social_handle, 48, 350);
}
ctx.fillStyle = "#64748B";
ctx.font = "500 20px sans-serif";
ctx.fillText(document.getElementById("p-city").textContent, 48, 386);
ctx.strokeStyle = "#E2E8F0";
ctx.lineWidth = 2;
ctx.beginPath();
ctx.moveTo(48, 440);
ctx.lineTo(672, 440);
ctx.stroke();
ctx.fillStyle = "#0F172A";
ctx.font = "800 38px sans-serif";
ctx.fillText(String(currentProfile.vote_count), 48, 510);
ctx.fillText(document.getElementById("m-overall").textContent + "/10", 210, 510);
ctx.fillText(document.getElementById("m-drip").textContent, 405, 510);
ctx.fillText(String(currentProfile.coins ?? 0), 550, 510);
ctx.fillStyle = "#64748B";
ctx.font = "600 18px sans-serif";
ctx.fillText("Vouches", 48, 542);
ctx.fillText("Index", 210, 542);
ctx.fillText("Style", 405, 542);
ctx.fillText("Coins", 550, 542);
ctx.fillStyle = "#0284C7";
ctx.fillRect(48, 600, 320, 54);
ctx.fillStyle = "#FFFFFF";
ctx.font = "700 21px sans-serif";
ctx.fillText(document.getElementById("p-tier").textContent, 72, 635);
ctx.fillStyle = "#475569";
ctx.font = "italic 24px Georgia, serif";
ctx.fillText(document.getElementById("p-tag").textContent, 48, 700);
ctx.textAlign = "center";
ctx.fillStyle = "#94A3B8";
ctx.font = "500 18px sans-serif";
ctx.fillText("Vouch for my level on auraapex.ng", 360, 895);
resolve(canvas);
};
if (currentProfile.cover_photo) {
const coverImg = new Image();
coverImg.onload = () => {
ctx.drawImage(coverImg, 0, 0, 720, 260);
drawRestOfCard();
};
coverImg.onerror = () => {
ctx.fillStyle = "#BAE6FD";
ctx.fillRect(0, 0, 720, 260);
drawRestOfCard();
};
coverImg.src = currentProfile.cover_photo;
} else {
ctx.fillStyle = "#BAE6FD";
ctx.fillRect(0, 0, 720, 260);
drawRestOfCard();
}
});
}
document.getElementById("btn-share-wa").addEventListener("click", async () => {
if (!currentProfile) return;
const shareUrl = window.location.href;
const shareText = "Vouch for my level on Aura Apex:\n" + shareUrl;
try {
const canvas = await buildEditorialCardCanvas();
const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
const file = new File([blob], "aura-apex-" + currentProfile.slug + ".png", { type: "image/png" });
if (navigator.canShare && navigator.canShare({ files: [file] })) {
await navigator.share({
files: [file],
title: "Aura Apex Profile",
text: shareText
});
return;
}
} catch (e) {}
const waUrl = "whatsapp.com" + encodeURIComponent(shareText);
window.open(waUrl, "_blank");
});
document.getElementById("btn-copy-link").addEventListener("click", () => {
navigator.clipboard.writeText(window.location.href);
const btn = document.getElementById("btn-copy-link");
btn.textContent = "Copied";
setTimeout(() => (btn.textContent = "Copy Link"), 2000);
});
document.getElementById("btn-download").addEventListener("click", async () => {
if (!currentProfile) return;
const canvas = await buildEditorialCardCanvas();
const link = document.createElement("a");
link.download = "aura-apex-" + currentProfile.slug + ".png";
link.href = canvas.toDataURL("image/png");
link.click();
});
function renderLeaderboardRows(data, containerId, limit = 10) {
const list = document.getElementById(containerId);
list.innerHTML = "";
if (!data || data.length === 0) {
list.appendChild(el("p", "muted-text", "No ranked profiles yet."));
return;
}
const ranked = data
.map((p) => ({ ...p, toughIdx: parseFloat(computeToughIndex(p)) }))
.sort((a, b) => b.toughIdx - a.toughIdx || b.vote_count - a.vote_count)
.slice(0, limit);
ranked.forEach((p, i) => {
const hasStory = isStoryActive(p);
const isVerified = p.toughIdx >= 6.5;
const loc = p.campus && p.campus !== "Street / Outside" ? p.campus : p.city;
const row = el("div", "rank-row");
row.onclick = () => {
window.history.pushState({}, "", "?u=" + p.slug);
renderProfile(p);
};
const left = el("div", "rank-left");
left.appendChild(el("span", "rank-num", String(i + 1)));
const img = el("img", "rank-img" + (hasStory ? " has-story" : ""));
img.src = p.avatar;
left.appendChild(img);
const details = el("div", "rank-details");
const h4 = el("h4", "", p.name);
if (isVerified) {
h4.appendChild(el("span", "mini-tick", "✓"));
}
details.appendChild(h4);
details.appendChild(el("span", "", loc + " • " + p.vote_count + " vouches"));
left.appendChild(details);
const val = el("div", "rank-val");
val.appendChild(el("strong", "", p.toughIdx.toFixed(1)));
val.appendChild(el("span", "", "/ 10"));
row.appendChild(left);
row.appendChild(val);
list.appendChild(row);
});
}
async function loadHomeLeaderboard() {
try {
const res = await fetch(PROFILE_API + "?select=*&order=vote_count.desc&limit=30", { headers: HEADERS });
const data = await res.json();
renderLeaderboardRows(data, "home-leaderboard-list", 6);
} catch (e) {}
}
async function loadLeaderboard() {
const campus = document.getElementById("filter-campus").value;
const city = document.getElementById("filter-city").value;
let url = PROFILE_API + "?select=*";
if (campus !== "ALL") url += "&campus=eq." + encodeURIComponent(campus);
if (city !== "ALL") url += "&city=eq." + encodeURIComponent(city);
const res = await fetch(url, { headers: HEADERS });
const data = await res.json();
renderLeaderboardRows(data, "leaderboard-list", 10);
}
function openTopupModal() {
if (!myProfile) {
switchDock("create");
return;
}
document.getElementById("checkout-handle-display").value = myProfile.slug;
document.getElementById("topup-modal").classList.remove("hidden");
}
function closeTopupModal() {
document.getElementById("topup-modal").classList.add("hidden");
}
function copyCheckoutId() {
const val = document.getElementById("checkout-handle-display").value;
navigator.clipboard.writeText(val);
alert("Copied Profile ID: " + val + ". Paste this on Selar so your coins credit fast.");
}
function proceedToSelarCheckout() {
const url = document.getElementById("selar-pack-url").value;
window.open(url, "_blank");
}
