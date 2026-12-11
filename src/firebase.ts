import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut, 
  Auth, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  linkWithPopup,
  unlink,
  EmailAuthProvider
} from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager, 
  Firestore 
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Master App Initialization
const initializeMaster = () => {
  if (getApps().length > 0) return getApp();
  
  if (!firebaseConfig || !firebaseConfig.apiKey) {
    console.error("Master Firebase config is missing apiKey. Check firebase-applet-config.json");
    return null;
  }
  
  try {
    return initializeApp(firebaseConfig);
  } catch (err) {
    console.error("Master initialization error:", err);
    return null;
  }
};

const masterApp = initializeMaster();

export const auth = masterApp ? getAuth(masterApp) : { 
  currentUser: null, 
  onAuthStateChanged: () => () => {},
  signOut: async () => {} 
} as unknown as Auth;

// Robust Firestore Initialization with Persistent Multi-tab Offline Cache
const initFirestoreWithPersistence = (app: FirebaseApp | null, databaseId?: string): Firestore => {
  if (!app) return {} as unknown as Firestore;

  try {
    const settings: any = {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    };
    if (databaseId) {
      return initializeFirestore(app, settings, databaseId);
    }
    return initializeFirestore(app, settings);
  } catch (err) {
    // If initializeFirestore fails (e.g. already initialized), fallback to standard getFirestore
    try {
      return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    } catch (fallbackErr) {
      console.warn("Firestore initialization fallback warning:", fallbackErr);
      return getFirestore(app);
    }
  }
};

export const db: Firestore = initFirestoreWithPersistence(masterApp, firebaseConfig?.firestoreDatabaseId);

export const googleProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const loginWithEmail = (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass);
export const registerWithEmail = (email: string, pass: string) => createUserWithEmailAndPassword(auth, email, pass);
export const logout = () => signOut(auth);

// Helper to create a tenant instance
export const createTenantInstance = (config: any) => {
  // Robust check: if no apiKey, return the master instance to avoid crash
  if (!config || !config.apiKey || !config.projectId) {
    return { auth, db };
  }

  const appName = `tenant-${config.projectId}`;
  let app: FirebaseApp;
  
  try {
    if (getApps().find(a => a.name === appName)) {
      app = getApp(appName);
    } else {
      app = initializeApp(config, appName);
    }

    return {
      auth: getAuth(app),
      db: initFirestoreWithPersistence(app)
    };
  } catch (err) {
    console.error("Failed to initialize tenant app:", err);
    return { auth, db };
  }
};
