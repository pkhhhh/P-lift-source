// Firebase Modular Web SDK v13.5.1 vendored from gstatic.com (no build step)
import { initializeApp } from "/vendor/firebase-13.5.1/firebase-app.js";
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
} from "/vendor/firebase-13.5.1/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  runTransaction,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  serverTimestamp,
  terminate,
  clearIndexedDbPersistence,
} from "/vendor/firebase-13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBlGMT69dNoR2qkCx33LrjOlVc7l6aYloE",
  authDomain: "p-lift.firebaseapp.com",
  projectId: "p-lift",
  storageBucket: "p-lift.firebasestorage.app",
  messagingSenderId: "399943467019",
  appId: "1:399943467019:web:a9535e119afe2ba4cd870e",
  measurementId: "G-D91SR84ETX",
};

const app = initializeApp(firebaseConfig);
// Email/password only. Avoid loading a popup/redirect iframe on Safari.
const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
});

// Enable IndexedDB offline persistence + multi-tab sync with safe fallback for private browsing
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  db = getFirestore(app);
}

export {
  app,
  auth,
  db,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  doc,
  getDoc,
  setDoc,
  runTransaction,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  serverTimestamp,
  terminate,
  clearIndexedDbPersistence,
};
