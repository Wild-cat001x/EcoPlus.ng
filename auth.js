const supabaseConfig = window.SUPABASE_CONFIG || {};
const supabaseClient = window.supabase &&
  /^https:\/\//.test(supabaseConfig.url || "") &&
  supabaseConfig.anonKey &&
  !supabaseConfig.anonKey.includes("YOUR_SUPABASE")
  ? window.supabase.createClient(supabaseConfig.url, supabaseConfig.anonKey)
  : null;

let currentUser = null;

function togglePasswordVisibility(inputId, button) {
  const input = document.getElementById(inputId);
  const showing = input.type === "password";
  input.type = showing ? "text" : "password";
  button.textContent = showing ? "Hide" : "Show";
  button.setAttribute("aria-pressed", String(showing));
  button.setAttribute("aria-label", showing ? "Hide password" : "Show password");
}

function populateStates() {
  const selectors = ["regState", "actionState", "mapStateFilter"];
  selectors.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = id === "mapStateFilter"
      ? `<option value="Nigeria">All Nigeria (36 States + FCT)</option>`
      : "";
    NIGERIAN_STATES.forEach(st => {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      if (st === "FCT Abuja" && id !== "mapStateFilter") opt.selected = true;
      el.appendChild(opt);
    });
  });
}

function toggleAuthMode(mode) {
  document.getElementById("loginBox").style.display = mode === "login" ? "block" : "none";
  document.getElementById("registerBox").style.display = mode === "register" ? "block" : "none";
}

async function handleRegister() {
  if (!supabaseClient) return alert("Account services are not connected yet. Add your Supabase URL and publishable key to supabase-config.js.");
  const name = document.getElementById("regName").value.trim();
  const school = document.getElementById("regSchool").value.trim();
  const state = document.getElementById("regState").value;
  const email = document.getElementById("regEmail").value.trim().toLowerCase();
  const password = document.getElementById("regPass").value;

  if (!name || !school || !email || !password) {
    alert("Please fill in your name, school, email, and password.");
    return;
  }
  if (password.length < 8) {
    alert("Choose a password with at least 8 characters.");
    return;
  }

  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: { data: { name, school, state } }
  });
  if (error) {
    alert(error.message);
    return;
  }

  if (!data.session) {
    alert("Account created. Check your email to confirm it, then sign in here and on your other devices.");
    toggleAuthMode("login");
    return;
  }

  const profile = await loadProfile(data.user);
  if (profile) showSignedInApp(profile);
}

async function handleLogin() {
  if (!supabaseClient) return alert("Account services are not connected yet. Add your Supabase URL and publishable key to supabase-config.js.");
  const email = document.getElementById("loginEmail").value.trim().toLowerCase();
  const password = document.getElementById("loginPass").value;
  if (!email || !password) {
    alert("Enter your email and password.");
    return;
  }

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    alert(error.message);
    return;
  }

  const profile = await loadProfile(data.user);
  if (profile) showSignedInApp(profile);
}

async function loadProfile(authUser) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, name, school, state, points, vouchers")
    .eq("id", authUser.id)
    .single();

  if (error) {
    alert(`Your account signed in, but its profile could not be loaded: ${error.message}. Check the profiles table, its permissions, and the account's profile row.`);
    return null;
  }

  return {
    id: data.id,
    email: authUser.email,
    name: data.name,
    school: data.school,
    state: data.state,
    points: data.points,
    vouchers: data.vouchers || []
  };
}

function showSignedInApp(user) {
  currentUser = user;
  document.getElementById("authScreen").style.display = "none";
  document.getElementById("mainApp").style.display = "block";
  refreshDashboard();
}

async function handleLogout() {
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    alert(error.message);
    return;
  }
  currentUser = null;
  document.getElementById("mainApp").style.display = "none";
  document.getElementById("authScreen").style.display = "block";
  toggleAuthMode("login");
}

async function initAppBoot() {
  populateStates();
  const splash = document.getElementById("splashScreen");
  if (!supabaseClient) {
    splash.style.display = "none";
    document.getElementById("backendNotice").style.display = "block";
    document.getElementById("authScreen").style.display = "block";
    document.getElementById("mainApp").style.display = "none";
    return;
  }
  document.getElementById("backendNotice").style.display = "none";
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session) {
      const profile = await loadProfile(data.session.user);
      if (profile) {
        document.getElementById("splashGreeting").textContent = `Welcome back, ${profile.name}...`;
        showSignedInApp(profile);
        setTimeout(() => {
          splash.style.opacity = "0";
          setTimeout(() => { splash.style.display = "none"; }, 450);
        }, 900);
        return;
      }
    }
  } catch (error) {
    alert(`Could not connect to account services: ${error.message}`);
  }

  splash.style.display = "none";
  document.getElementById("authScreen").style.display = "block";
  document.getElementById("mainApp").style.display = "none";
}
