// Capa de almacenamiento. Usa localStorage por defecto y Firestore si está
// configurado. Expone una API uniforme para el resto de la app.

const LOCAL_KEY = "liketre.state.v1";

const DEFAULT_STATE = () => ({
  boards: [],
  version: 1
});

export class LocalStorageAdapter {
  constructor() {
    this.mode = "local";
    this.listeners = new Set();
  }

  async init() {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      try { this.state = JSON.parse(raw); }
      catch { this.state = DEFAULT_STATE(); }
    } else {
      this.state = DEFAULT_STATE();
    }
    return this.state;
  }

  async getState() { return this.state; }

  async saveState(state) {
    this.state = state;
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    this._notify();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _notify() {
    for (const l of this.listeners) l(this.state);
  }

  getUser() { return null; }

  async signIn() { throw new Error("El modo local no requiere inicio de sesión."); }
  async signOut() {}
}

export class FirebaseAdapter {
  constructor(config) {
    this.mode = "cloud";
    this.config = config;
    this.listeners = new Set();
    this.user = null;
    this.state = DEFAULT_STATE();
    this._unsubDoc = null;
  }

  async init() {
    const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } =
      await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const { getFirestore, doc, onSnapshot, setDoc } =
      await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");

    this.app = initializeApp(this.config);
    this.auth = getAuth(this.app);
    this.db = getFirestore(this.app);
    this._provider = new GoogleAuthProvider();
    this._signInWithPopup = signInWithPopup;
    this._signOut = signOut;
    this._doc = doc;
    this._setDoc = setDoc;
    this._onSnapshot = onSnapshot;

    return new Promise((resolve) => {
      onAuthStateChanged(this.auth, (u) => {
        this.user = u;
        if (u) {
          this._attachDoc(u.uid).then(() => resolve(this.state));
        } else {
          if (this._unsubDoc) { this._unsubDoc(); this._unsubDoc = null; }
          this.state = DEFAULT_STATE();
          this._notify();
          resolve(this.state);
        }
      });
    });
  }

  async _attachDoc(uid) {
    const ref = this._doc(this.db, "liketre_boards", uid);
    return new Promise((resolve) => {
      let first = true;
      this._unsubDoc = this._onSnapshot(ref, (snap) => {
        if (snap.exists()) this.state = snap.data();
        else this.state = DEFAULT_STATE();
        this._notify();
        if (first) { first = false; resolve(this.state); }
      }, (err) => {
        console.error("Firestore error:", err);
        if (first) { first = false; resolve(this.state); }
      });
    });
  }

  async getState() { return this.state; }

  async saveState(state) {
    this.state = state;
    if (!this.user) return;
    const ref = this._doc(this.db, "liketre_boards", this.user.uid);
    await this._setDoc(ref, state);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _notify() {
    for (const l of this.listeners) l(this.state);
  }

  getUser() { return this.user; }

  async signIn() {
    return this._signInWithPopup(this.auth, this._provider);
  }

  async signOut() {
    return this._signOut(this.auth);
  }
}

export function createAdapter() {
  const cfg = window.FIREBASE_CONFIG || {};
  const enabled = cfg.apiKey && cfg.projectId && cfg.authDomain;
  if (enabled) return new FirebaseAdapter(cfg);
  return new LocalStorageAdapter();
}
