import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, doc, setDoc } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "nursing-8f7fd.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "nursing-8f7fd",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "nursing-8f7fd.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "54553531362",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:54553531362:web:0097e449700828d7f61fbb",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-PKDV10SNRV"
};

// Initialize Primary Firebase App
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();

// Direct Admin provision helper that registers account in Firebase Auth & Firestore
// without signing out the active Admin session
export const provisionFirebaseUser = async (email, password, name, role = 'student') => {
  try {
    const secondaryApp =
      getApps().find((a) => a.name === 'SecondaryAdminProvisioner') ||
      initializeApp(firebaseConfig, 'SecondaryAdminProvisioner');

    const secondaryAuth = getAuth(secondaryApp);

    // Timeout after 4s so UI never freezes if Firebase network hangs
    const createPromise = createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Firebase provision timeout (4s)')), 4000)
    );

    const userCredential = await Promise.race([createPromise, timeoutPromise]);
    const uid = userCredential.user.uid;

    // Create user profile in Firestore concurrently without blocking
    const userProfile = {
      uid,
      name: name.trim(),
      email: email.toLowerCase().trim(),
      role: role || 'student',
      collegeId: 'COLLEGE_001',
      isDefaultPassword: true,
      status: 'active',
      createdAt: new Date().toISOString()
    };
    
    // Concurrent firestore writes + non-blocking background guarantee
    Promise.allSettled([
      setDoc(doc(db, 'users', uid), userProfile),
      setDoc(doc(db, 'users_by_email', email.toLowerCase().trim()), userProfile)
    ]).catch(() => {});

    // Sign out secondary session safely
    try {
      await signOut(secondaryAuth);
    } catch { /* ignore */ }

    return { success: true, uid };
  } catch (err) {
    console.warn('[Direct Firebase Provision Warning]:', err.message || err);
    return { success: false, error: err.message, code: err.code };
  }
};

export default app;
